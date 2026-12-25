use crate::config::store::StoredConnection;
use crate::redis::client::{prepare_data_endpoint, sanitize_redis_error, Session};
use crate::redis::ssh_tunnel::{SshTunnel, SshTunnelContext, SshTunnelHealth};
use std::collections::HashMap;
use std::sync::Arc;
use std::time::Duration;
use tauri::Emitter;
use tokio::sync::{Mutex, Notify};

/// 连接状态变更事件名，后端主动推送给前端实时同步状态
pub const CONNECTION_STATUS_EVENT: &str = "redis://connection-status";

/// 默认心跳探测间隔（25 秒，低于常见 Redis timeout / NAT / 云 SLB 空闲超时）
pub const DEFAULT_HEARTBEAT_INTERVAL: Duration = Duration::from_secs(25);
/// 单次 PING 探活超时时间
pub const DEFAULT_PING_TIMEOUT: Duration = Duration::from_secs(5);
/// 断线后快速自动重连的退避延迟
const DEFAULT_FAST_RETRY_DELAYS: [Duration; 3] = [
    Duration::from_secs(1),
    Duration::from_secs(3),
    Duration::from_secs(6),
];
/// 快速重试耗尽进入 lost 状态后的低频后台探活间隔
pub const DEFAULT_SLOW_RETRY_INTERVAL: Duration = Duration::from_secs(30);

/// 推送给前端的连接状态事件载荷
#[derive(Debug, Clone, PartialEq, Eq, serde::Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ConnectionStatusPayload {
    pub id: String,
    /// 可选值："connected" | "reconnecting" | "lost" | "disconnected"
    pub status: &'static str,
    pub error: Option<String>,
}

/// 状态事件通知回调，生产环境绑定 Tauri AppHandle，单元测试可替换为内存收集器
pub type StatusNotifier = Arc<dyn Fn(ConnectionStatusPayload) + Send + Sync>;

/// 将 Tauri AppHandle 包装为状态通知回调
pub fn notifier_from_app_handle(app_handle: tauri::AppHandle) -> StatusNotifier {
    Arc::new(move |payload| {
        if let Err(err) = app_handle.emit(CONNECTION_STATUS_EVENT, &payload) {
            log::warn!("发送连接状态事件失败（id={}）: {err}", payload.id);
        }
    })
}

/// 心跳与自动重连的周期参数，方便生产配置与测试注入短周期
#[derive(Debug, Clone)]
pub struct HeartbeatOptions {
    pub interval: Duration,
    pub ping_timeout: Duration,
    pub fast_retry_delays: Vec<Duration>,
    pub slow_retry_interval: Duration,
}

impl Default for HeartbeatOptions {
    fn default() -> Self {
        Self {
            interval: DEFAULT_HEARTBEAT_INTERVAL,
            ping_timeout: DEFAULT_PING_TIMEOUT,
            fast_retry_delays: DEFAULT_FAST_RETRY_DELAYS.to_vec(),
            slow_retry_interval: DEFAULT_SLOW_RETRY_INTERVAL,
        }
    }
}

/// 启动心跳守护任务所需的共享上下文
pub(super) struct HeartbeatContext {
    pub sessions: Arc<Mutex<HashMap<String, Session>>>,
    pub subscribers: Arc<Mutex<HashMap<String, tauri::async_runtime::JoinHandle<()>>>>,
    pub monitors: Arc<Mutex<HashMap<String, tauri::async_runtime::JoinHandle<()>>>>,
    pub connection_id: String,
    pub generation: uuid::Uuid,
    pub probe_notify: Arc<Notify>,
    pub options: HeartbeatOptions,
    pub notifier: Option<StatusNotifier>,
}

/// 判断错误是否属于不应后台循环重试的认证/安全/配置类永久错误
///
/// 避免密码失效、SSH 指纹失配或 TLS 证书错误时在后台无限重试，防止触发跳板机 fail2ban 或锁号。
pub fn is_permanent_reconnect_error(err: &str) -> bool {
    const EXACT_OR_PREFIX_KEYS: &[&str] = &[
        "error.ssh.auth_failed",
        "error.ssh.invalid_passphrase",
        "error.ssh.key_not_found",
        "error.ssh.host_key_mismatch",
        "error.ssh.host_key_rejected",
        "error.ssh.invalid_auth_type",
        "error.ssh.no_hops",
        "error.ssh.unsupported_for_cluster_sentinel",
        "error.tls.",
        "error.cluster.",
        "error.connection.invalid_url",
    ];
    if EXACT_OR_PREFIX_KEYS
        .iter()
        .any(|prefix| err.starts_with(prefix))
    {
        return true;
    }

    let lower = err.to_ascii_lowercase();
    lower.contains("wrongpass")
        || lower.contains("noauth")
        || lower.contains("invalid username-password")
        || lower.contains("noperm")
        || lower.contains("authentication required")
}

/// 对一组已打开的 db 连接及可选 SSH 隧道执行单次健康探测
pub async fn probe_connections(
    conns: &[(u32, redis::aio::ConnectionManager)],
    tunnel: Option<&SshTunnelHealth>,
    ping_timeout: Duration,
) -> Result<(), String> {
    if let Some(health) = tunnel {
        if health.is_closed().await {
            return Err("error.ssh.connect_failed".to_string());
        }
    }

    for (_db, conn) in conns {
        let mut conn = conn.clone();
        if let Err(first_err) = ping_once(&mut conn, ping_timeout).await {
            // 无 SSH 隧道时允许在原 ConnectionManager 上立即重试一次，让其内置单连接自愈生效
            if tunnel.is_none() && ping_once(&mut conn, ping_timeout).await.is_ok() {
                continue;
            }
            return Err(first_err);
        }
    }

    Ok(())
}

/// 对单个连接执行一次带超时的 PING
pub async fn ping_once(
    conn: &mut redis::aio::ConnectionManager,
    ping_timeout: Duration,
) -> Result<(), String> {
    match tokio::time::timeout(ping_timeout, redis::cmd("PING").query_async::<String>(conn)).await {
        Ok(Ok(reply)) if reply.eq_ignore_ascii_case("PONG") => Ok(()),
        Ok(Ok(reply)) => Err(sanitize_redis_error(&format!(
            "unexpected PING reply: {reply}"
        ))),
        Ok(Err(err)) => Err(sanitize_redis_error(&err.to_string())),
        Err(_) => Err("PING timed out".to_string()),
    }
}

/// 启动单个会话的后台心跳与自动重连守护任务
pub(super) fn spawn_heartbeat_task(ctx: HeartbeatContext) -> tokio::task::JoinHandle<()> {
    tokio::spawn(async move {
        let mut expected_generation = ctx.generation;
        loop {
            tokio::select! {
                _ = tokio::time::sleep(ctx.options.interval) => {}
                _ = ctx.probe_notify.notified() => {}
            }

            let snapshot =
                snapshot_for_probe(&ctx.sessions, &ctx.connection_id, expected_generation).await;
            let Some((conns, tunnel_health)) = snapshot else {
                // 会话已断开或已被新会话替换，本心跳任务自然退出
                return;
            };

            if probe_connections(&conns, tunnel_health.as_ref(), ctx.options.ping_timeout)
                .await
                .is_ok()
            {
                continue;
            }

            log::warn!(
                "检测到 Redis 连接异常，开始自动重连: id={}",
                ctx.connection_id
            );
            match run_auto_reconnect(&ctx, &mut expected_generation).await {
                ReconnectOutcome::Recovered => {
                    log::info!("Redis 连接自动重连成功: id={}", ctx.connection_id);
                }
                ReconnectOutcome::Stop => return,
            }
        }
    })
}

enum ReconnectOutcome {
    Recovered,
    Stop,
}

/// 锁内快照探活所需的连接列表与隧道健康句柄，避免持锁做网络 I/O
async fn snapshot_for_probe(
    sessions: &Arc<Mutex<HashMap<String, Session>>>,
    id: &str,
    expected_generation: uuid::Uuid,
) -> Option<(
    Vec<(u32, redis::aio::ConnectionManager)>,
    Option<SshTunnelHealth>,
)> {
    let guard = sessions.lock().await;
    let session = guard.get(id)?;
    if session.generation != expected_generation {
        return None;
    }
    let conns = session
        .by_db
        .iter()
        .map(|(&db, conn)| (db, conn.clone()))
        .collect();
    let tunnel_health = session.tunnel.as_ref().map(SshTunnel::health);
    Some((conns, tunnel_health))
}

/// 仅当会话仍属于当前 generation 时才发送状态事件，避免脏事件污染前端
async fn emit_if_current(
    ctx: &HeartbeatContext,
    expected_generation: uuid::Uuid,
    status: &'static str,
    error: Option<String>,
) -> bool {
    let is_current = {
        let guard = ctx.sessions.lock().await;
        guard
            .get(&ctx.connection_id)
            .is_some_and(|session| session.generation == expected_generation)
    };
    if is_current {
        emit_status(&ctx.notifier, &ctx.connection_id, status, error);
    }
    is_current
}

/// 直接触发状态通知回调
pub(super) fn emit_status(
    notifier: &Option<StatusNotifier>,
    id: &str,
    status: &'static str,
    error: Option<String>,
) {
    if let Some(notify) = notifier {
        notify(ConnectionStatusPayload {
            id: id.to_string(),
            status,
            error,
        });
    }
}

/// 执行断线后的快速退避重连，以及失败转 lost 后的低频自愈循环
async fn run_auto_reconnect(
    ctx: &HeartbeatContext,
    expected_generation: &mut uuid::Uuid,
) -> ReconnectOutcome {
    if !emit_if_current(ctx, *expected_generation, "reconnecting", None).await {
        return ReconnectOutcome::Stop;
    }

    let mut last_err = String::new();
    for delay in &ctx.options.fast_retry_delays {
        if !delay.is_zero() {
            tokio::time::sleep(*delay).await;
        }
        match try_rebuild_once(ctx, expected_generation).await {
            RebuildAttempt::Recovered => return ReconnectOutcome::Recovered,
            RebuildAttempt::SessionChanged => return ReconnectOutcome::Stop,
            RebuildAttempt::PermanentError(err) => {
                log::warn!(
                    "Redis 自动重连遇到永久/认证错误，停止重试: id={}, err={err}",
                    ctx.connection_id
                );
                let _ = emit_if_current(ctx, *expected_generation, "lost", Some(err)).await;
                return ReconnectOutcome::Stop;
            }
            RebuildAttempt::TransientError(err) => {
                log::warn!(
                    "Redis 自动重连失败，准备下一次重试: id={}, err={err}",
                    ctx.connection_id
                );
                last_err = err;
            }
        }
    }

    // 快速重试耗尽，通知前端连接已断开，同时转入低频后台探测以便网络恢复后自动自愈
    if !emit_if_current(
        ctx,
        *expected_generation,
        "lost",
        if last_err.is_empty() {
            None
        } else {
            Some(last_err)
        },
    )
    .await
    {
        return ReconnectOutcome::Stop;
    }

    loop {
        tokio::select! {
            _ = tokio::time::sleep(ctx.options.slow_retry_interval) => {}
            _ = ctx.probe_notify.notified() => {}
        }

        if !is_session_current(&ctx.sessions, &ctx.connection_id, *expected_generation).await {
            return ReconnectOutcome::Stop;
        }

        match try_rebuild_once(ctx, expected_generation).await {
            RebuildAttempt::Recovered => return ReconnectOutcome::Recovered,
            RebuildAttempt::SessionChanged => return ReconnectOutcome::Stop,
            RebuildAttempt::PermanentError(err) => {
                let _ = emit_if_current(ctx, *expected_generation, "lost", Some(err)).await;
                return ReconnectOutcome::Stop;
            }
            RebuildAttempt::TransientError(err) => {
                log::debug!(
                    "Redis 低频后台重连仍失败: id={}, err={err}",
                    ctx.connection_id
                );
            }
        }
    }
}

enum RebuildAttempt {
    Recovered,
    SessionChanged,
    TransientError(String),
    PermanentError(String),
}

async fn is_session_current(
    sessions: &Arc<Mutex<HashMap<String, Session>>>,
    id: &str,
    expected_generation: uuid::Uuid,
) -> bool {
    let guard = sessions.lock().await;
    guard
        .get(id)
        .is_some_and(|session| session.generation == expected_generation)
}

/// 执行单次无锁会话重建：重开 SSH 隧道 / 重新解析 Sentinel / 重建已打开的 db 连接
async fn try_rebuild_once(
    ctx: &HeartbeatContext,
    expected_generation: &mut uuid::Uuid,
) -> RebuildAttempt {
    let (config, silent_ssh_ctx, active_dbs) = {
        let guard = ctx.sessions.lock().await;
        let Some(session) = guard.get(&ctx.connection_id) else {
            return RebuildAttempt::SessionChanged;
        };
        if session.generation != *expected_generation {
            return RebuildAttempt::SessionChanged;
        }
        // 后台自动重连强制禁用 TOFU 弹窗，防止无人值守时突然打断用户
        let silent_ctx = session.ssh_context.clone().map(|mut ssh_ctx| {
            ssh_ctx.allow_tofu = false;
            ssh_ctx
        });
        let mut dbs: Vec<u32> = session.by_db.keys().copied().collect();
        let default_db = u32::from(session.config.db);
        if !dbs.contains(&default_db) {
            dbs.push(default_db);
        }
        (session.config.clone(), silent_ctx, dbs)
    };

    let rebuilt = rebuild_connections(
        &config,
        silent_ssh_ctx.as_ref(),
        &active_dbs,
        ctx.options.ping_timeout,
    )
    .await;
    let (new_endpoint, new_by_db, new_tunnel) = match rebuilt {
        Ok(parts) => parts,
        Err(err) => {
            if is_permanent_reconnect_error(&err) {
                return RebuildAttempt::PermanentError(err);
            }
            return RebuildAttempt::TransientError(err);
        }
    };

    let old_tunnel = {
        let mut guard = ctx.sessions.lock().await;
        let Some(session) = guard.get_mut(&ctx.connection_id) else {
            // 会话在重建期间已断开，新隧道和连接随函数返回自然释放
            return RebuildAttempt::SessionChanged;
        };
        if session.generation != *expected_generation {
            return RebuildAttempt::SessionChanged;
        }

        let new_gen = uuid::Uuid::new_v4();
        session.generation = new_gen;
        session.endpoint = new_endpoint;
        session.by_db = new_by_db;
        let old_tunnel = std::mem::replace(&mut session.tunnel, new_tunnel);
        *expected_generation = new_gen;
        old_tunnel
    };

    // 在锁外释放旧隧道并清理绑定在旧端点上的流式任务
    drop(old_tunnel);
    abort_task_in_map(&ctx.subscribers, &ctx.connection_id).await;
    abort_task_in_map(&ctx.monitors, &ctx.connection_id).await;

    emit_status(&ctx.notifier, &ctx.connection_id, "connected", None);
    RebuildAttempt::Recovered
}

/// 建立新端点及所有目标 db 的连接管理器（默认 db 必须通过 PING 校验，其余 db 尽力预热）
pub(super) async fn rebuild_connections(
    config: &StoredConnection,
    ssh_ctx: Option<&SshTunnelContext>,
    active_dbs: &[u32],
    ping_timeout: Duration,
) -> Result<
    (
        crate::redis::endpoint::RedisEndpoint,
        HashMap<u32, redis::aio::ConnectionManager>,
        Option<SshTunnel>,
    ),
    String,
> {
    let (endpoint, tunnel) = prepare_data_endpoint(config, ssh_ctx).await?;
    let default_db = u32::from(config.db);
    let mut default_conn = endpoint.open_manager(default_db).await?;
    // 建连后立即执行一次 PING，确保无密码 + db0 场景下也能及时暴露 NOAUTH/WRONGPASS 等认证异常
    ping_once(&mut default_conn, ping_timeout).await?;

    let mut by_db = HashMap::new();
    by_db.insert(default_db, default_conn);

    for &db in active_dbs {
        if db == default_db || by_db.contains_key(&db) {
            continue;
        }
        match endpoint.open_manager(db).await {
            Ok(conn) => {
                by_db.insert(db, conn);
            }
            Err(err) => {
                log::debug!("重连预热附加库 db{db} 失败，将延后按需建连: {err}");
            }
        }
    }

    Ok((endpoint, by_db, tunnel))
}

async fn abort_task_in_map(
    map: &Arc<Mutex<HashMap<String, tauri::async_runtime::JoinHandle<()>>>>,
    id: &str,
) {
    let mut guard = map.lock().await;
    if let Some(handle) = guard.remove(id) {
        handle.abort();
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn permanent_error_classifier_catches_auth_and_security_failures() {
        assert!(is_permanent_reconnect_error("error.ssh.auth_failed"));
        assert!(is_permanent_reconnect_error("error.ssh.host_key_mismatch"));
        assert!(is_permanent_reconnect_error("error.ssh.host_key_rejected"));
        assert!(is_permanent_reconnect_error("error.ssh.invalid_passphrase"));
        assert!(is_permanent_reconnect_error("error.tls.cert_read_failed"));
        assert!(is_permanent_reconnect_error(
            "WRONGPASS invalid username-password pair"
        ));
        assert!(is_permanent_reconnect_error(
            "NOAUTH Authentication required."
        ));

        assert!(!is_permanent_reconnect_error("error.ssh.connect_failed"));
        assert!(!is_permanent_reconnect_error("Connection refused"));
        assert!(!is_permanent_reconnect_error("PING timed out"));
    }
}

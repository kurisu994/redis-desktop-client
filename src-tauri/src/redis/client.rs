use crate::config::store::StoredConnection;
use crate::redis::endpoint::RedisEndpoint;
use crate::redis::heartbeat::{self, HeartbeatContext, HeartbeatOptions, StatusNotifier};
use crate::redis::sentinel;
use crate::redis::ssh_tunnel::{self, SshTunnel, SshTunnelContext};
use std::collections::HashMap;
use std::sync::Arc;
use std::time::Instant;
use tokio::sync::{Mutex, Notify};

pub use crate::redis::endpoint::sanitize_redis_error;

/// 一条已建立的逻辑连接。不同 db 各有独立的 `ConnectionManager`，互不 SELECT。
pub(super) struct Session {
    /// 每次重连生成新令牌，防止旧的异步建连结果混入同名新会话。
    pub(super) generation: uuid::Uuid,
    /// 建立此会话时的完整配置，仅留在后端内存中用于后台自动重连。
    pub(super) config: StoredConnection,
    /// SSH 隧道上下文（用于后台重连，后台重连时会强制关闭 allow_tofu）。
    pub(super) ssh_context: Option<SshTunnelContext>,
    pub(super) endpoint: RedisEndpoint,
    pub(super) by_db: HashMap<u32, redis::aio::ConnectionManager>,
    /// 只为把隧道活到会话结束。drop 时关闭本地转发。
    pub(super) tunnel: Option<SshTunnel>,
    /// 供 `ping_session` 等外部探活立即唤醒后台心跳重连循环。
    pub(super) probe_notify: Arc<Notify>,
    /// 后台心跳与自动重连守护任务句柄，Session drop 时自动中止防止泄漏。
    pub(super) heartbeat_task: Option<tokio::task::JoinHandle<()>>,
}

impl Drop for Session {
    fn drop(&mut self) {
        if let Some(handle) = self.heartbeat_task.take() {
            handle.abort();
        }
    }
}

/// Redis 客户端管理器。
///
/// 连接按 `(connection_id, db)` 隔离。Browser 和 CLI 即使同时访问不同数据库，
/// 也不会共用一条会改变 SELECT 状态的多路复用连接。
pub struct RedisClientManager {
    sessions: Arc<Mutex<HashMap<String, Session>>>,
    subscribers: Arc<Mutex<HashMap<String, tauri::async_runtime::JoinHandle<()>>>>,
    monitors: Arc<Mutex<HashMap<String, tauri::async_runtime::JoinHandle<()>>>>,
    heartbeat_options: HeartbeatOptions,
    status_notifier: Option<StatusNotifier>,
}

impl RedisClientManager {
    pub fn new() -> Self {
        Self {
            sessions: Arc::new(Mutex::new(HashMap::new())),
            subscribers: Arc::new(Mutex::new(HashMap::new())),
            monitors: Arc::new(Mutex::new(HashMap::new())),
            heartbeat_options: HeartbeatOptions::default(),
            status_notifier: None,
        }
    }

    #[cfg(test)]
    pub(crate) fn with_heartbeat_for_test(
        heartbeat_options: HeartbeatOptions,
        status_notifier: Option<StatusNotifier>,
    ) -> Self {
        Self {
            sessions: Arc::new(Mutex::new(HashMap::new())),
            subscribers: Arc::new(Mutex::new(HashMap::new())),
            monitors: Arc::new(Mutex::new(HashMap::new())),
            heartbeat_options,
            status_notifier,
        }
    }

    /// 根据完整连接配置建立会话，并先钉住配置里的默认 db，同时启动后台心跳守护。
    pub async fn connect_with_config(
        &self,
        config: &StoredConnection,
        context: Option<&SshTunnelContext>,
    ) -> Result<(), String> {
        self.establish_session(config, context, Vec::new(), false)
            .await
    }

    /// 原地重建指定会话（含重开 SSH 隧道 / 重新解析 Sentinel 及预热旧会话打开过的 db）。
    pub async fn reconnect_with_config(
        &self,
        config: &StoredConnection,
        context: Option<&SshTunnelContext>,
    ) -> Result<(), String> {
        let extra_dbs = {
            let sessions = self.sessions.lock().await;
            sessions
                .get(&config.id)
                .map(|session| session.by_db.keys().copied().collect::<Vec<u32>>())
                .unwrap_or_default()
        };
        // 清理绑定在旧端点上的流式任务，避免旧隧道关闭后残留无效订阅或监控
        self.unregister_subscriber(&config.id).await;
        self.unregister_monitor(&config.id).await;
        self.establish_session(config, context, extra_dbs, true)
            .await
    }

    /// 建立新会话并原子替换旧会话（旧会话在锁外 drop，自动释放旧心跳任务和旧隧道）。
    async fn establish_session(
        &self,
        config: &StoredConnection,
        context: Option<&SshTunnelContext>,
        extra_dbs: Vec<u32>,
        emit_connected: bool,
    ) -> Result<(), String> {
        let (endpoint, by_db, tunnel) = heartbeat::rebuild_connections(
            config,
            context,
            &extra_dbs,
            self.heartbeat_options.ping_timeout,
        )
        .await?;
        let generation = uuid::Uuid::new_v4();
        let probe_notify = Arc::new(Notify::new());
        let notifier = self.status_notifier.clone().or_else(|| {
            context.map(|ctx| heartbeat::notifier_from_app_handle(ctx.app_handle.clone()))
        });

        let old_session = {
            let mut sessions = self.sessions.lock().await;
            let heartbeat_task = heartbeat::spawn_heartbeat_task(HeartbeatContext {
                sessions: Arc::clone(&self.sessions),
                subscribers: Arc::clone(&self.subscribers),
                monitors: Arc::clone(&self.monitors),
                connection_id: config.id.clone(),
                generation,
                probe_notify: Arc::clone(&probe_notify),
                options: self.heartbeat_options.clone(),
                notifier: notifier.clone(),
            });
            sessions.insert(
                config.id.clone(),
                Session {
                    generation,
                    config: config.clone(),
                    ssh_context: context.cloned(),
                    endpoint,
                    by_db,
                    tunnel,
                    probe_notify,
                    heartbeat_task: Some(heartbeat_task),
                },
            )
        };
        drop(old_session);

        if emit_connected {
            heartbeat::emit_status(&notifier, &config.id, "connected", None);
        }
        Ok(())
    }

    /// 断开连接并释放心跳任务、SSH 隧道、Pub/Sub 和 MONITOR 任务。
    pub async fn disconnect(&self, id: &str) -> Result<(), String> {
        self.unregister_subscriber(id).await;
        self.unregister_monitor(id).await;
        let old_session = {
            let mut sessions = self.sessions.lock().await;
            sessions.remove(id)
        };
        drop(old_session);
        Ok(())
    }

    /// 主动探测会话健康状态并返回延迟（毫秒）；失败时立即唤醒后台重连任务。
    pub async fn ping_session(&self, id: &str) -> Result<u64, String> {
        let (mut conn, tunnel_health, probe_notify) = {
            let sessions = self.sessions.lock().await;
            let session = sessions
                .get(id)
                .ok_or_else(|| "error.connection.not_connected".to_string())?;
            let conn = session
                .by_db
                .values()
                .next()
                .cloned()
                .ok_or_else(|| "error.connection.not_connected".to_string())?;
            let tunnel_health = session.tunnel.as_ref().map(SshTunnel::health);
            (conn, tunnel_health, Arc::clone(&session.probe_notify))
        };

        let start = Instant::now();
        if let Some(health) = tunnel_health {
            if health.is_closed().await {
                probe_notify.notify_one();
                return Err("error.ssh.connect_failed".to_string());
            }
        }

        match heartbeat::ping_once(&mut conn, self.heartbeat_options.ping_timeout).await {
            Ok(()) => Ok(start.elapsed().as_millis() as u64),
            Err(err) => {
                probe_notify.notify_one();
                Err(err)
            }
        }
    }

    /// 取得已经钉在 `db` 上的连接。没有则通过同一端点（含 SSH/TLS）懒创建。
    pub async fn get_connection(
        &self,
        id: &str,
        db: u32,
    ) -> Result<redis::aio::ConnectionManager, String> {
        let (endpoint, generation) = {
            let sessions = self.sessions.lock().await;
            let session = sessions
                .get(id)
                .ok_or_else(|| "error.connection.not_connected".to_string())?;
            if let Some(conn) = session.by_db.get(&db) {
                return Ok(conn.clone());
            }
            // 端点和令牌必须在同一把锁内快照，不能在重连后重新读取端点。
            (session.endpoint.clone(), session.generation)
        };
        let conn = endpoint.open_manager(db).await?;
        let mut sessions = self.sessions.lock().await;
        let session = sessions
            .get_mut(id)
            .filter(|session| session.generation == generation)
            .ok_or_else(|| "error.connection.not_connected".to_string())?;
        // 校验和插入持有同一把锁；过期结果直接丢弃，不返回给调用方。
        Ok(session
            .by_db
            .entry(db)
            .or_insert_with(|| conn.clone())
            .clone())
    }

    /// 服务器级命令（INFO / SLOWLOG / PUBLISH）使用任意一条已钉住的连接，不再 SELECT。
    pub async fn get_server_connection(
        &self,
        id: &str,
    ) -> Result<redis::aio::ConnectionManager, String> {
        let sessions = self.sessions.lock().await;
        let session = sessions
            .get(id)
            .ok_or_else(|| "error.connection.not_connected".to_string())?;
        session
            .by_db
            .values()
            .next()
            .cloned()
            .ok_or_else(|| "error.connection.not_connected".to_string())
    }

    /// 为 Pub/Sub 或 MONITOR 打开独立客户端。端点与数据连接相同，因此会走 SSH 和 rustls。
    pub async fn open_dedicated_client(&self, id: &str, db: u32) -> Result<redis::Client, String> {
        let endpoint = self.endpoint_of(id).await?;
        endpoint.open_client(db)
    }

    async fn endpoint_of(&self, id: &str) -> Result<RedisEndpoint, String> {
        let sessions = self.sessions.lock().await;
        sessions
            .get(id)
            .map(|session| session.endpoint.clone())
            .ok_or_else(|| "error.connection.not_connected".to_string())
    }

    #[allow(dead_code)]
    pub async fn is_connected(&self, id: &str) -> bool {
        let sessions = self.sessions.lock().await;
        sessions.contains_key(id)
    }

    pub async fn register_subscriber(
        &self,
        id: String,
        handle: tauri::async_runtime::JoinHandle<()>,
    ) {
        let mut subscribers = self.subscribers.lock().await;
        if let Some(old) = subscribers.remove(&id) {
            old.abort();
        }
        subscribers.insert(id, handle);
    }

    pub async fn unregister_subscriber(&self, id: &str) {
        let mut subscribers = self.subscribers.lock().await;
        if let Some(handle) = subscribers.remove(id) {
            handle.abort();
        }
    }

    pub async fn register_monitor(&self, id: String, handle: tauri::async_runtime::JoinHandle<()>) {
        let mut monitors = self.monitors.lock().await;
        if let Some(old) = monitors.remove(&id) {
            old.abort();
        }
        monitors.insert(id, handle);
    }

    pub async fn unregister_monitor(&self, id: &str) {
        let mut monitors = self.monitors.lock().await;
        if let Some(handle) = monitors.remove(id) {
            handle.abort();
        }
    }
}

impl Default for RedisClientManager {
    fn default() -> Self {
        Self::new()
    }
}

/// 解析最终数据端点。
///
/// - Cluster：直接拒绝，避免把种子节点当成单机静默连上。
/// - Sentinel：向 Sentinel 查询当前 master，再连数据节点。
/// - Standalone：可选 SSH 隧道，Redis 拨本地转发端口。
pub async fn prepare_data_endpoint(
    config: &StoredConnection,
    context: Option<&SshTunnelContext>,
) -> Result<(RedisEndpoint, Option<SshTunnel>), String> {
    match config.connection_type.as_str() {
        "cluster" => Err("error.cluster.unsupported".to_string()),
        "sentinel" => {
            if config.ssh.as_ref().is_some_and(|ssh| ssh.enabled) {
                return Err("error.ssh.unsupported_for_cluster_sentinel".to_string());
            }
            let (host, port) = sentinel::resolve_master(config).await?;
            Ok((
                RedisEndpoint {
                    host,
                    port,
                    username: config.username.clone(),
                    password: config.password.clone(),
                    tls: config.tls.clone(),
                    via_ssh_tunnel: false,
                },
                None,
            ))
        }
        _ => {
            let tunnel = open_ssh_tunnel_if_needed(
                config.ssh.as_ref(),
                &config.host,
                config.port,
                "standalone",
                context,
            )
            .await?;
            let (host, port, via_ssh_tunnel) = match &tunnel {
                Some(tunnel) => {
                    let addr = tunnel.local_addr();
                    (addr.ip().to_string(), addr.port(), true)
                }
                None => (config.host.clone(), config.port, false),
            };
            Ok((
                RedisEndpoint {
                    host,
                    port,
                    username: config.username.clone(),
                    password: config.password.clone(),
                    tls: config.tls.clone(),
                    via_ssh_tunnel,
                },
                tunnel,
            ))
        }
    }
}

/// 若启用 SSH 隧道则建立之；返回 None 表示不需要隧道。
///
/// 错误返回 i18n key，由前端翻译展示。
pub async fn open_ssh_tunnel_if_needed(
    ssh: Option<&crate::config::store::SshConfig>,
    target_host: &str,
    target_port: u16,
    conn_type: &str,
    context: Option<&SshTunnelContext>,
) -> Result<Option<SshTunnel>, String> {
    let Some(ssh) = ssh else {
        return Ok(None);
    };
    if !ssh.enabled {
        return Ok(None);
    }
    if conn_type != "standalone" {
        return Err("error.ssh.unsupported_for_cluster_sentinel".to_string());
    }
    let Some(ctx) = context else {
        return Err("error.ssh.host_key_rejected".to_string());
    };
    let tunnel = ssh_tunnel::open(ssh, target_host, target_port, ctx)
        .await
        .map_err(|err| err.i18n_key().to_string())?;
    Ok(Some(tunnel))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::config::store::{ClusterConfig, ClusterNode, SentinelConfig};

    fn bare_config(connection_type: &str) -> StoredConnection {
        StoredConnection {
            id: "id".into(),
            name: "name".into(),
            host: "127.0.0.1".into(),
            port: 6379,
            username: None,
            password: None,
            db: 0,
            group: None,
            connection_type: connection_type.into(),
            ssh: None,
            tls: None,
            sentinel: None,
            cluster: Some(ClusterConfig {
                nodes: vec![ClusterNode {
                    host: "10.0.0.1".into(),
                    port: 7000,
                }],
            }),
        }
    }

    #[tokio::test]
    async fn cluster_is_rejected_without_dialing() {
        let err = match prepare_data_endpoint(&bare_config("cluster"), None).await {
            Err(err) => err,
            Ok(_) => panic!("Cluster 不应建立数据连接"),
        };
        assert_eq!(err, "error.cluster.unsupported");
    }

    #[tokio::test]
    async fn sentinel_without_nodes_is_rejected() {
        let mut config = bare_config("sentinel");
        config.cluster = None;
        config.sentinel = Some(SentinelConfig {
            nodes: vec![],
            master_name: "mymaster".into(),
            sentinel_password: None,
            has_sentinel_password: false,
            clear_password: false,
        });
        let err = match prepare_data_endpoint(&config, None).await {
            Err(err) => err,
            Ok(_) => panic!("没有 Sentinel 节点时不应建立连接"),
        };
        assert_eq!(err, "error.sentinel.no_nodes");
    }

    /// 挂起旧端点的真实 Redis 握手，在断开/重连后才放行，避免依赖 sleep 碰竞态。
    async fn finish_stale_connection(reconnect: bool) {
        use crate::redis::test_support::paused_redis_server;
        use std::time::Duration;

        let manager = Arc::new(RedisClientManager::new());
        let (old_addr, accepted, resume, old_server) = paused_redis_server();
        let mut old_config = bare_config("standalone");
        old_config.port = old_addr.port();
        let (old_endpoint, _) = prepare_data_endpoint(&old_config, None).await.unwrap();
        manager.sessions.lock().await.insert(
            old_config.id.clone(),
            Session {
                generation: uuid::Uuid::new_v4(),
                config: old_config.clone(),
                ssh_context: None,
                endpoint: old_endpoint,
                by_db: HashMap::new(),
                tunnel: None,
                probe_notify: Arc::new(Notify::new()),
                heartbeat_task: None,
            },
        );
        let pending_manager = Arc::clone(&manager);
        let pending = tokio::spawn(async move { pending_manager.get_connection("id", 3).await });
        tokio::time::timeout(Duration::from_secs(5), accepted)
            .await
            .unwrap()
            .unwrap();
        manager.disconnect("id").await.unwrap();

        let new_server = if reconnect {
            let (addr, _, resume, server) = paused_redis_server();
            resume.send(()).unwrap();
            let mut config = old_config;
            config.port = addr.port();
            tokio::time::timeout(
                Duration::from_secs(5),
                manager.connect_with_config(&config, None),
            )
            .await
            .unwrap()
            .unwrap();
            Some(server)
        } else {
            None
        };

        resume.send(()).unwrap();
        let result = tokio::time::timeout(Duration::from_secs(5), pending)
            .await
            .unwrap()
            .unwrap();
        assert!(matches!(result, Err(ref err) if err == "error.connection.not_connected"));
        {
            let sessions = manager.sessions.lock().await;
            if reconnect {
                let session = sessions.get("id").unwrap();
                assert_eq!(session.by_db.len(), 1);
                assert!(session.by_db.contains_key(&0));
                assert!(!session.by_db.contains_key(&3), "旧连接不得插入新会话");
            } else {
                assert!(!sessions.contains_key("id"), "断开后不得复活旧会话");
            }
        }
        manager.disconnect("id").await.unwrap();
        old_server.await.unwrap();
        if let Some(server) = new_server {
            server.await.unwrap();
        }
    }

    #[tokio::test]
    async fn reconnect_rejects_old_lazy_connection() {
        finish_stale_connection(true).await;
    }

    #[tokio::test]
    async fn disconnect_rejects_pending_lazy_connection() {
        finish_stale_connection(false).await;
    }

    #[tokio::test]
    async fn disconnect_removes_session_and_tunnel() {
        let manager = RedisClientManager::new();
        let tunnel = SshTunnel::test_handle("127.0.0.1:0".parse().unwrap());
        let health = tunnel.health();
        assert!(!health.is_closed().await);

        let config = bare_config("standalone");
        manager.sessions.lock().await.insert(
            "conn-1".into(),
            Session {
                generation: uuid::Uuid::new_v4(),
                config,
                ssh_context: None,
                endpoint: RedisEndpoint {
                    host: "127.0.0.1".into(),
                    port: 1,
                    username: None,
                    password: None,
                    tls: None,
                    via_ssh_tunnel: true,
                },
                by_db: HashMap::new(),
                tunnel: Some(tunnel),
                probe_notify: Arc::new(Notify::new()),
                heartbeat_task: None,
            },
        );

        manager.disconnect("conn-1").await.unwrap();
        assert!(!manager.sessions.lock().await.contains_key("conn-1"));
        assert!(health.is_closed().await);
    }

    #[tokio::test]
    async fn heartbeat_pings_all_opened_databases() {
        use crate::redis::test_support::mock_redis_server;
        use std::time::Duration;

        let server = mock_redis_server();
        let options = HeartbeatOptions {
            interval: Duration::from_millis(40),
            ping_timeout: Duration::from_secs(2),
            fast_retry_delays: vec![Duration::from_millis(20)],
            slow_retry_interval: Duration::from_millis(80),
        };
        let manager = RedisClientManager::with_heartbeat_for_test(options, None);
        let mut config = bare_config("standalone");
        config.port = server.addr.port();

        manager.connect_with_config(&config, None).await.unwrap();
        // 再懒打开第二个库，验证心跳会覆盖所有已打开的 db
        let _db2 = manager.get_connection(&config.id, 2).await.unwrap();
        let baseline_pings = server.ping_count();

        tokio::time::timeout(Duration::from_secs(3), async {
            loop {
                if server.ping_count() >= baseline_pings + 4 {
                    break;
                }
                tokio::time::sleep(Duration::from_millis(20)).await;
            }
        })
        .await
        .expect("心跳应在短时间内对所有已打开 db 发出多次 PING");

        // 主动 ping_session 也应返回正常延迟
        let latency = manager.ping_session(&config.id).await.unwrap();
        assert!(latency < 2000);

        manager.disconnect(&config.id).await.unwrap();
        server.shutdown();
    }

    #[tokio::test]
    async fn heartbeat_auto_reconnects_after_server_outage() {
        use crate::redis::heartbeat::ConnectionStatusPayload;
        use crate::redis::test_support::mock_redis_server;
        use std::time::Duration;

        let server = mock_redis_server();
        let (tx, mut rx) = tokio::sync::mpsc::unbounded_channel::<ConnectionStatusPayload>();
        let notifier: StatusNotifier = Arc::new(move |payload| {
            let _ = tx.send(payload);
        });
        let options = HeartbeatOptions {
            interval: Duration::from_millis(40),
            ping_timeout: Duration::from_millis(250),
            fast_retry_delays: vec![Duration::from_millis(30), Duration::from_millis(40)],
            slow_retry_interval: Duration::from_millis(60),
        };
        let manager = RedisClientManager::with_heartbeat_for_test(options, Some(notifier));
        let mut config = bare_config("standalone");
        config.port = server.addr.port();

        manager.connect_with_config(&config, None).await.unwrap();

        // 模拟服务端暂时拒绝所有请求（网络中断/服务器重启窗口）
        server.set_mode(crate::redis::test_support::MockServerMode::DropConnections);

        // 等待收到 reconnecting 事件
        let first = tokio::time::timeout(Duration::from_secs(3), rx.recv())
            .await
            .unwrap()
            .unwrap();
        assert_eq!(first.id, config.id);
        assert_eq!(first.status, "reconnecting");

        // 恢复服务端，应自动重连并推送 connected 事件
        server.set_mode(crate::redis::test_support::MockServerMode::Healthy);
        let recovered = tokio::time::timeout(Duration::from_secs(4), async {
            while let Some(ev) = rx.recv().await {
                if ev.status == "connected" {
                    return ev;
                }
            }
            panic!("事件通道提前关闭");
        })
        .await
        .expect("服务端恢复后应自动重连成功");
        assert_eq!(recovered.error, None);

        // 恢复后可以正常执行命令
        let mut conn = manager.get_connection(&config.id, 0).await.unwrap();
        let pong: String = redis::cmd("PING").query_async(&mut conn).await.unwrap();
        assert_eq!(pong, "PONG");

        manager.disconnect(&config.id).await.unwrap();
        server.shutdown();
    }

    #[tokio::test]
    async fn heartbeat_stops_retrying_on_permanent_auth_error() {
        use crate::redis::heartbeat::ConnectionStatusPayload;
        use crate::redis::test_support::{mock_redis_server, MockServerMode};
        use std::time::Duration;

        let server = mock_redis_server();
        let (tx, mut rx) = tokio::sync::mpsc::unbounded_channel::<ConnectionStatusPayload>();
        let notifier: StatusNotifier = Arc::new(move |payload| {
            let _ = tx.send(payload);
        });
        let options = HeartbeatOptions {
            interval: Duration::from_millis(40),
            ping_timeout: Duration::from_millis(250),
            fast_retry_delays: vec![
                Duration::from_millis(20),
                Duration::from_millis(20),
                Duration::from_millis(20),
            ],
            slow_retry_interval: Duration::from_millis(30),
        };
        let manager = RedisClientManager::with_heartbeat_for_test(options, Some(notifier));
        let mut config = bare_config("standalone");
        config.port = server.addr.port();

        manager.connect_with_config(&config, None).await.unwrap();
        server.set_mode(MockServerMode::RejectAuth);

        let lost_event = tokio::time::timeout(Duration::from_secs(3), async {
            while let Some(ev) = rx.recv().await {
                if ev.status == "lost" {
                    return ev;
                }
            }
            panic!("未收到 lost 事件");
        })
        .await
        .expect("遇到永久认证错误应尽快发出 lost 事件");

        assert!(
            lost_event
                .error
                .as_deref()
                .unwrap_or("")
                .contains("WRONGPASS"),
            "错误信息应包含 WRONGPASS，实际：{:?}",
            lost_event.error
        );

        // 记录进入 lost 后的连接次数，确认心跳任务已停止，不会继续刷服务端
        let accepts_after_lost = server.accept_count();
        tokio::time::sleep(Duration::from_millis(160)).await;
        assert_eq!(
            server.accept_count(),
            accepts_after_lost,
            "永久认证错误后不得继续后台循环重试"
        );

        manager.disconnect(&config.id).await.unwrap();
        server.shutdown();
    }

    #[tokio::test]
    async fn disconnect_during_auto_reconnect_does_not_revive_session() {
        use crate::redis::heartbeat::ConnectionStatusPayload;
        use crate::redis::test_support::{mock_redis_server, MockServerMode};
        use std::time::Duration;

        let server = mock_redis_server();
        let (tx, mut rx) = tokio::sync::mpsc::unbounded_channel::<ConnectionStatusPayload>();
        let notifier: StatusNotifier = Arc::new(move |payload| {
            let _ = tx.send(payload);
        });
        let options = HeartbeatOptions {
            interval: Duration::from_millis(30),
            ping_timeout: Duration::from_millis(200),
            fast_retry_delays: vec![Duration::from_millis(80)],
            slow_retry_interval: Duration::from_millis(80),
        };
        let manager = RedisClientManager::with_heartbeat_for_test(options, Some(notifier));
        let mut config = bare_config("standalone");
        config.port = server.addr.port();

        manager.connect_with_config(&config, None).await.unwrap();
        server.set_mode(MockServerMode::DropConnections);

        let ev = tokio::time::timeout(Duration::from_secs(3), rx.recv())
            .await
            .unwrap()
            .unwrap();
        assert_eq!(ev.status, "reconnecting");

        // 重连退避期间用户主动断开，并恢复服务端
        manager.disconnect(&config.id).await.unwrap();
        server.set_mode(MockServerMode::Healthy);
        tokio::time::sleep(Duration::from_millis(180)).await;

        assert!(
            !manager.sessions.lock().await.contains_key(&config.id),
            "断开后旧心跳不得复活会话"
        );
        while let Ok(extra) = rx.try_recv() {
            assert_ne!(
                extra.status, "connected",
                "已断开会话不得收到旧心跳的 connected 脏事件"
            );
        }
        server.shutdown();
    }
}

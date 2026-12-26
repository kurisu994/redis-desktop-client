use crate::redis::client::RedisClientManager;
use redis::AsyncCommands;
use serde::{Deserialize, Serialize};
use tauri::State;

/// 扫描结果中的 Key 条目
#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct KeyEntry {
    pub key: String,
    pub key_type: String,
}

/// SCAN 扫描结果
#[derive(Debug, Clone, Serialize)]
pub struct ScanResult {
    pub cursor: u64,
    pub keys: Vec<KeyEntry>,
}

/// 数据库信息
#[derive(Debug, Clone, Serialize)]
pub struct DbInfo {
    pub db_count: u32,
    pub db_sizes: Vec<DbSize>,
}

/// 单个数据库的 Key 数量
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct DbSize {
    pub db: u32,
    pub size: u64,
}

/// Key 详细信息
#[derive(Debug, Clone, Serialize)]
pub struct KeyInfo {
    pub key_type: String,
    pub ttl: i64,
    pub size: i64,
    pub encoding: String,
    pub length: i64,
}

/// 单次扫描 Key 数量上限
const MAX_SCAN_COUNT: u64 = 10000;

fn validate_count(count: u64, max: u64) -> Result<(), String> {
    if count == 0 || count > max {
        return Err(format!("count 必须在 1-{} 范围内", max));
    }
    Ok(())
}

/// 基于 SCAN 分页扫描 Key 列表 + pipeline 批量 TYPE
#[tauri::command]
pub async fn scan_keys(
    pool: State<'_, RedisClientManager>,
    id: String,
    db: u32,
    cursor: u64,
    pattern: String,
    count: u64,
) -> Result<ScanResult, String> {
    validate_count(count, MAX_SCAN_COUNT)?;

    let mut conn = pool.get_connection(&id, db).await?;

    // SCAN 扫描
    let scan_pattern = if pattern.is_empty() {
        "*".to_string()
    } else {
        pattern
    };
    let (new_cursor, raw_keys): (u64, Vec<String>) = redis::cmd("SCAN")
        .arg(cursor)
        .arg("MATCH")
        .arg(&scan_pattern)
        .arg("COUNT")
        .arg(count)
        .query_async(&mut conn)
        .await
        .map_err(|e| e.to_string())?;

    // Pipeline 批量获取 TYPE
    let mut keys = Vec::with_capacity(raw_keys.len());
    if !raw_keys.is_empty() {
        let mut pipe = redis::pipe();
        for k in &raw_keys {
            pipe.cmd("TYPE").arg(k);
        }
        let types: Vec<String> = pipe
            .query_async(&mut conn)
            .await
            .map_err(|e| e.to_string())?;

        for (k, t) in raw_keys.into_iter().zip(types) {
            // 规范化 RedisJSON 类型名
            let key_type = if t == "ReJSON-RL" {
                "rejson".to_string()
            } else {
                t
            };
            keys.push(KeyEntry { key: k, key_type });
        }
    }

    Ok(ScanResult {
        cursor: new_cursor,
        keys,
    })
}

/// 默认数据库数量（当实例禁用 CONFIG 命令且无法探测库数时兜底）
const DEFAULT_DB_COUNT: u32 = 16;

/// 判断 Redis 错误是否属于命令被禁用、重命名或无权限（如云托管 Redis 禁用 CONFIG）
fn is_command_restricted_error(err: &redis::RedisError) -> bool {
    // 绝不吞掉网络 IO 故障
    if err.is_io_error() {
        return false;
    }

    let msg = err.to_string().to_ascii_lowercase();
    // 认证类错误需要透传给上层处理，不能静默降级
    if msg.contains("wrongpass")
        || msg.contains("noauth")
        || msg.contains("invalid username-password")
        || msg.contains("authentication required")
    {
        return false;
    }

    msg.contains("unknown command")
        || msg.contains("noperm")
        || msg.contains("no permissions")
        || msg.contains("not allowed")
        || msg.contains("not support")
        || msg.contains("unsupported")
        || msg.contains("disabled")
        || msg.contains("forbidden")
}

/// 解析 INFO keyspace 返回的各数据库 Key 数量
fn parse_keyspace_db_sizes(info: &str) -> Vec<DbSize> {
    let mut db_sizes = Vec::new();
    for line in info.lines() {
        // 格式: db0:keys=1245,expires=10,avg_ttl=0
        if let Some(rest) = line.strip_prefix("db") {
            if let Some((db_str, kv)) = rest.split_once(':') {
                if let Ok(db_num) = db_str.parse::<u32>() {
                    let size = kv
                        .split(',')
                        .find_map(|part| {
                            part.strip_prefix("keys=")
                                .and_then(|v| v.parse::<u64>().ok())
                        })
                        .unwrap_or(0);
                    db_sizes.push(DbSize { db: db_num, size });
                }
            }
        }
    }
    db_sizes
}

/// 查询数据库数量与各库 Key 统计；在云 Redis/ACL 禁用 CONFIG 或 INFO 时优雅降级
async fn query_db_info<C: redis::aio::ConnectionLike>(conn: &mut C) -> Result<DbInfo, String> {
    // 尝试获取数据库数量配置；禁用 CONFIG 命令时回退到默认值
    let configured_db_count = match redis::cmd("CONFIG")
        .arg("GET")
        .arg("databases")
        .query_async::<Vec<String>>(conn)
        .await
    {
        Ok(config) => config.get(1).and_then(|v| v.parse::<u32>().ok()),
        Err(err) if is_command_restricted_error(&err) => {
            log::debug!("CONFIG GET databases 受限，回退默认库数: {err}");
            None
        }
        Err(err) => return Err(err.to_string()),
    };

    // 解析 INFO keyspace；若连 INFO 也被 ACL 禁用，则回退为空统计
    let db_sizes = match redis::cmd("INFO")
        .arg("keyspace")
        .query_async::<String>(conn)
        .await
    {
        Ok(info) => parse_keyspace_db_sizes(&info),
        Err(err) if is_command_restricted_error(&err) => {
            log::debug!("INFO keyspace 受限，返回空 keyspace 统计: {err}");
            Vec::new()
        }
        Err(err) => return Err(err.to_string()),
    };

    // 若 keyspace 中出现了高位库（如 db20），确保 db_count 覆盖所有已知非空库
    let max_keyspace_db = db_sizes
        .iter()
        .map(|item| item.db.saturating_add(1))
        .max()
        .unwrap_or(0);
    let db_count = configured_db_count
        .unwrap_or(DEFAULT_DB_COUNT)
        .max(max_keyspace_db);

    Ok(DbInfo { db_count, db_sizes })
}

/// 获取数据库信息 — 解析 CONFIG databases 与 INFO keyspace
#[tauri::command]
pub async fn get_db_info(
    pool: State<'_, RedisClientManager>,
    id: String,
) -> Result<DbInfo, String> {
    let mut conn = pool.get_server_connection(&id).await?;
    query_db_info(&mut conn).await
}

/// 切换数据库
#[tauri::command]
pub async fn select_database(
    pool: State<'_, RedisClientManager>,
    id: String,
    db: u32,
) -> Result<(), String> {
    // 预热该 db 的独立连接。真正的命令走同一条已钉住的连接，不再 SELECT。
    let _conn = pool.get_connection(&id, db).await?;
    Ok(())
}

/// 获取 Key 详细信息 — TYPE + TTL + MEMORY USAGE + OBJECT ENCODING
#[tauri::command]
pub async fn get_key_info(
    pool: State<'_, RedisClientManager>,
    id: String,
    db: u32,
    key: String,
) -> Result<KeyInfo, String> {
    let mut conn = pool.get_connection(&id, db).await?;

    // Pipeline 批量获取信息
    let mut pipe = redis::pipe();
    pipe.cmd("TYPE").arg(&key);
    pipe.cmd("TTL").arg(&key);
    pipe.cmd("MEMORY").arg("USAGE").arg(&key);
    pipe.cmd("OBJECT").arg("ENCODING").arg(&key);

    let results: (String, i64, redis::Value, redis::Value) = pipe
        .query_async(&mut conn)
        .await
        .map_err(|e| e.to_string())?;

    let size = match results.2 {
        redis::Value::Int(n) => n,
        _ => -1,
    };

    let encoding = match results.3 {
        redis::Value::BulkString(ref bytes) => String::from_utf8_lossy(bytes).to_string(),
        redis::Value::SimpleString(ref s) => s.clone(),
        _ => "unknown".to_string(),
    };

    // 规范化 RedisJSON 类型名
    let key_type = if results.0 == "ReJSON-RL" {
        "rejson".to_string()
    } else {
        results.0
    };

    // 获取集合长度
    let length: i64 = match key_type.as_str() {
        "string" => conn.strlen(&key).await.unwrap_or(0) as i64,
        "hash" => conn.hlen(&key).await.unwrap_or(0) as i64,
        "list" => conn.llen(&key).await.unwrap_or(0) as i64,
        "set" => conn.scard(&key).await.unwrap_or(0) as i64,
        "zset" => conn.zcard(&key).await.unwrap_or(0) as i64,
        "stream" => redis::cmd("XLEN")
            .arg(&key)
            .query_async::<i64>(&mut conn)
            .await
            .unwrap_or(0),
        "rejson" => {
            // 尝试 JSON.OBJLEN（对象），失败则尝试 JSON.ARRLEN（数组），再失败返回 0
            match redis::cmd("JSON.OBJLEN")
                .arg(&key)
                .arg("$")
                .query_async::<i64>(&mut conn)
                .await
            {
                Ok(n) => n,
                Err(_) => redis::cmd("JSON.ARRLEN")
                    .arg(&key)
                    .arg("$")
                    .query_async::<i64>(&mut conn)
                    .await
                    .unwrap_or(0),
            }
        }
        _ => 0,
    };

    Ok(KeyInfo {
        key_type,
        ttl: results.1,
        size,
        encoding,
        length,
    })
}

/// 批量删除 Key
#[tauri::command]
pub async fn delete_keys(
    pool: State<'_, RedisClientManager>,
    id: String,
    db: u32,
    keys: Vec<String>,
) -> Result<u64, String> {
    let mut conn = pool.get_connection(&id, db).await?;

    let count: u64 = conn.del(&keys).await.map_err(|e| e.to_string())?;
    Ok(count)
}

/// 重命名 Key
#[tauri::command]
pub async fn rename_key(
    pool: State<'_, RedisClientManager>,
    id: String,
    db: u32,
    old_key: String,
    new_key: String,
) -> Result<(), String> {
    let mut conn = pool.get_connection(&id, db).await?;

    conn.rename(&old_key, &new_key)
        .await
        .map_err(|e| e.to_string())
}

/// 设置 Key 的 TTL — ttl=-1 表示持久化（移除 TTL）
#[tauri::command]
pub async fn set_key_ttl(
    pool: State<'_, RedisClientManager>,
    id: String,
    db: u32,
    key: String,
    ttl: i64,
) -> Result<(), String> {
    let mut conn = pool.get_connection(&id, db).await?;

    if ttl < 0 {
        conn.persist(&key).await.map_err(|e| e.to_string())
    } else {
        conn.expire(&key, ttl).await.map_err(|e| e.to_string())
    }
}

/// 复制 Key — 通过 DUMP + RESTORE 实现
#[tauri::command]
pub async fn copy_key(
    pool: State<'_, RedisClientManager>,
    id: String,
    db: u32,
    src: String,
    dst: String,
) -> Result<(), String> {
    let mut conn = pool.get_connection(&id, db).await?;

    let dump: Vec<u8> = redis::cmd("DUMP")
        .arg(&src)
        .query_async(&mut conn)
        .await
        .map_err(|e| e.to_string())?;

    let ttl: i64 = redis::cmd("PTTL")
        .arg(&src)
        .query_async(&mut conn)
        .await
        .map_err(|e| e.to_string())?;

    let restore_ttl = if ttl < 0 { 0 } else { ttl };

    redis::cmd("RESTORE")
        .arg(&dst)
        .arg(restore_ttl)
        .arg(dump)
        .query_async::<()>(&mut conn)
        .await
        .map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Write;
    use std::net::{SocketAddr, TcpListener};
    use std::time::Duration;

    /// 启动轻量假 Redis 服务端，按命令名返回预设 RESP 字节流；返回 None 时主动断开连接
    fn spawn_mock_db_info_server(
        config_reply: Option<Vec<u8>>,
        info_reply: Option<Vec<u8>>,
    ) -> SocketAddr {
        let listener = TcpListener::bind("127.0.0.1:0").unwrap();
        let addr = listener.local_addr().unwrap();

        std::thread::spawn(move || {
            if let Ok((mut stream, _)) = listener.accept() {
                let _ = stream.set_read_timeout(Some(Duration::from_secs(5)));
                let _ = stream.set_write_timeout(Some(Duration::from_secs(5)));
                let mut parser = redis::Parser::new();

                while let Ok(value) = parser.parse_value(&mut stream) {
                    let cmd_name = match value {
                        redis::Value::Array(ref args) => match args.first() {
                            Some(redis::Value::BulkString(bytes)) => {
                                String::from_utf8_lossy(bytes).to_ascii_uppercase()
                            }
                            _ => String::new(),
                        },
                        _ => String::new(),
                    };

                    let reply: Option<&[u8]> = match cmd_name.as_str() {
                        "CONFIG" => config_reply.as_deref(),
                        "INFO" => info_reply.as_deref(),
                        "PING" => Some(b"+PONG\r\n"),
                        _ => Some(b"+OK\r\n"),
                    };

                    let Some(bytes) = reply else {
                        break;
                    };
                    if stream
                        .write_all(bytes)
                        .and_then(|()| stream.flush())
                        .is_err()
                    {
                        break;
                    }
                }
            }
        });

        addr
    }

    /// 将多行文本编码为 RESP Bulk String
    fn resp_bulk_string(content: &str) -> Vec<u8> {
        format!("${}\r\n{}\r\n", content.len(), content).into_bytes()
    }

    #[tokio::test]
    async fn query_db_info_falls_back_when_config_command_is_unknown() {
        let info_payload =
            "# Keyspace\r\ndb0:keys=12,expires=1,avg_ttl=0\r\ndb3:keys=5,expires=0,avg_ttl=0\r\n";
        let addr = spawn_mock_db_info_server(
            Some(
                b"-ERR unknown command 'CONFIG', with args beginning with: 'GET' 'databases'\r\n"
                    .to_vec(),
            ),
            Some(resp_bulk_string(info_payload)),
        );

        let client = redis::Client::open(format!("redis://{addr}")).unwrap();
        let mut conn = client.get_multiplexed_async_connection().await.unwrap();
        let info = query_db_info(&mut conn).await.unwrap();

        assert_eq!(info.db_count, DEFAULT_DB_COUNT);
        assert_eq!(
            info.db_sizes,
            vec![DbSize { db: 0, size: 12 }, DbSize { db: 3, size: 5 }]
        );
    }

    #[tokio::test]
    async fn query_db_info_expands_db_count_for_high_keyspace_index_when_config_denied() {
        let info_payload = "# Keyspace\r\ndb20:keys=7,expires=0,avg_ttl=0\r\n";
        let addr = spawn_mock_db_info_server(
            Some(
                b"-NOPERM this user has no permissions to run the 'config|get' command\r\n"
                    .to_vec(),
            ),
            Some(resp_bulk_string(info_payload)),
        );

        let client = redis::Client::open(format!("redis://{addr}")).unwrap();
        let mut conn = client.get_multiplexed_async_connection().await.unwrap();
        let info = query_db_info(&mut conn).await.unwrap();

        assert_eq!(info.db_count, 21);
        assert_eq!(info.db_sizes, vec![DbSize { db: 20, size: 7 }]);
    }

    #[tokio::test]
    async fn query_db_info_uses_configured_count_and_propagates_io_errors() {
        // 正常支持 CONFIG GET databases 时应返回实际配置库数
        let addr_ok = spawn_mock_db_info_server(
            Some(b"*2\r\n$9\r\ndatabases\r\n$1\r\n8\r\n".to_vec()),
            Some(resp_bulk_string(
                "# Keyspace\r\ndb1:keys=4,expires=0,avg_ttl=0\r\n",
            )),
        );
        let client_ok = redis::Client::open(format!("redis://{addr_ok}")).unwrap();
        let mut conn_ok = client_ok.get_multiplexed_async_connection().await.unwrap();
        let info = query_db_info(&mut conn_ok).await.unwrap();
        assert_eq!(info.db_count, 8);
        assert_eq!(info.db_sizes, vec![DbSize { db: 1, size: 4 }]);

        // 服务端在 CONFIG 阶段直接断开连接（IO 错误）必须返回 Err，不得静默降级
        let addr_drop = spawn_mock_db_info_server(None, None);
        let client_drop = redis::Client::open(format!("redis://{addr_drop}")).unwrap();
        let mut conn_drop = client_drop
            .get_multiplexed_async_connection()
            .await
            .unwrap();
        assert!(query_db_info(&mut conn_drop).await.is_err());
    }
}

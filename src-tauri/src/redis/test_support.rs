//! 不依赖外部 Redis 的连接回归测试工具。

use std::io::{Read, Write};
use std::net::{SocketAddr, TcpListener};
use std::sync::atomic::{AtomicBool, AtomicU8, AtomicUsize, Ordering};
use std::sync::Arc;
use std::time::Duration;
use tokio::sync::oneshot;

/// 为 Redis 建连时的 SELECT / CLIENT SETINFO 等命令返回 OK，PING 返回 PONG。
pub(super) fn serve_redis(mut stream: impl Read + Write) {
    let mut parser = redis::Parser::new();
    while let Ok(value) = parser.parse_value(&mut stream) {
        let is_ping = matches!(
            value,
            redis::Value::Array(ref args)
                if matches!(args.first(), Some(redis::Value::BulkString(cmd)) if cmd == b"PING")
        );
        let reply: &[u8] = if is_ping { b"+PONG\r\n" } else { b"+OK\r\n" };
        if stream
            .write_all(reply)
            .and_then(|()| stream.flush())
            .is_err()
        {
            break;
        }
    }
}

/// 测试用假 Redis 服务端工作模式
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
#[repr(u8)]
pub(super) enum MockServerMode {
    Healthy = 0,
    /// 模拟网络中断：已连上的连接关闭，新连接立即断开
    DropConnections = 1,
    /// 模拟永久认证失败：所有请求返回 WRONGPASS 错误
    RejectAuth = 2,
}

/// 可切换工作模式的本地假 Redis 服务，用于心跳、重连与错误熔断单测
pub(super) struct MockRedisServer {
    pub addr: SocketAddr,
    mode: Arc<AtomicU8>,
    stop: Arc<AtomicBool>,
    pings: Arc<AtomicUsize>,
    accepts: Arc<AtomicUsize>,
}

impl MockRedisServer {
    pub(super) fn set_mode(&self, mode: MockServerMode) {
        self.mode.store(mode as u8, Ordering::SeqCst);
    }

    pub(super) fn ping_count(&self) -> usize {
        self.pings.load(Ordering::SeqCst)
    }

    pub(super) fn accept_count(&self) -> usize {
        self.accepts.load(Ordering::SeqCst)
    }

    pub(super) fn shutdown(self) {
        self.stop.store(true, Ordering::SeqCst);
    }
}

/// 启动可动态切换故障模式的本地多连接假 Redis 服务
pub(super) fn mock_redis_server() -> MockRedisServer {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    listener.set_nonblocking(true).unwrap();
    let addr = listener.local_addr().unwrap();
    let mode = Arc::new(AtomicU8::new(MockServerMode::Healthy as u8));
    let stop = Arc::new(AtomicBool::new(false));
    let pings = Arc::new(AtomicUsize::new(0));
    let accepts = Arc::new(AtomicUsize::new(0));

    let mode_loop = Arc::clone(&mode);
    let stop_loop = Arc::clone(&stop);
    let pings_loop = Arc::clone(&pings);
    let accepts_loop = Arc::clone(&accepts);

    std::thread::spawn(move || {
        while !stop_loop.load(Ordering::SeqCst) {
            match listener.accept() {
                Ok((mut stream, _)) => {
                    accepts_loop.fetch_add(1, Ordering::SeqCst);
                    let mode_conn = Arc::clone(&mode_loop);
                    let stop_conn = Arc::clone(&stop_loop);
                    let pings_conn = Arc::clone(&pings_loop);
                    std::thread::spawn(move || {
                        let _ = stream.set_nonblocking(false);
                        let _ = stream.set_read_timeout(Some(Duration::from_millis(50)));
                        let _ = stream.set_write_timeout(Some(Duration::from_secs(2)));
                        let mut parser = redis::Parser::new();
                        while !stop_conn.load(Ordering::SeqCst) {
                            let cur = mode_conn.load(Ordering::SeqCst);
                            if cur == MockServerMode::DropConnections as u8 {
                                break;
                            }
                            match parser.parse_value(&mut stream) {
                                Ok(value) => {
                                    let cur = mode_conn.load(Ordering::SeqCst);
                                    if cur == MockServerMode::DropConnections as u8 {
                                        break;
                                    }
                                    if cur == MockServerMode::RejectAuth as u8 {
                                        let _ = stream.write_all(
                                            b"-WRONGPASS invalid username-password pair\r\n",
                                        );
                                        let _ = stream.flush();
                                        continue;
                                    }
                                    let is_ping = matches!(
                                        value,
                                        redis::Value::Array(ref args)
                                            if matches!(args.first(), Some(redis::Value::BulkString(cmd)) if cmd == b"PING")
                                    );
                                    let reply: &[u8] = if is_ping {
                                        pings_conn.fetch_add(1, Ordering::SeqCst);
                                        b"+PONG\r\n"
                                    } else {
                                        b"+OK\r\n"
                                    };
                                    if stream
                                        .write_all(reply)
                                        .and_then(|()| stream.flush())
                                        .is_err()
                                    {
                                        break;
                                    }
                                }
                                Err(err) if err.is_timeout() => continue,
                                Err(_) => break,
                            }
                        }
                    });
                }
                Err(err) if err.kind() == std::io::ErrorKind::WouldBlock => {
                    std::thread::sleep(Duration::from_millis(10));
                }
                Err(_) => break,
            }
        }
    });

    MockRedisServer {
        addr,
        mode,
        stop,
        pings,
        accepts,
    }
}

/// 建立单连接测试服务；接收 TCP 后等待 resume，便于精确控制异步建连的完成顺序。
pub(super) fn paused_redis_server() -> (
    SocketAddr,
    oneshot::Receiver<()>,
    oneshot::Sender<()>,
    tokio::task::JoinHandle<()>,
) {
    let listener = TcpListener::bind("127.0.0.1:0").unwrap();
    let addr = listener.local_addr().unwrap();
    let (accepted_tx, accepted_rx) = oneshot::channel();
    let (resume_tx, resume_rx) = oneshot::channel();
    let task = tokio::task::spawn_blocking(move || {
        let (stream, _) = listener.accept().unwrap();
        stream
            .set_read_timeout(Some(Duration::from_secs(5)))
            .unwrap();
        stream
            .set_write_timeout(Some(Duration::from_secs(5)))
            .unwrap();
        let _ = accepted_tx.send(());
        if resume_rx.blocking_recv().is_ok() {
            serve_redis(stream);
        }
    });
    (addr, accepted_rx, resume_tx, task)
}

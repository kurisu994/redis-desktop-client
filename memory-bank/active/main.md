# main

## 当前任务：连接心跳维护与原地重连

- **目标**：解决长时间不操作导致 Redis / SSH 隧道断连且无法原地重连（被迫先断开关闭 Tab 再重新连接）的问题。
- **实现要点**：
  - SSH 隧道启用 `russh` 15s Keepalive（`keepalive_max = 3`），关闭原误用的 3600s `inactivity_timeout`，补充 `SshTunnelHealth` 与后台静默重连 `allow_tofu = false` 控制。
  - Redis `ConnectionManager` 开启 TCP Keepalive（20s/10s）与合理连接/响应超时（10s/30s）。
  - 新增 `src-tauri/src/redis/heartbeat.rs`，会话后台每 25s 探活全部已打开 db 与隧道，断线时受 `generation` 保护无锁退避自动重连；认证/安全永久错误熔断停止重试。
  - 新增 `reconnect_redis` / `ping_redis` IPC 与 `redis://connection-status` 事件；前端扩展 `reconnecting` / `lost` 状态，保持工作区不卸载，并提供顶部断线横幅、右键菜单、双击红点及 ⌘K 命令面板原地重连，窗口恢复可见时自动节流探活。
- **验收标准**：`just i18n-check`、`just fmt`、`just lint-web`、`just lint-rust`、`just test-rust` 全部通过，`memory-bank` 单文件 < 9,000 字符。

## 历史状态

v0.2.11 已完成发布验收（见 [v0.2.11 发布档案](../archive/2026-10/v0.2.11-release.md)）；PR #3 连接隔离与 TLS/机密修复已合入 `main`。

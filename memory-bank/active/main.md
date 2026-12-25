# main

## 当前状态

- 已完成连接心跳维护与原地重连功能提交（`72d69ee`）：含 SSH 隧道 15s Keepalive、Redis 连接池 TCP Keepalive（20s/10s）与超时配置、25s 多 DB 后台心跳与 generation 隔离自动重连、认证/安全错误熔断、`reconnect_redis` / `ping_redis` 命令、前端 `reconnecting` / `lost` 会话保持及四处原地重连入口。
- 正在发布 **`v0.2.12`**（包含 PR #3 连接按 DB 隔离 / rustls TLS / 机密脱敏与导出 v2，以及连接心跳保活与原地重连功能），将推送 `main` 并打 `v0.2.12` 标签触发 GitHub Actions CI 与 Release 构建。

## 历史状态

v0.2.11 已完成发布验收（见 [v0.2.11 发布档案](../archive/2026-10/v0.2.11-release.md)）；PR #3 连接隔离与 TLS/机密修复已合入 `main`。

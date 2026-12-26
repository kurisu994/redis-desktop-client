# main

## 当前状态

- **`v0.2.13` 已完成三端四架构发布验收**：`main` CI（`#51883721977`，6/6）与 Release（`#51883890204`，4/4）全部成功，17 个公开附件、7 份 minisign 签名（公钥 ID `7C7198452C899DB6`）、`latest.json` 的 11 个平台条目及 `releases/latest/download/latest.json` 端点均核验通过（完整记录见 [v0.2.13 发布档案](../archive/2026-12/v0.2.13-release.md)）。
- CI 与 Release 的 macOS 构建矩阵已拆分为 `macos-15`（`aarch64-apple-darwin`）+ `macos-15-intel`（`x86_64-apple-darwin`）（提交 `4cdf6d0`），成功避开 `macos-latest` Arm64 机池容量超时问题（`v0.2.12` 重跑 `#51757335779` 仍超时失败，由 `v0.2.13` 完整替代）。

## 历史状态

v0.2.11 已完成发布验收（见 [v0.2.11 发布档案](../archive/2026-10/v0.2.11-release.md)）；PR #3 连接隔离与 TLS/机密修复已合入 `main`。

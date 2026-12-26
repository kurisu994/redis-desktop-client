# main

## 当前状态

- 已对 `v0.2.12` Release 流水线（Run `#51757335779`）失败的两个 macOS 任务发起重跑；定位根因为 GitHub Actions `macos-latest`（macOS 26 Arm64）托管池容量不足导致排队 15 分钟未分配到 Runner。
- 已优化 `.github/workflows/ci.yml` 与 `.github/workflows/release.yml`（`4cdf6d0`）：将 Apple Silicon 与 Intel 拆分至 `macos-15` 与 `macos-15-intel` 独立托管池，并在 Job 名称中附带 `${{ matrix.target }}` 区分双架构。
- 正在发布 **`v0.2.13`**（包含 MITNC-1.0 许可证切换与 macOS 构建机池拆分修复），推送 `main` 并创建 `v0.2.13` annotated tag 触发跨平台 Release 流水线补齐三端产物。

## 历史状态

v0.2.11 已完成发布验收（见 [v0.2.11 发布档案](../archive/2026-10/v0.2.11-release.md)）；PR #3 连接隔离与 TLS/机密修复已合入 `main`。

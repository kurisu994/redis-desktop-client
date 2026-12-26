# main

## 当前状态

- **Apple HIG 界面与窗口交互升级已完成并推送至 `origin/main`**（4 个独立原子提交）：
  - `76396bb`：建立 Apple HIG 设计令牌（SF Pro / PingFang SC / SF Mono 系统字体栈、Apple System Blue、三级语义表面色），收敛 14 个基础 UI 原子，升级 `ConfirmDangerDialog`（macOS Alert）、`CommandPalette`（Spotlight）、`SshTofuDialog` 与 `UpdateDialog`。
  - `36882e2`：配置 Tauri `titleBarStyle: "Overlay"`、`hiddenTitle: true` 与窗口拖拽/最大化最小权限；新建毛玻璃 `ContextMenu`；重构主页为全高 Source List 侧边栏 + 融合式 Unified Toolbar（含 macOS 红绿灯避让与中央 Segmented Control 工作区切换）；`ConnectionItem` 移除原生 `confirm()` 与手写右键菜单。
  - `07154ed`：数据浏览器升级为语义表面色、1px hairline 拖拽条、macOS Status Bar、Search Field、Segmented Control 与 NSTableView；`KeyList`/`KeyTree` 移除荧光阴影与原生 checkbox（零 `backdrop-blur` 性能红线）；`KeyDetail` 移除原生 `prompt()`、手写更多菜单及硬编码中文；`StringViewer`/`ValueFormatEditor` 升级为 Segmented Pill 与标准 `DropdownMenu`。
  - `01b8319`：设置页重构为 macOS System Settings Inset Grouped 分组卡片；监控页升级为 Activity Monitor 仪表卡与柔和图表；CLI 终端升级紧凑子标签条与毛玻璃补全浮层；Pub/Sub 整理分组工具条且消息列表保持零模糊渲染；连接及导入导出弹窗统一为 macOS Sheet 分组风格。
  - **本地验证全绿**：`just fmt`、`just lint`（ESLint + `tsc --noEmit` + `cargo clippy -D warnings`）、`just i18n-check`、`just test-rust`（67 passed / 0 failed）与 `just build-web` 全部通过。
- **`v0.2.13` 已完成三端四架构发布验收**：`main` CI（`#51883721977`，6/6）与 Release（`#51883890204`，4/4）全部成功，17 个公开附件、7 份 minisign 签名（公钥 ID `7C7198452C899DB6`）、`latest.json` 的 11 个平台条目及 `releases/latest/download/latest.json` 端点均核验通过（完整记录见 [v0.2.13 发布档案](../archive/2026-12/v0.2.13-release.md)）。
- CI 与 Release 的 macOS 构建矩阵已拆分为 `macos-15`（`aarch64-apple-darwin`）+ `macos-15-intel`（`x86_64-apple-darwin`）（提交 `4cdf6d0`），成功避开 `macos-latest` Arm64 机池容量超时问题（`v0.2.12` 重跑 `#51757335779` 仍超时失败，由 `v0.2.13` 完整替代）。

## 历史状态

v0.2.11 已完成发布验收（见 [v0.2.11 发布档案](../archive/2026-10/v0.2.11-release.md)）；PR #3 连接隔离与 TLS/机密修复已合入 `main`。

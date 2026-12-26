# journal — kurisu

> 只追加，不修改历史条目。每段结尾保留一个空行（`merge=union` 依赖它分隔条目）。

## 2026-09-11 memory-bank 迁移到四层结构

- 项目原为旧版 6 枢纽结构，按 `~/develop/Agent/rules/memory-bank.md` 迁移到共识层 / 任务层 / 个人层 / 归档层。
- 用 `migrate_legacy.py --plan/--apply` 做机械搬运，AI 负责语义合并与按领域拆分。
- 拆分结果：`00-project.md`（无 paths）+ `10-frontend` / `20-backend` / `21-tauri-config` / `30-deps` / `31-build-tools` / `32-ci-release`，全部 < 9,000 字符。
- 坑一：`techContext.md` 里版本号停在 `0.2.8`，`progress.md` 把 SSH/TOFU 记成 `0.3.0` / `0.3.1`，而 git tag 只有 `v0.2.9`。以仓库事实为准修正，未盲信旧文档。
- 坑二：Pi 平台不支持路径触发注入（工具事件无法回传上下文），所以只有 Claude Code / Codex / OpenCode 装了 hook；Pi 下按 README 的路径映射表人工查阅。

## 2026-10-02 AppImage 目录收录修复

- 检查 #5338 与 Actions 36363211761，PR 未合并、Test 仍失败。原始 v0.2.9 AppImage 校验和匹配 GitHub；直接读取 SquashFS 发现 `.DirIcon` 指向构建机绝对路径，图标文件本身正常。
- 对照 Tauri CLI 2.10.0 源码及上游 #15596，固定升级 CLI 为首个含修复的 2.12.0；lockfile 只更新 CLI 与对应平台包，其余依赖不变。
- 加入独立临时目录解包后的元数据检查，以及 6 项跨平台回归测试；在普通 CI 的 Linux 构建后执行。ESLint、TypeScript、格式检查通过，旧包元数据按预期失败，相对链接对照实验通过。
- 本机旧检出停留在 2024 年，保留不动；修复位于任务目录的最新源码独立克隆 `fix/appimage-diricon`。默认 pnpm 12 曾自动重新解析安装布局并遇到网络限制，停止后改用已缓存 pnpm 10.34.6，离线 frozen-lockfile 安装成功。
- 尚无 Linux 环境进行完整 AppImage 重建/启动/收录测试。下一步为获准后推送分支、向 main 开 PR 运行不发版的普通 CI；当前未提交、推送、发布或通知第三方。

## 2026-10-02 继续远端 CI 验证

- 用户在得知需要推送分支、开草稿 PR 才能触发普通 Linux CI 后批准「继续」。本轮授权覆盖提交、推送、草稿 PR 和范围内 CI 修复，不包含合并或发布。
- GitHub 连接确认为 kurisu994，具有项目 push 权限；将核实 PR head 与实际 CI 提交，并以真实 Linux 构建和最终包解包结果作为验收。

## 2026-10-02 AppImage 真实 Linux CI 验收通过

- GPG 签名提交 `7804e917099d9f2d1fb09407866efa89026c0630` 已推送，草稿 PR：https://github.com/kurisu994/redis-desktop-client/pull/1 。GitHub 确认签名有效，PR head 与 CI head SHA 一致。
- CI #107 / run 36960317566 completed/success，6 个 job 全绿：Lint、Test、Linux、macOS ARM/Intel、Windows。Rust 31/31，AppImage 元数据回归 6/6。
- Linux job 110693361147 使用 CLI 2.12.0 实际生成 AppImage；最终包解包检查输出 `AppImage metadata OK`，验证了 .DirIcon 修复，无需追加代码修复。
- PR 保持 draft/open，未合并、发布或部署；已发布 v0.2.9 未改变，GUI/目录完整收录测试仍需后续进行。
- 该验收结果已写入 PR 描述与任务报告；这次收尾的 active/journal 追加保留本地，未追加会再次触发完整 CI 的文档提交。

## 2026-10-02 补齐验收记录并处理 PR

- 用户要求「提交和推送代码，然后把 pr 处理了」，授权补齐本任务文档并合并 PR #1；不授权 release、发布标签或部署。
- 审查两份本地记录，均为 AGENTS.md 要求的任务验收历史，不含密钥或无关改动，纳入本次文档提交。
- 检查 PR 无评论或 review 阻塞、没有冲突。确认只有 CI 与按 `v*` 标签触发的 Release；main 合并仅触发普通 CI。
- 补充文档提交后按新 head 等待 CI，通过后将草稿转为就绪并合并；以合并后的 main CI 作为最终验证，不沿用旧 SHA 的检查结论。最新结果记录在 PR/Actions 和本机任务报告中。

## 2026-10-02 发布 v0.2.10

- 用户在得知 PR #1 合并、main CI 全绿但尚未发布后明确要求「发布新版本吧」，授权本次修复版的版本更新、提交推送及正常发布流程。
- 确认 Mac 已连接，工作区干净；main 为 `42cf36da14af96c832535d9a8ff3cd9b1b44a766`，CI #109 六项任务全绿。远端 tags/releases 最新均为 v0.2.9，选择下一补丁版本 v0.2.10。
- 对比 v0.2.9：仅有此前已合入的 DB 下拉修复、AppImage 修复及文档/工具调整；无新增未验证应用改动。发布说明保留两项用户可见修复。
- 通过 `just version` 同步配置，并同步 Cargo.lock 根包版本及记忆银行版本事实；保持依赖、Updater 公钥与签名流程不变。按 `just release v0.2.10` 的步骤分步执行，在确认发布提交成功后才推标签，触发现有四目标 Release 工作流，后续核对公开附件和 `.DirIcon`，不覆盖旧版本，不向目录维护方发消息。
- 最终发布 SHA、构建和公开产物验收结果记录在 v0.2.10 Release、对应 Actions 与本机发布报告中。

## 2026-10-04 — AppImage Linux 启动与默认英文

复核收录 Test 37176964134：图标元数据无致命错误，实际启动因 Ubuntu 24.04 产物依赖 GLIBC_2.38/2.39 而在 22.04 失败。以远端 main 62f31cd 为基线，固定 CI/Release Linux 为 22.04，增加真实窗口启动和三种 locale 截图。复现 en-GB + zh-CN 偏好误选中文，修正检测归一化与 HTML lang；默认 README 翻译为英文，保留 README.zh-CN.md。已通过本地 lint/格式化/i18n/6 项元数据测试，继续真实 Linux CI 与界面验证。

## 2026-10-04 — AppImage 构建缓存隔离

初次 Ubuntu 22.04 CI 命中原 build-Linux-x64 缓存，链接旧 aws-lc 产物时出现 __isoc23_sscanf 未定义；仅修改 runner 不足以可靠迁移。CI 与 Release 的 Rust 打包缓存补充 matrix.os + target 键，确保重新编译本机依赖。浏览器中英切换、HTML lang 与重载偏好保持通过，实际配置的 8 种语言输入符合预期。

## 2026-10-04 — Ubuntu 22.04 真实启动验收

PR #2 / CI 37181318391 在全新缓存下完成 Linux 构建，6 项图标回归及产物元数据通过；en_US、de_DE、zh_CN 三种 locale 均显示窗口并持续运行 20 秒。已人工查看实际 AppImage 截图：英语和德语系统均显示英文，中文系统显示中文，无白屏。macOS 双架构构建和 Rust 31 项测试通过；Windows 结果见 PR checks。保留 v0.2.10 已发布产物，后续需单独合并发布再请求收录测试。

CI 37181318391 最终 Windows 构建亦成功，全部 6 个 job 通过；本次收尾仅提交验收文档，不修改已验证代码。

## 2026-10-04 — 合并全部修复分支并准备 v0.2.11

用户明确授权处理 PR、全部分支合入 main 并发布新版本。核对远端三个分支和本机原仓库：旧图标分支已合入，PR #2 的精确 head d866f4d 六项 CI 全绿。将 PR 转为 ready 后，按 expected head 以 merge 方法合入为 161bd427，保留分支祖先关系。准备 v0.2.11，按发布脚本的等价步骤分步执行，先验证发布提交再推新标签，不覆盖旧版本附件。

## 2026-10-04 — v0.2.11 发布完成

main 发布提交 f6919c1 的六项 CI 全成功后推送 v0.2.11 标签，Release 37183580423 四平台全部成功。17 个公开附件摘要、7 份 updater 签名、11 个更新清单平台及 latest 端点验证通过。公开 AppImage 的 .DirIcon 相对链接正常，174 个 ELF 的最高 GLIBC 需求为 2.35；旧 v0.2.10 附件未改动。原始本机干净 main 已快进同步。结论归档至 archive/2026-10/v0.2.11-release.md；收录 PR #5338 的新包重测仍待后续执行。

## 2026-10-18 连接隔离与 TLS/机密

- 按 db 拆开 ConnectionManager，命令路径不再 SELECT。Cluster 直接拒绝，Sentinel 只连接发现到的 master。
- Redis TLS 改走 rustls。Pub/Sub 和 MONITOR 复用会话端点，不再绕过 SSH/TLS 明文直连。
- Sentinel 密码纳入 AES-GCM，并迁移历史明文。列表接口脱敏；导出 v2 保留 SSH/TLS 元数据。
- 新增 get_backend_capabilities 与 duplicate_connection，给前端对齐文案和复制连接。
- cargo test 50 项通过，clippy -D warnings 通过，tsc --noEmit 通过。

## 2026-10-19 — PR #3 review 连接隔离修复

- 核对当前仓库有效 Git 作者为 Kurisu（通过 `git var GIT_AUTHOR_IDENT` 及配置来源），仅在 `cursor/security-connection-isolation-dd25` 的 `8f9e02e` 基线上工作。
- 补禁 RESET 及认证/协议、CLIENT、事务、订阅等共享会话命令；SSH + TLS 改为仅放宽主机名验证，保留证书链验证；懒建连用 generation 拒绝断开或重连后的旧结果。
- 以真实 rustls 握手和 oneshot 控制竞态验证修复；新增三层密码 IPC 契约回归，未改 clearPassword 语义，也未合并前端 `8bdd464` 分支。证书私钥只在内存生成，rcgen 仅为测试依赖。
- 独立复核 PASS：`just test-rust` 62/62、严格 `just lint-rust`、`just lint-web`、`just build-web`、`just i18n-check`、`just fmt` 均通过；现有 russh future-incompat 提示未扩围处理。
- `just dev` 成功编译并启动原生窗口，确认新建连接与 SSL/TLS 页可打开；原生 UI 自动化点击开关会退出弹窗，未据此宣称完整交互验收。TLS 安全边界已有真实握手回归和源码独立复核。
- 已同步中英文 README、连接契约文档、CHANGELOG 和必要记忆层；交付限定提交并推送 PR #3 同名分支，不合并 main。


## 2026-10-19 审查前端摸底 + 独立项

- 开分支 `fix/review-frontend-export`（自 origin/main `277bf4f`）。
- 独立改：测试失败 toast、含密导出警告、RENAME 覆盖确认。
- 缺口等白厄：密码脱敏、export v2 元数据、能力标志适配。



## 2026-10-19 清除密码方案 1

- 开拓者确认方案 1：空框保留；另加「清除密码」勾选发 clearPassword:true。
- 改 connection-dialog（standalone/sentinel/cluster）+ 中英文 i18n。
- 待 lint 通过后提交并推 origin/fix/review-frontend-export。

- 已提交 2c71c94 并推 origin/fix/review-frontend-export（非强推）。


## 2026-12-25 — 连接心跳维护与无缝原地重连

- 修复 `russh` 隧道误将 `inactivity_timeout` 当作心跳导致空闲 1 小时自断的问题，改为 `keepalive_interval = 15s`、`keepalive_max = 3`、`inactivity_timeout = None`、`nodelay = true`，并补充 `SshTunnelHealth` 与后台重连 `allow_tofu = false` 安全边界。
- 为 `RedisEndpoint::open_manager` 配置 TCP Keepalive（20s/10s）、10s 连接超时与 30s 响应超时。
- 新增 `src-tauri/src/redis/heartbeat.rs`，为每个会话绑定受 `generation` 令牌保护的 25s 全已开 DB 心跳任务：支持断线退避自动重建、永久认证/安全错误熔断止损，以及通过 `Notify` 响应 `ping_redis` 唤醒即时探活。
- 新增 `reconnect_redis` / `ping_redis` 命令与 `redis://connection-status` 事件；前端扩展 `reconnecting` / `lost` 状态并通过 `isSessionOpen` 在断线重连期间保留工作区与 Tab，提供断线顶部横幅、右键重连、断线项双击与 ⌘K 命令面板重连入口，并在窗口恢复可见/聚焦时自动节流探活。

## 2026-12-25 — 提交心跳与重连功能并发布 v0.2.12

- 功能变更已独立提交为 `72d69ee`（通过 Husky `eslint`、提交规范校验及 GPG 签名），本地前后端检查与 67 项 Rust 单元测试全部通过。
- 同步 `package.json`、`src-tauri/Cargo.toml`、`src-tauri/tauri.conf.json`、`src-tauri/Cargo.lock` 与记忆银行版本至 `0.2.12`，将 `CHANGELOG.md` 的 `[Unreleased]` 归档至 `## [0.2.12] — 2026-12-25`。
- 准备提交 `v0.2.12` 发布 Commit，推送 `main` 并创建推送 `v0.2.12` annotated tag 触发跨平台 Release 流水线。

## 2026-12-25 — 切换许可证至 MIT + NO CLAUDE License (MITNC-1.0)

- 按 `the-shop/mitnc` 官方规范将 `LICENSE` 替换为 `MIT + NO CLAUDE License (MITNC-1.0)`（`SPDX-License-Identifier: LicenseRef-MITNC-1.0`，`Copyright (c) 2025-2026 Kurisu`）。
- 同步更新 `package.json`（`"license": "SEE LICENSE IN LICENSE"`）、`src-tauri/Cargo.toml`（`license-file = "../LICENSE"`）、`src-tauri/tauri.conf.json`（`bundle.license = "LicenseRef-MITNC-1.0"`）、`README.md`、`README.zh-CN.md`、`CHANGELOG.md` `[Unreleased]` 与 `memory-bank/00-project.md`。

- 许可证切换变更经前后端 lint/typecheck/clippy 验证通过后，已提交并推送至 `origin/main`。


## 2026-12-26 — 排查 macOS 打包排队超时、拆分构建机池并发布 v0.2.13

- 核查 GitHub Actions Run `#51757335779`（`v0.2.12` Release）与 `#51758825727`（`main` CI）注解，确认 macOS 失败根因为 `macos-latest`（macOS 26 Arm64）托管机池容量紧张导致排队 15 分钟未分配 Runner，本地 macOS `cargo clippy` 编译正常。
- 已通过 `gh run rerun 51757335779 --failed` 先重跑 `v0.2.12` 失败的 macOS 任务尝试补齐产物。
- 修改 `.github/workflows/ci.yml` 与 `.github/workflows/release.yml`（提交 `4cdf6d0`）：将 `aarch64-apple-darwin` 固定为 `macos-15`、`x86_64-apple-darwin` 改用独立 Intel 池 `macos-15-intel`，并在 Job 名称附带 `${{ matrix.target }}`，同步更新 `memory-bank/32-ci-release.md`。
- 同步版本号至 `0.2.13`（`package.json`、`src-tauri/Cargo.toml`、`src-tauri/Cargo.lock`、`src-tauri/tauri.conf.json`、`CHANGELOG.md` 与记忆银行），准备提交并推送 `main` 与 `v0.2.13` annotated tag 触发完整三端发布。

## 2026-12-26 — v0.2.13 发布验收完成

- `main` CI `#51883721977`（6 项）与 Release `#51883890204`（`macos-15`、`macos-15-intel`、`ubuntu-22.04`、`windows-latest` 4 项）全部成功；`v0.2.12` 第 3 次重跑 `#51757335779` 的旧 `macos-latest` 仍排队超时失败，验证机池拆分生效。
- 自动化复核 `v0.2.13` Release：17 个附件均完整上传且含 SHA256 digest，7 份 `.sig` 签名与 `latest.json` 及 `tauri.conf.json` 公钥 ID（`7C7198452C899DB6`）完全一致，`latest.json` 含完整 11 个平台条目，`/releases/latest/download/latest.json` 端点字节一致（SHA256 `101cea2b6fc7745b8d6ab828a6f4f08e7b53162c31779d15b3ce1504be80d78a`）。
- 发布验收已归档至 `memory-bank/archive/2026-12/v0.2.13-release.md` 并更新 `memory-bank/active/main.md`。

## 2026-12-26 — Apple HIG 界面与窗口交互升级

- 通过两波次并行蜂群完成全应用 Apple HIG（macOS Sonoma/Sequoia 原生开发者工具）UI 与交互升级，严格按文件白名单收敛，不新增任何 npm/Cargo 依赖、不改 Rust 业务逻辑与 Store 契约，以 4 个独立原子提交逐步审查验证并推送至 `origin/main`：
  - `76396bb`：切换到 SF Pro / PingFang SC / SF Mono 系统字体栈与 Apple System Blue 语义色令牌，收敛 14 个基础 UI 原子并升级 `ConfirmDangerDialog`（macOS Alert）、`CommandPalette`（Spotlight）、`SshTofuDialog`、`UpdateDialog`。
  - `36882e2`：配置 Tauri `titleBarStyle: "Overlay"`、`hiddenTitle: true` 与 `core:window:allow-start-dragging` / `core:window:allow-toggle-maximize` 最小权限；新建毛玻璃 `ContextMenu`；主页重构为全高 Source List 侧边栏与融合式 Unified Toolbar；`ConnectionItem` 移除原生 `confirm()` 与手写右键菜单。
  - `07154ed`：升级数据浏览器（语义表面色、hairline 拖拽条、Status Bar、Search Field、Segmented Control、NSTableView），`KeyList`/`KeyTree` 去除荧光阴影与原生 checkbox 且严守零 `backdrop-blur` 性能红线，`KeyDetail` 移除原生 `prompt()`、手写更多菜单及硬编码中文，`StringViewer`/`ValueFormatEditor` 升级 Segmented Pill 与标准 `DropdownMenu`。
  - `01b8319`：升级设置页（Inset Grouped）、监控页（Activity Monitor 仪表卡与柔和图表）、CLI 终端（紧凑子标签条与毛玻璃补全浮层）、Pub/Sub（分组工具条与零模糊虚拟消息行）以及连接/导入导出 Sheet 弹窗。
- 全量验证通过：`just fmt`、`just lint`（ESLint + `tsc --noEmit` + `cargo clippy -D warnings`）、`just i18n-check`、`just test-rust`（67/67）与 `just build-web`。


## 2026-12-26 — 兼容禁用 CONFIG 命令的 Redis 实例获取数据库信息

- 修复连接禁用 `CONFIG` 命令的云托管/受限 Redis 实例时，`get_db_info` 因 `CONFIG GET databases` 返回 `ResponseError: unknown command 'CONFIG'` 硬失败并中断 `INFO keyspace` 解析，且在 Next.js 16 Turbopack 开发模式下经 `ConnectionItem` 的 `.catch(console.error)` 弹出 Console Error 的问题。
- 后端 `src-tauri/src/commands/keys.rs` 抽取 `is_command_restricted_error`、`parse_keyspace_db_sizes` 与 `query_db_info`：命令受限/无权限时优雅降级（默认 16 库且覆盖 `INFO keyspace` 观察到的高位库），IO 与认证类错误保持透传；补充 3 项本地 TCP 假 Redis 回归单测。
- 前端 `src/components/layout/connection-item.tsx` 将被动 `getDbInfo` 失败日志降为 `console.warn`。
- 验证通过：`just fmt`、`just test-rust`（70/70）与 `just lint` 全绿。


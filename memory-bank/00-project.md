---
name: 00-project
description: 项目定位、业务背景、用户流、范围与业务级硬约束
---

# 00-project — 项目定位与业务上下文

## 核心愿景

一款**跨平台 Redis 桌面管理工具**，对标 Redis Desktop Manager (RESP.app)，主打**现代化技术栈、美观一致的 UI 体验、流畅的大数据量操作**。覆盖 macOS / Windows / Linux 三大平台，单一代码库交付桌面应用。

## 产品标识

| 项目                   | 值                                                |
| ---------------------- | ------------------------------------------------- |
| 产品名（Product Name） | Redis Desktop Client                              |
| 应用标识（Bundle ID）  | `com.redis-desktop-client`                        |
| 当前版本               | **0.2.13**（发布状态以 GitHub Releases 为准）      |
| 仓库地址               | https://github.com/kurisu994/redis-desktop-client |
| License                | MIT + NO CLAUDE License (MITNC-1.0)               |
| 作者                   | lucifer994@gmail.com                              |

## 业务背景

Redis 是后端服务最广泛使用的内存数据库，但官方未提供 GUI 客户端。社区主流方案（RedisInsight、RDM、AnotherRedisDesktopManager）存在**界面陈旧 / 收费 / 性能差 / 跨平台不一致**等痛点。本项目以 Tauri 2 + Next.js 16 + shadcn/ui 现代化技术栈，打造**轻量、高性能、源码可用（MITNC-1.0）**的 GUI 工具，重点解决：

1. **大数据量浏览卡顿**：百万级 Key、大 String、长 Hash/List 的查看性能。
2. **多格式值查看**：JSON / XML / Hex 等格式切换无缝。
3. **运维侧能力**：INFO 监控、慢查询、Pub/Sub、MONITOR 等场景集成。
4. **跨平台一致性**：三平台同一份代码同一份体验。

## 目标用户

- **后端 / 全栈开发者**：日常需要查看、调试 Redis 数据的开发者；偏好键值型工具但要求 UI 现代化。
- **运维 / SRE**：关注 INFO 指标、慢查询日志、实时监控、Pub/Sub 调试。
- **DBA / 数据迁移工程师**：需要 Key 批量导入/导出、跨环境数据搬运。

## 范围（What's In）

- **连接管理**：基础连接、rustls TLS、Sentinel（连接时解析 master，无实时故障转移）、Cluster（明确不可用，拒绝静默单节点）、SSH（`russh` N 跳隧道，known_hosts + TOFU，仅 Standalone）、加密存储、导入导出 v2。
- **数据浏览**：树形 / 平铺 Key 浏览器；7 种数据类型（String / Hash / List / Set / ZSet / Stream / RedisJSON）全量增删改查；TTL、内存、编码方式展示。
- **多格式值编辑器**：原生 textarea + JSON 高亮叠层 + Hex dump，支持 Text/JSON/XML/YAML/HTML/CSS/JS/TS/SQL/Markdown/Hex 切换。
- **CLI 控制台**：内置自定义终端，100+ 命令补全、多 Tab、命令历史。
- **监控**：服务器 INFO 分区展示、关键指标卡片、recharts 实时折线图、MONITOR 日志、慢查询日志。
- **发布订阅**：频道/模式订阅、消息列表（虚拟滚动）、发布消息、过滤。
- **数据导入导出**：JSON 格式 + 冲突策略（skip/overwrite/rename）+ 进度展示。
- **应用更新**：Tauri Updater + Ed25519 签名 + HTTP/HTTPS 代理配置 + 24h 自动检查。
- **用户体验**：中英双语、深浅主题、10 个全局快捷键、⌘K 命令面板、统一危险操作确认、错误边界。

## 范围（What's Out）

- ❌ macOS / Windows 代码签名（待证书）。
- ❌ Cluster / Sentinel over SSH（多节点隧道协调复杂，后续独立立项）。
- ❌ 连接分组（文件夹拖拽组织）。
- ❌ 前端单元测试框架（仅 Rust 端 `cargo test`）。

## 核心用户流

### 流程 1：首次连接 Redis

```
启动应用
    │
    ▼
[空状态欢迎页] ─── 提示创建连接
    │ 点击「新建连接」 / ⌘N
    ▼
[连接对话框 Tabs]
    ├── General: host/port/password/db/alias
    ├── SSH Tunnel: N 跳、密码/密钥认证、known_hosts + TOFU（仅 Standalone）
    └── Advanced: TLS / Sentinel / Cluster（当前不支持叠加 SSH）
    │
    ▼ 点击「测试」── PING 验证 + 延迟反馈
    │
    ▼ 点击「保存」── Redis/SSH 密码 AES-256-GCM 加密 → connections.json
    │
    ▼ 连接列表展示，状态指示器（绿/灰/黄）
    │ 双击连接 / 右键「连接」
    ▼
建立 MultiplexedConnection（连接池） → 跳转 Browser 视图
```

### 流程 2：浏览与编辑数据

```
Browser 视图
    │
    ├── 顶部：db 选择器（默认 db0~db15 + Key 数量）+ 模式过滤 + 视图切换（树/平铺）+ 新建 Key
    ▼
SCAN 分页加载 Key 列表 ── 虚拟滚动渲染
    │ 点击 Key
    ▼
右侧详情面板
    ├── KeyInfo 头部：类型 / TTL（倒计时） / 内存占用 / 编码方式
    ├── ValueViewer 路由（按类型分发）
    │   ├── string-viewer → 多格式编辑器
    │   ├── hash-viewer → 表格 + 增删改 field
    │   ├── list-viewer → 索引列表 + 头/尾插入
    │   ├── set-viewer → 成员列表
    │   ├── zset-viewer → 带分数表格
    │   ├── stream-viewer → 消息列表
    │   └── json-viewer → 树形 / 原始 JSON
    └── 操作按钮：保存 / 重命名 / 复制 / 删除 / TTL / Diff
```

### 流程 3：监控服务器

```
侧边栏点击 Monitor ── 新增 monitor Tab
    │
    ▼
Monitor 页面 Tabs
    ├── 服务器信息：INFO 分区（Server/Clients/Memory/Stats/Replication/Keyspace）+ 关键指标卡片
    ├── 实时图表：recharts 折线图（ops/sec、内存、连接数、命中率），1s/2s/5s/10s 可调
    ├── 慢查询：SLOWLOG GET 列表 + 阈值设置 + 清空
    └── MONITOR 日志：实时 MONITOR 命令输出
```

### 流程 4：应用更新

```
启动后延迟 5 秒检查（24h 内不重复）
    │
    ▼
发现新版本 ── 弹出 UpdateDialog
    ├── 版本号 + Release Notes（Markdown，含错误边界降级为纯文本）
    ├── 「立即下载」── Progress 进度 + 已下载/总大小
    ├── 下载失败 ── 错误信息 + 重试（进度从 0% 重新计算）
    └── 下载完成 ── 「立即重启」── relaunchApp
```

## 交互逻辑

- **Tab 模式**：Browser Tab 始终存在不可关闭；CLI/Monitor/PubSub/Settings Tab 可创建/关闭；断开连接时自动关闭所有可关闭 Tab 并回到 Browser。
- **断开连接的状态清理**：断开时清空 browser store（key 列表、keyInfo）、重置 CLI/Monitor/PubSub Store，避免脏数据残留。
- **DB 切换**：点击侧边栏 db 子项触发 `resetBrowser()`；**点击当前已激活的同一 db 不做任何操作**（v0.2.3 修复，避免数据消失）。
- **Key 列表局部更新**：新增 / 复制 / 重命名 / 删除 Key 后**只更新本地状态**，不触发整库重新扫描，避免列表区域闪烁（v0.2.4 引入）。
- **过滤交互（v0.2.7 改版）**：Key 过滤默认改为**前端过滤**——回车后只在已加载列表内匹配，不再请求后端 SCAN；扫描期间禁用过滤输入。
- **危险操作**：所有删除 / 批量删除 / FLUSH 类操作走 `ConfirmDangerDialog`；FLUSHDB / FLUSHALL 要求输入确认文本。
- **输入框**：全局关闭 autoCapitalize / autoCorrect / spellCheck，避免 Key 名/值被系统输入辅助改写。
- **TTL 倒计时**：归零时**自动标记 Key 已过期**，UI 切换到过期提示状态（v0.2.3 修复，不再停在 "0s"）。
- **快捷键（10 个）**：⌘N 新建连接 / ⌘T 新 CLI Tab / ⌘F 聚焦搜索 / ⌘R 刷新视图 / ⌘K 命令面板 / ⌘D 删除选中 Key / ⌘S 保存编辑 / ⌘, 设置 / F5 刷新 Key 列表 / Delete 或 Backspace 删除选中。
- **主题与语言**：跟随系统 + 手动切换；偏好 localStorage 持久化；JSON 高亮和编辑器样式跟随主题切换。

## 特殊约束

| 约束维度        | 要求                                                                                                                                         |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| 安全 — 密码     | 连接密码、SSH 密码 / passphrase、Sentinel 密码本地 **AES-256-GCM** 存储。Master Key 只存在独立 `master-key` 文件。列表和测试回填都不把明文交回前端。SSH 私钥只存路径。 |
| 安全 — SSH      | SSH known_hosts 指纹独立加密存储；首次连接通过 TOFU 弹窗确认，指纹失配硬拒绝。当前 SSH 仅支持 Standalone 连接。                              |
| 安全 — 操作     | 删除 Key、批量删除、FLUSHDB / FLUSHALL 等危险操作必须经过统一 `ConfirmDangerDialog` 二次确认；FLUSH 类需输入确认文本。                       |
| 安全 — 更新     | 应用更新包必须经 Ed25519 签名校验（公钥已硬编码到 `tauri.conf.json`），更新源固定为 GitHub Releases `latest.json`。                          |
| 性能 — 浏览     | Key 列表必须使用 SCAN 分页 + react-virtuoso 虚拟滚动；Hash/List/Set/ZSet/Stream 表格服务端分页（每页 200 条）。                              |
| 性能 — 大值     | String > 1MB 必须先预览前 1KB 再按需完整加载；Hex dump 最大 256KB 后截断提示；Monaco Editor 大值禁用高开销特性。                             |
| 跨平台 — 快捷键 | 必须使用 ⌘/Ctrl 兼容写法（`Cmd/Ctrl + X`），Tauri API 统一抽象平台差异。                                                                     |
| 国际化          | 所有 UI 文案必须走 i18n key，禁止硬编码中文/英文；新增 key 需同步 `en-US.json` 和 `zh-CN.json`，`just i18n-check` 校验。                     |
| CSP             | 严格 CSP：`script-src 'self'`、`connect-src 'self'`，禁止远程脚本和远程图片（仅允许 data: / blob:）。                                        |
| 错误信息        | Rust 后端错误信息返回 **i18n key**（而非语言文本），由前端翻译展示。                                                                         |

## 数据安全约束

- 不记录密码、Master Key、私钥内容到日志。
- 不允许在 Sentinel / Cluster 连接上启用 SSH。Cluster 当前直接拒绝连接。Sentinel 只连接发现到的 master，不跟随实时故障转移。
- `.env`、签名密钥、`master-key` 文件不进入版本控制（`.gitignore` 已配置）。
- 修改更新、文件系统、进程调用、Redis 连接逻辑时，PR 描述必须说明安全影响（AGENTS.md 要求）。
- Tauri capabilities 最小权限：仅 `default.json` 中已批准的权限可用，新增需保持最小范围。

## 交付物

- 桌面安装包：macOS `.dmg`（Apple Silicon）、Windows `.exe` / `.msi`、Linux `.AppImage` / `.deb` / `.rpm`。
- GitHub Releases 自动发布 + `latest.json` 更新清单（Tauri Updater 消费）。
- 文档：`README.md`、`AGENTS.md`、`docs/REQUIREMENTS.md`、`docs/DEVELOPMENT_PLAN.md`、`CHANGELOG.md`、`memory-bank/`。

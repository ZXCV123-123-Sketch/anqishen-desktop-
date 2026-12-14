# 桌面应用程序改造方案（更新于 2026-12-09）

## 总体方案

保留现有技术栈：

- React 前端：继续使用现有 `src/`
- Node + Express 后端：继续使用现有 `server/`
- Go Agent：继续使用现有 `agent-go/`
- SQLite：继续使用 `node:sqlite`

外层使用 Electron 封装为桌面应用，避免重写业务代码。

## 阶段划分

### P1 管理端 Electron MVP（已完成）

- 新建 `apps/admin-desktop`
- Electron 主进程直接运行现有 Node 后端
- 前端从内置服务 `http://127.0.0.1:8787/` 加载
- 数据统一保存到 `%APPDATA%\anqishen-admin-desktop\data`
- 内置 ffmpeg 和 Agent 安装包
- 单实例、托盘、隐藏到托盘、退出清理
- 生成 Windows NSIS 安装包

产物：

```text
apps/admin-desktop/release/AnQiShenAdmin-Setup-0.2.0.exe
```

### P2 自动更新（已完成）

- 使用 electron-updater
- 更新源复用中心管理端：`http://192.168.2.163:8787/desktop-updates`
- 应用启动时自动检查版本，发现新版本弹窗提示
- 用户确认后自动下载，下载完成提示重启安装
- 托盘菜单支持手动“检查更新”
- 发布新版本时只需更新版本号并重新构建，`latest.yml` 自动生成

### P3 员工端桌面应用（已完成 MVP）

- 新建 `apps/employee-desktop`，独立 Electron 应用
- 连接中心管理端，员工账号登录后自动检测本机 Agent
- 复用现有 Go Agent 采集能力
- 员工端界面复用现有员工自助中心
- 系统托盘、单实例、开机自启
- 内置 Agent 安装包，支持一键安装并启动 Agent
- 接入自动更新，更新源 `/employee-desktop-updates`

### P4 可选迁移 Tauri（待评估）

如果后续要显著减小安装包体积，可以考虑迁移到 Tauri：

- 优势：体积更小、内存占用更低
- 代价：需要把 Node 后端改为 Rust 或 sidecar，工作量大
- 建议：先把 Electron 版本稳定交付，再评估是否迁移

## 当前限制

- 安装包约 180MB，主要来自 ffmpeg 和 Electron
- 没有代码签名证书，Windows 会提示"未知发布者"
- AI 分析的 API Key 目前跟随本机 `.env.local` 一起打包，后续应改为应用内配置
## macOS 桌面应用支持（已准备）

已完成：

- electron-builder 增加 `mac` 配置
  - dmg + zip
  - x64 / arm64
  - hardenedRuntime、entitlements、camera/microphone 权限描述
- 新增 `build/entitlements.mac.plist`
- 生成 1024x1024 应用图标
- `prepare-assets.mjs` 改为按平台处理
  - Windows：ffmpeg.exe + Windows Agent
  - macOS：系统 ffmpeg + 对应架构的 darwin Agent 与安装脚本
- 主进程增加 macOS 分支
  - ffmpeg 路径
  - Agent 安装（install-macos-agent.sh）
  - Agent 服务启动
- 新增 `npm run desktop:build:mac`
- 新增 `docs/macos-build-guide.md`

限制：

- macOS 安装包必须在 macOS 电脑上构建
- Windows 电脑无法生成 dmg
- 正式分发需要 Apple Developer ID 证书和公证
- Agent 需要辅助功能与屏幕录制权限

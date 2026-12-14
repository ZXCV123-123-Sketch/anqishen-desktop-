# 安企神管理端桌面应用（Electron）

这是把现有「React 前端 + Node 后端 + Go Agent」封装成 Windows 桌面应用的第一阶段（P1）。

## 结构

- `electron/main.cjs`：Electron 主进程，负责启动内置后端、创建窗口、托盘、单实例、退出清理
- `electron/preload.cjs`：最小化的安全预加载脚本
- `prepare-assets.mjs`：打包前把后端、前端、Agent 安装包、ffmpeg 复制到 `staging/`
- `staging/`：打包用的运行时资源（不提交 Git）
- `release/`：electron-builder 输出目录

## 运行方式

在项目根目录执行：

```powershell
npm run desktop:dev
```

等价于进入 `apps/admin-desktop` 后执行：

```powershell
npm run assets
npm start
```

说明：

- 开发模式下如果本机 8787 已有管理端服务，窗口会直接连接已有服务
- 可以用 `AQS_DESKTOP_PORT` 指定独立端口，例如 `AQS_DESKTOP_PORT=19090`
- 打包后的应用会自己启动内置后端，不依赖本机 Node

## 打包方式

```powershell
npm run desktop:build
```

输出：

```text
apps/admin-desktop/release/AnQiShenAdmin-Setup-0.2.0.exe
```

## 数据目录

桌面应用的数据保存在：

```text
%APPDATA%\anqishen-admin-desktop\data
```

包含：

- `anqishen.db`：SQLite 数据库
- `screen-recordings/`：录屏视频
- `file-distributions/`：远程文件分发
- `chat-attachments/`：沟通附件
- `todo-task-attachments/`：待办附件
- `face-library/`：人脸库

## 已内置

- Node 后端：由 Electron 内置 Node v24.23 直接运行，支持 `node:sqlite`
- 前端构建产物：`staging/dist`
- ffmpeg：`staging/ffmpeg/ffmpeg.exe`，用于录屏视频编码
- Agent 安装包：Windows / macOS Intel / macOS Apple Silicon 最新包，供「局域网安装」使用

## 注意

- 安装包体积约 180MB，主要来自 ffmpeg 和 Electron
- 没有配置代码签名证书，Windows 可能提示"未知发布者"
- 当前只做了管理端 P1；员工端桌面应用和自动更新属于后续阶段
## 自动更新（P2）

桌面应用已接入 electron-updater。

更新流程：

1. 已安装的应用启动后自动检查更新
2. 发现新版本会弹窗提示“发现新版本，是否现在下载更新”
3. 用户确认后自动下载
4. 下载完成提示“是否立即重启安装”
5. 重启后自动完成升级

更新源：

- 中心管理端地址：`http://192.168.2.163:8787`
- 更新目录：`http://192.168.2.163:8787/desktop-updates`
- 对应服务器目录：`apps/admin-desktop/release`

发布新版本的步骤：

1. 修改 `apps/admin-desktop/package.json` 的 `version`
2. 执行 `npm run desktop:build`
3. 生成的新安装包和 `latest.yml` 会自动放在 `apps/admin-desktop/release`
4. 中心管理端保持运行，已安装的应用就会收到更新提示
5. 如需手动分发，把新安装包放到桌面即可

手动检查更新：

- 右键系统托盘图标 → “检查更新”

注意：

- 自动更新只在打包后的正式版本生效，开发模式不检查
- 更新源依赖中心管理端可访问
- 没有代码签名证书，首次安装仍会提示“未知发布者”

## macOS 未签名测试版

当前没有 Apple Developer 账号时，使用：

```bash
cd apps/admin-desktop
npm run build:mac:unsigned
```

脚本会自动识别当前 Mac 架构，并关闭 Electron 的 macOS 自动更新。

macOS 未签名测试版：

- 首次打开需要右键应用并选择“打开”
- 托盘“检查更新”只提示手动下载
- 更新后可能需要重新授权辅助功能和屏幕录制
- 正式签名和公证需要后续申请 Apple Developer


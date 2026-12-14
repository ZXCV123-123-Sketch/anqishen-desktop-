# macOS 桌面应用打包指南

## 重要前提

macOS 应用**必须在 macOS 电脑上打包**，Windows 电脑无法生成可用的 `.dmg`。

需要准备：

- 一台 macOS 电脑
- Node 22 或更高版本
- Xcode Command Line Tools
- 可选：`brew install ffmpeg`（不装则使用系统 ffmpeg）

## 第一次准备

```bash
cd /path/to/kjzs-admin-console/apps/admin-desktop
npm install
```

## 生成打包资源

```bash
npm run assets
```

这一步会：

- 复制后端、前端、内置 Agent
- 按当前 Mac 架构选择 Agent：

  - Apple Silicon（M 系列）→ `anqishen-agent-darwin-arm64`
  - Intel → `anqishen-agent-darwin-amd64`

- 按平台查找 ffmpeg：

  - `/opt/homebrew/bin/ffmpeg`
  - `/usr/local/bin/ffmpeg`
  - 系统 PATH 中的 `ffmpeg`

## 打包

```bash
npm run build:mac
```

或在项目根目录：

```bash
npm run desktop:build:mac
```

输出目录：

```text
apps/admin-desktop/release/
```

会生成：

- `AnQiShenAdmin-<版本>.dmg`（x64 / arm64）
- `AnQiShenAdmin-<版本>-mac.zip`
- `latest-mac.yml`（自动更新元数据）

## 签名与公证（正式分发必须）

需要 Apple Developer 账号和 **Developer ID Application** 证书，导出为 `.p12`。

```bash
export CSC_LINK=/path/to/developer-id.p12
export CSC_KEY_PASSWORD=证书密码
npm run build:mac
```

公证（notarization）需要：

```bash
export APPLE_ID=你的AppleID
export APPLE_APP_SPECIFIC_PASSWORD=App专用密码
export APPLE_TEAM_ID=团队ID
```

electron-builder 会自动读取这些环境变量完成签名和公证。

## 不签名会怎样

- 用户首次打开会提示“无法验证开发者”
- 需要右键 → 打开，或在“系统设置 → 隐私与安全性”里允许

## Agent 权限

macOS Agent 需要以下权限：

- 辅助功能（Accessibility）
- 屏幕录制（Screen Recording）

路径：

```text
系统设置 → 隐私与安全性 → 辅助功能 / 屏幕录制
```

安装脚本会提示用户授权。

## 自动更新

- 管理端更新源：`/desktop-updates`
- macOS 使用 `latest-mac.yml`
- 服务器继续使用同一个管理端实例，不需要额外部署

## 常见问题

1. `ffmpeg not found`
   执行 `brew install ffmpeg`，或设置 `FFMPEG_PATH` 指向 ffmpeg。

2. 打包报签名错误
   检查 `CSC_LINK` / `CSC_KEY_PASSWORD`，或先做不带签名的测试包。

3. 应用打不开
   右键 → 打开，或到“隐私与安全性”允许。

4. 员工端检测不到本机 Agent
   确认 Agent 已安装，并已授予辅助功能权限。
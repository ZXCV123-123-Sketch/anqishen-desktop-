# 安企神员工端桌面应用（Electron）

员工端桌面应用（P3），用于员工电脑。

## 功能

- 连接中心管理端，员工用员工账号登录
- 登录后自动识别本机 Agent
- 自动上报当前电脑信息
- 收到文件、通知、沟通、待办、审批、薪资卡片
- 系统托盘、单实例、关闭窗口隐藏到托盘
- 开机自启
- 内置 Go Agent 安装包，可一键安装并启动 Agent
- 自动更新

## 运行方式

项目根目录：

```powershell
npm run employee:dev
```

或进入 `apps/employee-desktop`：

```powershell
npm run assets
npm start
```

## 打包方式

```powershell
npm run employee:build
```

输出：

```text
apps/employee-desktop/release/AnQiShenEmployee-Setup-0.1.0.exe
```

## 员工电脑首次配置

1. 安装员工端应用
2. 右键系统托盘图标 → “连接与 Agent 安装”
3. 确认管理端地址（默认 `http://192.168.2.163:8787`）
4. 填写管理员在“局域网安装”生成的一次性接入令牌
5. 点击“安装并启动 Agent”，按 UAC 提示确认
6. 回到员工端，用员工账号登录
7. 员工端页面会显示“已自动识别当前电脑”

## 数据目录

```text
%APPDATA%\anqishen-employee-desktop
```

包含本机连接配置和 Agent 安装脚本。

## 自动更新

- 更新源：`http://192.168.2.163:8787/employee-desktop-updates`
- 发布新版本：修改版本号 → `npm run employee:build`
- 已安装的员工端会提示更新

## 注意

- 中心管理端必须开机并保持运行
- Agent 安装需要管理员权限（会弹 UAC）
- 没有代码签名证书，首次安装会提示“未知发布者”
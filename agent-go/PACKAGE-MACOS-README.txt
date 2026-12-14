AnQiShen macOS Agent

平台：
- macOS Intel（darwin-amd64）
- Apple Silicon（M 系列，darwin-arm64）

最简单安装方式（推荐）：
1. 解压对应架构的安装包。
2. 双击「安装 AnQiShen Agent.command」。
3. 如果管理员已经预置管理端地址，只需要输入管理员给你的安装码；如果全部预置，则只需连续点击确认。
4. 安装完成后，按提示打开系统设置授予权限。

如果双击没有运行：
1. 打开终端。
2. 进入解压目录。
3. 执行：
   chmod +x "安装 AnQiShen Agent.command" anqishen-agent install-macos-agent.sh
   "./安装 AnQiShen Agent.command"

数据目录：
~/Library/Application Support/AnQiShenAgent

必须授予的权限：
- 系统设置 -> 隐私与安全性 -> 辅助功能：打开 AnQiShen Agent
- 系统设置 -> 隐私与安全性 -> 屏幕录制：打开 AnQiShen Agent

macOS 当前支持：
- Agent 注册、心跳、基础硬件信息
- 前台应用/窗口活动
- 窗口列表
- 远程文件 list/download/upload
- 通知
- 锁屏、重启、关机指令
- 应用/网站/文件审计基础能力

macOS 当前不支持：
- USB 存储管控
- Windows 打印队列策略
- Windows 注册表/服务/启动项专属能力
- 完整远程鼠标键盘控制

# Go Agent MVP 进展

日期：2026-12-02

## 已完成

- 安装 Go 1.27.4 工具链。
- 新建 `agent-go` 独立 Go 模块。
- Go Agent 兼容现有身份文件格式。
- 支持 Agent 注册。
- 支持 30 秒心跳。
- 支持 Windows 硬件信息采集：
  - 操作系统
  - 电脑制造商和型号
  - CPU 和核心数
  - 内存
  - 物理磁盘
  - 主板
  - 显卡
  - 音频和光驱
- 支持 10 秒前台活动采样和空闲判定。
- 支持 2 秒远程指令轮询，比 Node Agent 更适合快速响应。
- 支持关机、重启和锁定计算机。
- 支持 Windows 服务安装、启动、停止和卸载命令。
- 增加 `test:agent:go` 隔离端到端测试。
- 增加傻瓜式一键安装脚本：自动申请管理员权限、安装服务并启动。

## 验证结果

- `go test ./...` 通过。
- `go vet ./...` 通过。
- `go build` 成功生成 `agent-go/anqishen-agent.exe`。
- `npm run test:agent:go` 通过。
- 实测 Go Agent 注册、心跳、硬件、活动上报和模拟锁定指令均成功。

## 尚未完成

- 将一键安装脚本和 Go Agent 打包为可分发压缩包。
- Windows 服务安装包。
- 自动升级。
- Token 轮换和远程吊销。
- 真实重启后的自动启动验证（服务已配置为自动启动）。
- 卸载脚本的完整端到端验证。
- WebSocket 实时指令推送。

## 关于核验报告

核验报告结论总体准确，本轮采纳了以下建议：

- 不再长期停留在 Node Agent。
- 远程指令轮询延迟从 10 秒降低到 2 秒。
- 将远程指令和硬件采集拆成可独立测试的 Go 模块。

暂缓多租户改造：当前产品为单公司部署，前端和登录尚无租户选择上下文。正式生产化前再引入租户模型和全量数据过滤，避免现阶段引入不必要的迁移风险。

## 可分发安装包

- 构建命令：`npm run package:agent-go`
- 安装包：`agent-go/dist/anqishen-agent-windows-amd64-0.1.0.zip`
- 安装包包含：
  - `anqishen-agent.exe`
  - `install-service.cmd`
  - `uninstall-service.cmd`
  - `README.txt`
- 管理端“Agent 接入”增加“下载完整安装包”和“复制接入令牌”。
- 服务端增加 `GET /api/agent-package`，返回最新 Agent ZIP 安装包。
- 修复 Windows 服务 `run-service` 入口，服务不再卡在 `StartPending`。
- 安装时复制程序到 `C:\Program Files\AnQiShenAgent`，不再从 Downloads 临时目录运行。
- 配置 Windows 自动启动和崩溃恢复策略。
- Agent 日志写入 `C:\ProgramData\AnQiShenAgent\agent.log`。
- 安装脚本增加旧服务清理和 START_PENDING 异常提示。
- ZIP 文件约 3 MB，SHA-256：
  `EFEB37E77BF0ED019DFCD161F9E2E06A35016E2A48968397A80D847602217FE7`

## Windows 服务实测验收

- 已从旧的 Downloads 临时目录迁移到 `C:\Program Files\AnQiShenAgent`。
- 服务名称：`AnQiShenAgent`，启动类型：自动。
- 修复服务模式日志：非交互式服务只写文件，避免 stderr 无句柄导致日志丢失。
- `C:\ProgramData\AnQiShenAgent\agent.log` 已验证持续写入。
- 断线后每 15 秒自动重连。
- 已通过强制结束 SYSTEM 服务进程验证崩溃恢复，服务在约 5 秒后自动拉起。
- `http://127.0.0.1:17688/identity` 已返回 Go Agent 身份。
- 管理端设备状态为在线，Agent 版本为 `0.1.1-go`。
- 真实远程指令通道验证通过，`unlock` 指令成功回传“不支持远程解锁”的预期失败信息。
- 已有身份数据升级安装时无需重新输入一次性接入令牌。

本轮最终安装包 SHA-256：

`EFEB37E77BF0ED019DFCD161F9E2E06A35016E2A48968397A80D847602217FE7`
## 远程锁屏修复

- 根因：Agent 以 `LocalSystem` 在 Session 0 运行，直接执行 `rundll32 user32.dll,LockWorkStation` 会返回成功，但作用不到当前登录用户桌面。
- 修复：Agent 枚举活动 Windows 会话，取得该登录用户令牌，在 `winsta0\default` 中启动用户会话内的锁屏助手。
- 锁屏助手直接调用 `user32!LockWorkStation`，并校验子进程实际运行在目标会话。
- 实测锁屏指令运行于 Session 19，目标会话出现 `LogonUI.exe`，证明已进入 Windows 锁屏。
- 最新安装包 SHA-256：`EFEB37E77BF0ED019DFCD161F9E2E06A35016E2A48968397A80D847602217FE7`。
## 时间画像准确性修复

- 根因：主 Agent 以 `LocalSystem` 在 Session 0 运行，`GetLastInputInfo` 读取不到当前用户桌面的键鼠活动，空闲时间长期显示约 84 万秒，前台程序记录为 `Unknown`。
- 修复：Windows 服务启动后，在活动用户会话中自动启动常驻活动采集助手。
- 助手运行在用户 Session 19，每 10 秒采集前台窗口、窗口标题和真实空闲时间，每 30 秒发送心跳。
- 主服务不再写入 Session 0 的错误活动记录，只负责硬件采集、指令和本地身份接口。
- 活动助手支持同会话单实例、父服务退出检测和自动重新拉起。
- 已一次性清理空闲秒数超过 24 小时的历史错误活动和心跳。
- 实测修复后活动记录恢复为真实程序（Edge、ChatGPT）、真实窗口标题和正确空闲秒数。
- 最新安装包 SHA-256：`EFEB37E77BF0ED019DFCD161F9E2E06A35016E2A48968397A80D847602217FE7`。
## 提醒消息与指令记录

- Agent 支持 `notify` 远程提醒指令，在活动用户会话弹出 Windows 提示框。
- Agent 管理页支持查看远程指令历史、参数、结果和错误原因。
- 实测提醒消息由 Session 19 会话执行并成功回传。
- 最新安装包 SHA-256：`EFEB37E77BF0ED019DFCD161F9E2E06A35016E2A48968397A80D847602217FE7`。
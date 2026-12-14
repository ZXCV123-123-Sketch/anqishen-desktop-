# Agent 远程指令中心最小闭环

更新时间：2026-12-01

## 本轮完成

- 新增 `agent_commands` 指令队列表和状态索引。
- 管理端可以针对在线 Agent 客户端下发远程指令。
- Agent 使用自身 Token 领取待执行指令，领取过程采用事务防止重复下发。
- Agent 执行完成后回传成功或失败结果。
- 指令默认有效期为 2 分钟，过期后标记为 `expired`。
- 关机、重启均延迟 5 秒执行，确保结果可以先回传。
- 锁定计算机使用 Windows `LockWorkStation`。
- 远程解锁受 Windows 安全机制限制，当前会明确返回不支持。
- 前端右键菜单已接入关机、重启、锁定、解锁确认弹窗。
- 指令弹窗轮询显示等待领取、正在执行、成功、失败和过期状态。
- 指令创建与执行结果写入操作日志。
- Agent 增加 `--command-simulation` 模拟模式，供自动测试安全使用。

## 接口

- `POST /api/devices/:id/commands`：管理员下发指令。
- `GET /api/devices/:id/commands`：查询指令状态。
- `POST /api/agent/commands/next`：Agent 领取下一条指令。
- `POST /api/agent/commands/:id/result`：Agent 回传执行结果。

## 验证结果

- `npm run test:agent-commands` 通过。
- `npm run test:agent` 通过。
- `npm run test:agent:e2e` 通过。
- `npm run test:menu-permissions` 通过。
- `npm run build` 通过。
- 页面实测右键锁定指令可以完成下发、领取、执行和状态回显。

## 后续

- 将 Node Agent 改写为 Go Windows 服务。
- 增加 Windows 服务注册、开机自启、崩溃重启和安装包。
- 接入日志提取、临时密码、上机码等后续远程操作。

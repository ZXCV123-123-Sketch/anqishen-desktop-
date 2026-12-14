# 阶段一：Agent 实时通信与自动升级

日期：2026-12-02

## 已完成

### WebSocket 实时指令

- 服务端新增 `/agent-ws` WebSocket 通道。
- Agent 使用设备 ID 和 Bearer Token 完成 WebSocket 认证。
- 管理端创建远程指令后立即推送指令事件。
- Agent 收到事件后立即领取并执行指令。
- 保留 10 秒轮询作为断线兜底。
- WebSocket 断线后自动重连，重连间隔逐步增加，最长 30 秒。
- Agent 管理页新增“实时通道”统计。
- Agent 行会显示 WebSocket 是否已连接。

### Agent 自动升级

- Agent 版本升级为 `0.1.3-go`，后续策略同步修复版使用 `0.1.5` 安装包。
- 可分发安装包版本升级为 `0.1.5`。
- Agent 管理页新增“升级”按钮。
- 服务端下发升级命令，包含版本、安装包地址和 SHA-256。
- Agent 下载升级包并校验 SHA-256。
- 校验通过后由独立 PowerShell 更新进程等待服务退出，替换程序并重新启动服务。
- 升级包损坏或校验失败时，不执行替换。

安装包：

```text
E:\kjzs\kjzs-admin-console\agent-go\dist\anqishen-agent-windows-amd64-0.1.5.zip
```

SHA-256：

```text
02A88014BDAE98C9154BDE71EC280D1FD53509F53B2381FAF51EEDA19512C0C1
```

### Agent Token 轮换

- 新增 Agent Token 轮换接口。
- 管理端新增“轮换”按钮。
- Agent 轮换成功后立即将新 Token 写入本地身份文件。
- 旧 Token 轮换后立即失效。
- Agent 每 7 天自动检查并轮换 Token。
- 数据库记录最近一次 Token 轮换时间。

## 自动化验收

```powershell
npm run test:agent-realtime-api
npm run test:agent-websocket-e2e
npm run test:agent-multidevice-e2e
npm run test:agent-management-ui
npm run test:agent:go
npm run build
```

验收结果：

- WebSocket 指令推送延迟约 11—151ms。
- Agent 可以完成 WebSocket 认证和断线重连。
- 远程指令通过实时通道成功执行。
- Token 轮换后旧 Token 返回 401，新 Token 可以正常心跳。
- Agent 本地身份文件中的 Token 已更新。
- 升级指令可以创建并推送。
- Agent 管理页显示最新安装包版本、实时通道状态、升级和轮换按钮。
- 3 个隔离 Agent 同时建立 WebSocket，3 条指令并发推送并全部执行成功。

## 首次启用说明

当前已安装的旧 Agent 不包含 WebSocket 客户端，因此需要先手动安装一次 `0.1.5` 安装包。已有 `identity.json` 时会自动复用身份，无需重新申请接入令牌。

首次安装完成后：

- WebSocket 自动连接。
- 以后可以从管理端点击“升级”进行后续版本自动升级。
- Token 可按需轮换或每 7 天自动轮换。

## 尚未完成

- 更大规模（50—100 台）的设备并发压力测试。
- macOS 和 Linux Agent。
- 升级失败后的自动版本回滚。

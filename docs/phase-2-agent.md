# 第二阶段：终端 Agent 接入

## 阶段目标

建立“管理端生成接入令牌 → 终端 Agent 注册 → 心跳保活 → 硬件/软件清单上报 → 管理端展示”的完整闭环。

## 已完成

### 1. Agent 接入令牌

- 管理员可在部门页面点击“Agent 接入”。
- 系统生成一次性接入令牌，默认 60 分钟过期。
- 接入令牌只以 SHA-256 哈希形式保存。
- 令牌使用后立即失效，不能重复注册。
- 管理端直接展示可复制的启动命令。

![Agent接入命令](screenshots/agent-enrollment.png)

### 2. 终端 Agent MVP

Agent 位于 `agent/agent.js`，当前使用 Node.js 实现。

采集内容：

- 设备唯一标识
- 主机名
- 操作系统和架构
- CPU 型号及核心列表
- 内存
- 磁盘容量
- 本地 IPv4 地址
- MAC 地址
- 开机时间
- Agent 版本
- Windows 已安装软件清单

注册成功后，设备凭证保存在：

```text
C:\Users\<用户名>\.anqishen-agent\identity.json
```

### 3. Agent 注册与认证

- Agent 首次运行使用一次性接入令牌注册。
- 注册成功后返回设备 ID 和长期 Agent Token。
- Agent Token 只以哈希形式保存到数据库。
- 心跳和清单接口通过 `Authorization: Bearer <agentToken>` 认证。
- 无效 Agent Token 返回 `401`。
- 同一个接入令牌不能重复使用。

### 4. 心跳与在线状态

- Agent 默认每 30 秒发送一次心跳。
- 心跳更新本地 IP、MAC、操作系统、Agent 版本和最后在线时间。
- 超过 90 秒未收到心跳的 Agent 设备自动显示为离线。
- 管理端组织树每 20 秒自动刷新。
- 部门客户端列表每 15 秒自动刷新。
- 服务端每 30 秒执行一次在线状态刷新。

### 5. 硬件与软件清单

- 首次启动时立即上报完整清单。
- 常驻运行期间每 5 分钟更新一次清单。
- 硬件信息写入 `devices` 表。
- 软件清单写入 `device_software` 表。
- 设备详情接口返回已安装软件。
- 基本信息页新增“已安装软件”分类。
- 基本信息页展示 Agent 版本和最后心跳时间。

### 6. 新增数据表

- `agent_enrollments`：一次性 Agent 接入令牌
- `device_software`：设备软件清单

`devices` 表新增：

- `agent_token_hash`
- `agent_version`
- `enrollment_id`
- `device_key`
- `agent_enrolled_at`
- `last_boot_at`

## Agent 接口

| 方法 | 接口 | 说明 |
|---|---|---|
| POST | `/api/agent-enrollments` | 管理员生成一次性接入令牌 |
| POST | `/api/agent/register` | Agent 首次注册 |
| POST | `/api/agent/heartbeat` | Agent 心跳 |
| POST | `/api/agent/inventory` | Agent 上报硬件和软件清单 |

## 使用方式

### 1. 在管理端生成接入令牌

登录管理后台，选择一个部门，点击“Agent 接入”。

### 2. 在目标终端执行命令

```powershell
node agent/agent.js --server http://127.0.0.1:8787 --enroll <一次性令牌>
```

### 3. 常驻运行

```powershell
node agent/agent.js --server http://127.0.0.1:8787
```

### 4. 单次测试

```powershell
node agent/agent.js --server http://127.0.0.1:8787 --once
```

## 验证结果

- 接入令牌生成：`201`
- Agent 注册：`201`
- 重复使用接入令牌：`401`
- 心跳上报：`200`
- 清单上报：`200`
- 设备详情查询：`200`
- 组织树设备在线数量：正确
- Agent 单次运行退出码：`0`
- 实际采集软件数量：`229`
- 设备凭证文件持久化：通过
- 前端 Agent 接入命令展示：通过
- 全量构建：通过

## 当前限制

- Agent 当前为 Node.js MVP，目标机器需要安装 Node.js。
- Windows 软件清单使用 PowerShell 注册表查询。
- 暂未实现开机自启、系统服务、自动升级和卸载器。
- 暂未实现屏幕、文件、键盘等高敏感采集。
- Agent Token 暂不支持轮换和远程吊销。
- 尚未实现 WebSocket 实时推送，目前使用轮询刷新。
- SQLite 仍为单机数据库，下一阶段建议迁移 PostgreSQL。

## 下一步

1. 将 Node Agent 改写为 Go 单文件客户端。
2. 增加 Windows 服务注册和开机自启。
3. 增加 Agent Token 轮换与远程吊销。
4. 增加 WebSocket 实时在线状态。
5. 开始采集前台应用活动，为时间画像提供真实数据。


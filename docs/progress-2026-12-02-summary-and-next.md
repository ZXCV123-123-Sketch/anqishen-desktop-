# 2026-12-02 今日总结与明日计划

## 今日完成

### 员工与设备

- 员工登录后自动识别当前电脑，无需管理员绑定设备。
- 员工账号在组织树中显示系统图标和当前电脑信息。
- 修复员工心跳短暂过期时页面跳回基本信息的问题。
- 远程文件管理改为跟随左侧当前员工。
- 文件分发支持组织树中的全部员工和员工电脑。
- 文件分发支持部门、员工多选。
- 文件分发历史支持员工门户下载/删除状态和员工电脑投递状态。
- 员工电脑文件通过 Agent 投递到 `C:\Users\Public`。
- 真实电脑文件分发测试通过，文件内容和 SHA 校验一致。

### 今日一览

- 完成“今日一览”真实仪表盘。
- 展示活动时长、离开时长和七项审计指标。
- 增加活动时长环形图和真实活动分类。
- 环形图支持整圈绘制、移动光点、数字递增和呼吸光晕。
- 修复系统“减少动态效果”导致只有数字动画生效的问题。
- 支持员工切换和部门汇总。

### 数据范围权限

- 管辖部门支持多选。
- 管辖部门自动包含下级部门。
- 新增个人范围，可指定员工账号或员工电脑。
- 部门范围与个人范围取并集。
- 组织树、设备、活动、远程指令、员工账号、Agent、文件分发和操作日志均增加数据范围校验。
- 越权请求统一返回 `403 DATA_SCOPE_DENIED`。
- 操作日志按管辖范围过滤。
- 建立自动化越权测试。

### Agent 阶段一

- Agent 升级为 `0.1.3-go`。
- 新增 WebSocket 实时指令通道。
- Agent 断线自动重连，保留 10 秒轮询兜底。
- 管理端新增实时通道状态。
- 新增 Agent 自动升级指令、SHA-256 校验和独立更新进程。
- 新增 Agent Token 手动轮换和每 7 天自动轮换。
- 旧 Token 轮换后立即失效。
- 3 台隔离 Agent 并发 WebSocket 和并发指令测试通过。
- 真实 Agent WebSocket 指令延迟约 11—151ms。

### 策略中心阶段二

- 新增“策略集管理”和“策略使用”页面。
- 策略支持新增、编辑、删除、复制、启停。
- 支持 1—999 优先级。
- 策略支持按部门、员工账号或员工电脑应用。
- 支持规则：
  - U盘：允许、只读、禁止。
  - 应用：黑名单、白名单。
  - 网站：黑名单、白名单。
  - 打印：允许、仅审计、禁止。
  - 文件操作审计。
- 自动计算策略覆盖的终端。
- 新增 `policy-sync` WebSocket 指令。
- 真实 Agent 已将策略写入：

```text
C:\ProgramData\AnQiShenAgent\policies\effective-policies.json
```

## 当前版本

- 管理端：`0.2.0`
- Agent 程序：`0.1.3-go`
- Agent 安装包：`0.1.5`
- 安装包：

```text
E:\kjzs\kjzs-admin-console\agent-go\dist\anqishen-agent-windows-amd64-0.1.5.zip
```

- SHA-256：

```text
02A88014BDAE98C9154BDE71EC280D1FD53509F53B2381FAF51EEDA19512C0C1
```

## 已知限制

- 当前电脑上仍可能安装旧版 Agent，需要手动安装一次 0.1.5；之后可使用管理端自动升级。
- 策略中心已经完成配置和下发，但 U盘、应用、网站、打印等规则尚未真正拦截。
- 还没有完成 Electron 桌面安装包。
- 还没有完成更大规模 Agent 并发压力测试。

## 明天从这里开始

### 第一件事

安装 0.1.5 Agent 并验证：

```text
实时通道 = 1
Agent 版本 = 0.1.3-go
最新安装包 = v0.1.5
```

验证指令：

- 右键员工发送提醒消息。
- Agent 管理页点击“轮换”Token。
- 创建策略并确认 Agent 本地 `effective-policies.json` 更新。

### 阶段三：策略实际执行

优先实现：

1. U盘只读和禁用。
2. 应用黑白名单。
3. 网站黑白名单。
4. 打印审计和打印阻断。
5. 文件操作审计。
6. 多策略冲突合并，按优先级确定最终规则。

建议先做 U盘和应用管控，再做网站和打印，因为前两项更容易做端到端验证。

## 今日验证命令

```powershell
npm run test:data-scope-api
npm run test:today-overview
npm run test:agent-realtime-api
npm run test:agent-websocket-e2e
npm run test:agent-multidevice-e2e
npm run test:policy-center-api
npm run test:policy-center-ui
npm run test:policy-agent-sync
npm run build
```

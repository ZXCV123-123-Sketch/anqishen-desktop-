# 阶段二：策略中心

日期：2026-12-02

## 已完成

### 策略集管理

- 新增策略集创建、编辑、删除。
- 支持策略复制和启停。
- 支持 1—999 优先级，数字越小优先级越高。
- 支持部门范围，自动包含下级部门。
- 支持指定员工账号或员工电脑。
- 支持规则配置：
  - U 盘：不限制、只读、禁止。
  - 应用：不限制、黑名单、白名单。
  - 网站：不限制、黑名单、白名单。
  - 打印：允许、仅审计、禁止。
  - 文件操作审计开关。
- 策略列表显示启用状态、规则摘要、覆盖终端和应用范围。
- 自动提示同优先级、同部门范围的潜在冲突。

### 策略使用

- 新增“策略使用”页面。
- 展示在用策略、覆盖终端数量和应用范围。
- 支持按名称、规则和状态筛选。

### Agent 策略同步

- 新增 `policy-sync` Agent 指令。
- 策略创建、修改、启停和删除后自动计算受影响终端。
- 优先通过 WebSocket 推送策略变更。
- Agent 离线时保留待领取指令，上线后自动同步。
- Agent 将生效策略写入：

```text
<Agent数据目录>\policies\effective-policies.json
```

- 策略同步结果写回远程指令记录。

## 验收结果

```powershell
npm run test:policy-center-api
npm run test:policy-center-ui
npm run test:policy-agent-sync
npm run test:agent:go
npm run build
```

全部通过：

- 策略创建、更新、停用、复制和删除。
- 部门范围正确解析目标终端。
- 部门外终端不会获得策略。
- 策略停用后不再生效。
- 页面可以选择部门并保存规则。
- 策略使用页面正常显示。
- 真实 Agent 收到策略同步指令。
- Agent 本地策略文件写入成功，规则内容一致。

截图：

- `test-results/policy-center.png`

## 最新 Agent 安装包

```text
E:\kjzs\kjzs-admin-console\agent-go\dist\anqishen-agent-windows-amd64-0.1.5.zip
```

SHA-256：

```text
02A88014BDAE98C9154BDE71EC280D1FD53509F53B2381FAF51EEDA19512C0C1
```

## 下一阶段

阶段三开始实现策略的实际执行能力：

- U 盘只读与禁用。
- 应用黑白名单。
- 网站黑白名单。
- 打印审计和打印阻断。
- 文件操作审计。
- 策略冲突合并与最终执行优先级。

# 文件分发支持全部员工节点

日期：2026-12-02

## 修复内容

- 文件分发不再只识别“已开通登录账号”的员工。
- 左侧组织树中的 `account`、`employee`、`device` 叶子节点都会显示为员工并允许勾选。
- 每个岗位显示其下可接收文件的员工数量。
- 部门选择会同时展开：
  - 员工登录账号。
  - 未开通门户账号的员工电脑。
- 员工电脑通过 Agent 接收文件，文件保存到：

```text
C:\Users\Public
```

## 管理端状态

发送历史现在同时展示两类接收人：

- 员工账号：已下载、未下载、已删除。
- 员工电脑：等待接收、已送达电脑、投递失败。

失败时悬停可查看失败原因，例如电脑离线、未接入 Agent 或文件超过电脑投递上限。

## 限制

- 员工门户文件接收上限仍为 5MB。
- 直接投递到员工电脑的单个文件上限为 1MB，受当前 Agent 写文件指令限制。
- 电脑投递目标目录当前固定为 `C:\Users\Public`。

## 验收

自动化测试：

```powershell
npm run test:file-distribution-api
npm run test:file-distribution-ui
npm run build
```

真实电脑投递实测：

```text
status: delivered
targetExists: true
contentMatches: true
recipientCount: 1
```

测试截图：

- `test-results/file-distribution-all-employees.png`

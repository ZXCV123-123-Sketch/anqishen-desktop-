# Agent 接入管理与令牌吊销

日期：2026-12-02

## 已完成

- 系统管理新增“Agent接入管理”菜单。
- Agent 管理页支持：
  - 在线、离线、已吊销 Agent 数量统计。
  - 查看 Agent 名称、当前登录员工、所属部门、IP、MAC、系统、Agent 版本和最后心跳。
  - 按状态筛选和按电脑、员工、IP、系统搜索。
  - 查看一次性接入令牌状态：待使用、已使用、已过期、已吊销。
  - 从页面选择部门生成接入令牌。
  - 吊销尚未使用的接入令牌。
  - 吊销已接入 Agent，立即清除 Agent 凭证、在线状态和员工当前电脑关系。
- 新增数据库字段：
  - `devices.agent_revoked_at`
  - `devices.agent_revoked_reason`
  - `agent_enrollments.revoked_at`
  - `agent_enrollments.revoked_by`
  - `agent_enrollments.revoked_reason`
- 注册接口拒绝已吊销令牌。
- Agent 心跳接口拒绝已吊销 Agent。
- 吊销动作写入操作日志。
- 修复 Agent 接入对话框在 React StrictMode 下重复生成令牌的问题。

## 接口

- `GET /api/agent-management`
- `POST /api/agent-management/enrollments/:id/revoke`
- `POST /api/agent-management/devices/:id/revoke`

## 测试

- `npm run test:agent-management-api`：通过。
- `npm run test:agent-management-ui`：通过。
- `npm run test:agent:go`：通过。
- `npm run test:employee-login-control`：通过。
- `npm run test:employee-ui`：通过。
- `npm run test:account-context-menu`：通过。
- `npm run build`：通过。

测试截图：

- `test-results/agent-management.png`
- `test-results/agent-management-token-revoked.png`

## 尚未完成

- Agent 自动升级。
- Agent 实时 WebSocket 推送。
- 对已吊销设备重新签发身份的一键恢复流程。
## 远程指令记录与提醒消息

- Agent 管理页新增“指令记录”标签。
- 指令记录展示状态、操作类型、目标电脑、部门、发起人、发起时间、完成时间和详情。
- 详情对话框展示指令参数、执行结果、错误原因和完整时间线。
- 新增真实 `notify` 提醒消息指令：
  - 管理端填写提醒内容。
  - Agent 在当前登录用户会话弹出 Windows 提示框。
  - 执行结果写回指令记录。
- 实测提醒消息运行在 Session 19，指令状态为 `succeeded`。
- 右键“通知消息”和“提醒”已接入真实提醒指令。
- 最新安装包 SHA-256：`EFEB37E77BF0ED019DFCD161F9E2E06A35016E2A48968397A80D847602217FE7`。
## 通知样式优化

- 修复原生 MessageBox 参数顺序错误，发出的具体消息现在显示在最上方主内容区。
- 使用 Windows TaskDialog 替代旧式 MessageBox。
- 通知窗口标题为“安企神管理端提醒”，正文下方显示“来自安企神终端安全管理平台”。
- 增加通知窗口自动置顶和前台激活，避免通知出现在其他窗口后面。
- Agent 版本升级为 `0.1.1-go`。
- 打包脚本改为只清理当前版本目录，避免旧目录被系统句柄占用时阻塞发布。
- 最终安装包 SHA-256：`EFEB37E77BF0ED019DFCD161F9E2E06A35016E2A48968397A80D847602217FE7`。
- 最终效果截图：`test-results/notification-final.png`。
## 通知最终样式

- 移除了消息下方的来源说明行。
- 通知窗口改为屏幕正中央。
- 整体尺寸缩小约 15%。
- 去掉正文与底栏之间的明显分隔线，底栏改为无边框浅色背景。
- 保留轻灰色标题栏、白色正文、蓝色消息文字和蓝色描边“确定”按钮。
- 最终效果截图：`test-results/notification-final-service.png`。
- 最终安装包 SHA-256：`EFEB37E77BF0ED019DFCD161F9E2E06A35016E2A48968397A80D847602217FE7`。
## 通知正文自适应优化

- 标题栏高度从 38 调整为 34，底栏从 48 调整为 42。
- 通知窗口改为高度自适应，最小 140，最大 430。
- 正文区域最大高度 270，超出内容使用内部滚动条，不再只显示一小部分。
- 窗口使用 `CenterScreen` 始终显示在屏幕正中央。
- 安装脚本在更新前强制结束旧 Agent 和活动助手进程，解决文件占用导致的更新失败。
- 发布包版本：`0.1.2`。
- 最终效果截图：`test-results/notification-long-service.png`。
- 最终安装包 SHA-256：`EFEB37E77BF0ED019DFCD161F9E2E06A35016E2A48968397A80D847602217FE7`。
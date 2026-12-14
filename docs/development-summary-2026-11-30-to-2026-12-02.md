# 2026-11-30 至 2026-12-02 开发总览

> 整理日期：2026-12-03  
> 项目：深圳市恪尽职守科技有限公司远程办公与终端安全管理平台  
> 项目目录：`E:\kjzs\kjzs-admin-console`  
> Gitee：<https://gitee.com/luowei_12138/anqishen-admin-console>  
> 最近提交：`ac06e14`  
> 当前分支：`main`

## 一、项目当前状态

项目已经从静态管理后台原型，推进到具备组织管理、Agent 接入、实时远程指令、时间画像、文件分发、数据范围权限和策略中心的管理平台。

当前版本：

- 管理端：`0.2.0`
- Agent 程序：`0.1.3-go`
- Agent 安装包：`0.1.5`
- 默认管理员：`admin / admin123`
- 前端：`http://127.0.0.1:5173/`
- API：`http://127.0.0.1:8787/`

## 二、技术栈

- 管理端：React 19、Vite 6、Lucide React、原生 CSS、Playwright。
- 服务端：Node.js 22+、Express 5、SQLite、WebSocket `ws`。
- 终端 Agent：Go 1.27、Windows 服务、WMI/gopsutil、用户会话活动采集。
- 最终形态：计划使用 Electron 封装为 Windows 桌面应用。

## 三、2026-11-30 完成内容

- 完成顶部一级导航、二级菜单和底部状态栏。
- 完成左侧组织树、搜索、展开收起和目录折叠。
- 完成管理员登录页、导航切换和模块高亮。
- 完成基本信息页及处理器、内存、主板、显卡、存储、音频和网络信息展示。
- 完成部门客户端列表、搜索、离线筛选和 IP 排序。
- 新增本地 Express 数据 API。
- 基本信息和部门列表开始接入真实接口。

## 四、2026-12-01 完成内容

### 数据库与认证

- 引入 SQLite 持久化。
- 管理员密码使用 scrypt 加盐哈希。
- 会话 Token 仅保存 SHA-256 哈希。
- 使用 HttpOnly、SameSite Cookie。
- 支持会话恢复、退出、过期和未登录拦截。
- 增加登录审计、操作日志、连续失败验证码和跨站来源拦截。

### 组织与员工

- 支持多级岗位和岗位新增、修改、移动、删除。
- 删除岗位后员工和子岗位自动进入“未分组”。
- 支持员工新增、改名、移动和删除。
- 支持组织架构 CSV 导入、模板下载和结果统计。
- 支持部门、客户端信息导出。
- 支持客户端批量移动和批量删除。
- 支持外部身份绑定、修改和解绑。

### 权限与审计

- 支持管理员新增、编辑、禁用、锁定和删除。
- 支持密码重置、账户有效期和下次登录改密。
- 支持角色操作权限配置。
- 支持一级、二级菜单权限过滤。
- 后端接口同步校验菜单和操作权限。
- 支持操作日志查询、筛选、分页和导出。

### Agent 与画像

- 完成一次性接入令牌、注册、心跳和在线状态。
- 完成硬件清单、真实前台窗口和空闲时间采集。
- 完成关机、重启、锁定和提醒消息指令。
- 时间画像使用真实 Agent 活动数据。
- 完成终端画像 8 项指标仪表盘和日期切换。

## 五、2026-12-02 完成内容

### 员工账号与当前电脑

- 员工账号与电脑解耦。
- 员工登录后自动识别当前电脑。
- 员工账号在组织树中显示当前电脑系统图标。
- 员工门户展示姓名、部门、编号和当前电脑。
- 修复员工心跳短暂过期时页面跳回基本信息的问题。
- 管理员点击员工时保持当前功能模块。

### 远程文件

- 支持目录浏览、上一级和刷新。
- 支持 1MB 以内上传和下载。
- 明确“管理端电脑 → 员工电脑”和“员工电脑 → 管理端电脑”方向。
- 顶部“远程文件”改为当前员工工作区。
- 未选择员工时显示提示，不再显示无关部门列表。

### 文件分发

- 支持选择文件和多个部门/员工。
- 支持员工账号、员工和员工电脑。
- 员工账号可通过门户下载和删除文件。
- 普通员工电脑由 Agent 投递到 `C:\Users\Public`。
- 管理端历史展示收件人、下载、送达和删除状态。
- 真实电脑文件投递和内容一致性测试通过。

### 今日一览

- 完成活动时长、离开时长和百分比。
- 展示浏览网站、即时通讯、邮件发送、网络搜索、打印、文件操作和 USB 操作。
- 完成活动分类环形图。
- 环形图支持整圈绘制、移动光点、数字递增和呼吸光晕。
- 支持员工切换和部门汇总。
- 每 30 秒自动刷新。

### 时间画像日期

- 支持日期选择。
- 支持前一天、后一天和返回今天。
- 禁止选择未来日期。
- 支持跨天活动查询。
- 时间轴日期同步更新。

### 数据范围权限

- 管辖部门支持多选，并自动包含下级部门。
- 支持指定员工账号或员工电脑。
- 部门范围和个人范围取并集。
- 组织树、设备、活动、远程指令、员工账号、Agent、文件分发和操作日志增加范围校验。
- 越权请求统一返回 `403 DATA_SCOPE_DENIED`。
- 操作日志按管辖范围过滤。

### Agent 阶段一

- 新增 WebSocket 实时指令通道。
- Agent 断线自动重连，保留 10 秒轮询兜底。
- 新增自动升级、SHA-256 校验和独立更新进程。
- 新增 Agent Token 手动轮换和每 7 天自动轮换。
- 旧 Token 轮换后立即失效。
- 3 台隔离 Agent 并发 WebSocket 和并发指令测试通过。
- 真实 WebSocket 指令延迟约 11—151ms。

### 策略中心阶段二

- 新增“策略集管理”和“策略使用”页面。
- 支持策略新增、编辑、删除、复制和启停。
- 支持 1—999 优先级。
- 支持部门、员工账号和员工电脑应用范围。
- 支持 U 盘、应用、网站、打印和文件审计规则配置。
- 自动计算策略覆盖终端数量。
- 新增 `policy-sync` 实时策略同步指令。
- 真实 Agent 将策略写入：

```text
C:\ProgramData\AnQiShenAgent\policies\effective-policies.json
```

## 六、当前主要数据表

| 数据表 | 用途 |
|---|---|
| `users` | 管理员、员工账号和权限范围 |
| `roles` | 角色和操作权限 |
| `sessions` | 登录会话 |
| `tenants` | 公司信息 |
| `departments` | 岗位/部门 |
| `devices` | 员工终端和 Agent 设备 |
| `device_presence` | 员工当前登录电脑 |
| `agent_enrollments` | Agent 一次性接入令牌 |
| `agent_heartbeats` | Agent 心跳历史 |
| `activity_events` | 前台窗口和活动记录 |
| `agent_commands` | 远程指令队列 |
| `file_distributions` | 文件分发记录 |
| `file_distribution_recipients` | 员工门户收件记录 |
| `file_distribution_device_recipients` | 员工电脑投递记录 |
| `policies` | 策略集、规则、优先级和应用范围 |
| `policy_sync_logs` | 策略同步记录 |
| `login_audits` | 登录审计 |
| `operation_logs` | 操作日志 |
| `system_settings` | 安全和系统配置 |

## 七、主要接口

### 登录与权限

- `POST /api/auth/login`
- `GET /api/auth/me`
- `POST /api/auth/change-password`
- `POST /api/auth/logout`

### 组织与设备

- `GET /api/organizations/tree`
- `GET /api/organizations/:id`
- `POST /api/organizations/import`
- `GET /api/departments/:id/clients`
- `GET /api/devices`
- `GET /api/devices/:id`
- `PATCH /api/devices/:id`
- `DELETE /api/devices/:id`

### Agent

- `POST /api/agent/register`
- `POST /api/agent/heartbeat`
- `POST /api/agent/inventory`
- `POST /api/agent/activity`
- `POST /api/agent/commands/next`
- `POST /api/agent/commands/:id/result`
- `POST /api/agent/token/rotate`
- `GET /api/agent/update-package`
- `WS /agent-ws`

### 文件和策略

- `POST /api/file-distributions`
- `GET /api/file-distributions`
- `GET /api/file-distributions/:id/download`
- `DELETE /api/file-distributions/:id`
- `GET /api/policies`
- `POST /api/policies`
- `PATCH /api/policies/:id`
- `POST /api/policies/:id/duplicate`
- `DELETE /api/policies/:id`
- `GET /api/policies/effective/:deviceId`

## 八、自动化验证

```powershell
npm run test:data-scope-api
npm run test:data-scope-ui
npm run test:today-overview
npm run test:agent-realtime-api
npm run test:agent-websocket-e2e
npm run test:agent-multidevice-e2e
npm run test:agent-management-ui
npm run test:policy-center-api
npm run test:policy-center-ui
npm run test:policy-agent-sync
npm run test:file-distribution-api
npm run test:file-distribution-ui
npm run test:remote-file-workspace
npm run test:employee-ui
npm run test:account-context-menu
npm run build
```

最近验证结果：

- 3 台 Agent 同时建立 WebSocket。
- 3 条指令并发推送并全部成功。
- Token 轮换后旧 Token 返回 401，新 Token 心跳成功。
- 策略创建后真实 Agent 收到 `policy-sync`。
- Agent 本地策略文件写入成功，规则内容一致。
- 今日一览页面、动画和员工切换通过。
- 文件分发员工下载、删除和电脑投递状态通过。
- 生产构建通过。

## 九、当前 Agent 安装包

```text
E:\kjzs\kjzs-admin-console\agent-go\dist\anqishen-agent-windows-amd64-0.1.5.zip
```

SHA-256：

```text
02A88014BDAE98C9154BDE71EC280D1FD53509F53B2381FAF51EEDA19512C0C1
```

当前电脑上如果仍是旧版 Agent，需要手动安装一次 0.1.5；之后可以通过管理端“升级”按钮自动更新。

## 十、启动方式

```powershell
cd E:\kjzs\kjzs-admin-console
npm install
npm run dev
```

启动后访问：

- 前端：`http://127.0.0.1:5173/`
- API：`http://127.0.0.1:8787/`
- 管理员：`admin / admin123`

## 十一、当前未完成

### 策略实际执行

- U 盘只读和禁用。
- 应用黑白名单。
- 网站黑白名单。
- 打印审计和打印阻断。
- 文件操作审计。
- 多策略冲突合并和最终规则执行。

### 远程协助

- 远程协助真实会话。
- 远程 SSH。
- 实时聊天。
- 剪贴板同步和多显示器选择。

### 安全审计模块

- U 盘和外设管控。
- 应用和网站控制。
- 终端防火墙。
- 文件、打印和剪贴板审计。
- 屏幕截图和录像。
- 文档外发阻断、敏感文件识别、水印和防勒索。
- 软件资产、风险检测和实时告警。

### 桌面应用与生产化

- Electron 主进程、preload 和安全隔离。
- 系统托盘、单实例和原生窗口控制。
- 原生文件选择、下载目录和系统通知。
- Windows 安装包和自动更新。
- SQLite 迁移 PostgreSQL。
- 备份恢复、HTTPS、Docker、日志和监控。
- 多租户和数据隐私合规。

## 十二、下一步计划

下一阶段进入“策略实际执行”，建议顺序：

1. U 盘只读和禁用。
2. 应用黑白名单。
3. 网站黑白名单。
4. 打印审计和打印阻断。
5. 文件操作审计。
6. 多策略冲突合并，按优先级生成最终执行规则。

每完成一项都需要补充：

- Agent 实际执行逻辑。
- 管理端配置回显。
- 违规结果回传。
- 操作审计记录。
- Playwright 和 Go Agent 自动化测试。

## 十三、Git 状态

最近一次已推送提交：

```text
ac06e14 feat: complete agent realtime, data scope, and policy center
```

远端分支：

```text
main -> origin/main
```

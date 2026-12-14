# 2026-11-30 至 2026-12-03 开发总览

> 整理日期：2026-12-04  
> 项目：深圳市恪尽职守科技有限公司远程办公与终端安全管理平台  
> 项目目录：`E:\kjzs\kjzs-admin-console`  
> Gitee：<https://gitee.com/luowei_12138/anqishen-admin-console>  
> 当前分支：`main`  
> 最近提交：`821a516 feat: complete audit modules and improve layouts`

## 一、当前项目状态

项目已经从静态后台原型，推进到具备组织管理、Agent 接入、数据范围权限、远程指令、远程文件、文件分发、策略中心、网络审计和行为分析的终端安全管理平台。

当前版本：

- 管理端：`0.2.0`
- Agent：`0.1.3-go`
- 默认管理员：`admin / admin123`
- 前端：`http://127.0.0.1:5173/`
- API：`http://127.0.0.1:8787/`

本轮整理时已重新启动前后端，健康检查和首页访问均正常。

## 二、技术栈

- 管理端：React 19、Vite 6、Lucide React、原生 CSS、Playwright。
- 服务端：Node.js 22+、Express 5、SQLite、WebSocket `ws`。
- 终端 Agent：Go、Windows 服务、硬件清单、窗口活动、心跳和策略执行。
- 最终目标：使用 Electron 封装为 Windows 桌面应用。

## 三、2026-11-30：基础框架

- 完成一级导航、二级菜单、左侧组织树和底部状态栏。
- 完成管理员登录、导航切换和模块高亮。
- 完成基本信息页、部门客户端列表和终端信息展示。
- 建立本地 Express API，基本信息开始接入真实数据。
- 完成组织树搜索、展开收起和目录折叠。

## 四、2026-12-01：权限与组织管理

### 认证和安全

- SQLite 数据持久化。
- 密码 scrypt 加盐哈希。
- 会话 Token 仅保存 SHA-256 哈希。
- HttpOnly、SameSite Cookie。
- 登录审计、操作日志、失败锁定、验证码和跨站来源拦截。
- 管理员有效期、强制改密、IP 白名单和密码策略。

### 组织与员工

- 部门/岗位新增、修改、移动和删除。
- 删除岗位后员工自动进入“未分组”。
- 员工新增、改名、移动和删除。
- 组织架构 CSV 导入、模板下载和结果统计。
- 部门、客户端信息导出。
- 客户端批量移动、批量删除和多选。
- 员工外部身份绑定、修改和解绑。

### 权限与 Agent

- 管理员账号、角色权限、菜单权限和管理部门范围。
- 后端接口同步执行权限校验。
- Agent 一次性接入令牌、注册、心跳、在线状态和硬件清单。
- 关机、重启、锁定、提醒消息等远程指令。
- 时间画像和终端画像接入真实 Agent 活动。

## 五、2026-12-02：远程能力与策略中心

### 员工自动识别设备

- 员工账号与电脑解耦。
- 员工登录后自动识别当前电脑。
- 组织树显示员工当前电脑系统图标。
- 员工门户展示姓名、部门、编号和当前电脑。
- 管理员切换员工时保持当前功能模块。

### 远程文件与文件分发

- 远程文件支持目录浏览、上传、下载和刷新。
- 明确“管理端 → 员工电脑”和“员工电脑 → 管理端”方向。
- 文件分发支持多部门、多员工和多台电脑。
- 员工门户支持接收、下载和删除。
- Agent 可将文件投递到 `C:\Users\Public`。
- 管理端展示送达、下载和删除状态。

### 今日一览和时间画像

- 今日一览展示活动/离开时长、网站、聊天、邮件、搜索、打印、文件和 USB 指标。
- 环形图支持动画、数字递增和光点效果。
- 支持历史日期、前后日期和返回今天。
- 时间轴使用真实 Agent 活动。

### 数据范围和策略中心

- 管辖部门支持多选并自动包含下级部门。
- 支持指定员工账号或员工电脑。
- 组织、设备、活动、远程指令、文件分发和日志均执行数据范围校验。
- 策略中心支持 U 盘、应用、网站、打印和文件审计规则。
- 策略支持优先级、启用状态、应用范围、复制和删除。
- 策略同步到真实 Agent，并展示执行状态。

## 六、2026-12-03：审计模块和页面完善

### 网络审计全部模块

已完成以下二级模块：

- 钉钉
- 飞书
- 网络访问
- 浏览网站
- 网络搜索
- 电子邮件
- 上传下载
- AI调用程序
- AI文件操作
- 豆包
- 千问
- Deepseek
- 元宝
- Mimo

公共能力：

- 部门、员工和全部员工范围筛选。
- 关键字搜索、全选、批量删除和单条删除。
- 终端、员工、时间和持续时长展示。
- 删除结果同步到底层活动或审计数据。
- 空状态、加载状态和错误状态。
- AI 工具支持网页 AI 和桌面 AI 分类。
- 钉钉、飞书支持网页聊天和桌面客户端分类。

### 安全与本地审计

- 应用管控：黑名单策略、终端覆盖和拦截记录。
- 网站控制：网站策略、受限域名和 hosts 执行记录。
- 打印管理：打印策略、审计和阻止记录。
- 文件操作审计：新增、修改、删除记录。
- U 盘使用审计：设备检测、只读、阻止和移除事件。

### 行为分析

- 工作效率。
- 离职风险。
- 员工加班。
- 终端未关机。
- 终端使用率。

### 页面布局修正

- 策略集管理、账户管理和五个安全/本地审计页面主区域填满剩余工作区。
- 离职风险、员工加班、终端未关机主表格填满剩余空间。
- 终端使用率新增每日趋势和使用率分布。
- 所有已完成页面完成 1600×1000 截图巡检。

## 七、关键计算口径

### 工作效率

```text
综合效率指数 =
（日常办公 + 开发工具 + 设计工具 + AI辅助应用时长）
÷ 全部活跃应用时长
× 100%
```

- `AI辅助` 包含 ChatGPT、Cursor、Claude、DeepSeek、豆包、千问、元宝、Mimo 等。
- 沟通协作、普通浏览器、媒体娱乐和其他应用单独统计。

### 员工加班

- 周一至周五。
- 标准工时：`09:00–12:00`、`14:00–19:00`。
- 午休 `12:00–14:00` 不计加班。
- 周末全天活跃使用计入加班参考。
- 同时记录每天具体加班开始和结束时间。
- 5 分钟以内的碎片记录自动合并。

### 离职风险

参考因素：

- BOSS直聘、猎聘、前程无忧、智联招聘、拉勾、领英访问。
- 高效应用时长下降。
- 活跃天数减少。
- 风险指数仅用于管理关注，不作为离职结论。

### 终端未关机

- 默认检查 `22:00–次日 06:00`。
- 夜间存在 Agent 心跳或应用活动时记录。
- 展示夜间在线时段。
- 不能完全等同于设备真实电源状态。

### 终端使用率

```text
终端使用率 =
标准工作时段内活跃应用时长
÷ 所选周期内全部工作日的可用标准工时
× 100%
```

- 午休和周末不计入分母。
- 活动与心跳重叠区间会合并，避免重复统计。

## 八、Agent 当前能力

- 一次性接入令牌和 Token 轮换。
- 心跳、在线状态和断线重连。
- 硬件、软件和系统信息采集。
- 前台窗口、应用、标题、空闲时间采集。
- 远程关机、重启、锁定和提醒。
- U 盘策略：未限制、只读、禁用。
- 应用黑白名单。
- 网站 hosts 管控。
- 打印审计和阻断。
- 文件审计。
- 当前前台 AI 窗口快照，用于 AI 文件关联。
- WebSocket 实时指令。

## 九、当前能力边界

- 聊天模块只记录窗口活动，不采集聊天正文。
- 邮件模块只展示窗口和邮箱类型，不采集正文、收件人或附件。
- 上传记录尚未实现浏览器或系统级上传采集。
- AI 文件操作通过“AI 工具前台活跃时检测到文件变化”关联，不是进程级精确归属。
- 离职风险、加班、未关机和使用率均为管理参考，不是正式考勤或人事结论。
- 当前服务端使用 SQLite，正式生产建议迁移 PostgreSQL。

## 十、验证结果

本轮涉及页面布局的回归测试全部通过：

```text
npm run test:application-control-ui
npm run test:website-control-ui
npm run test:print-control-ui
npm run test:file-audit-ui
npm run test:usb-audit-ui
npm run test:policy-center-ui
npm run test:admin-identity-ui
npm run test:attrition-risk-ui
npm run test:overtime-ui
npm run test:unshutdown-ui
npm run test:terminal-usage-ui
npm run test:all-menu-placeholders
npm run test:api-route-authorization
npm run build
```

其他已通过模块测试：

```text
npm run test:network-access-ui
npm run test:network-search-ui
npm run test:website-visit-ui
npm run test:email-audit-ui
npm run test:upload-download-ui
npm run test:ai-tool-audit-ui
npm run test:ai-file-audit-ui
npm run test:doubao-audit-ui
npm run test:qianwen-audit-ui
npm run test:deepseek-audit-ui
npm run test:yuanbao-audit-ui
npm run test:mimo-audit-ui
npm run test:dingtalk-audit-ui
npm run test:feishu-audit-ui
npm run test:work-efficiency-ui
go test ./...
```

## 十一、启动方式

```powershell
cd E:\kjzs\kjzs-admin-console
npm run dev
```

启动后访问：

- 前端：`http://127.0.0.1:5173/`
- API：`http://127.0.0.1:8787/`
- 管理员：`admin / admin123`

## 十二、下一阶段计划

### 行为分析审计报表

- 浏览网站
- 即时通讯
- 邮件发送
- 网络搜索
- 终端打印
- 文件操作
- USB文件操作
- AI工具使用

### 其他一级模块

- 终端信息
- 终端安全
- 应用管理
- 补丁管理
- 文档安全
- 工具箱

### 桌面应用化

- Electron 主进程和 preload。
- 系统托盘、单实例、原生文件选择和通知。
- Windows 安装包和自动更新。
- 生产环境服务端地址配置。

### 生产化

- PostgreSQL 迁移。
- 数据备份恢复。
- HTTPS、Docker、日志和监控。
- 自动更新、签名和数据保留策略。

## 十三、Git 状态

最近提交：

```text
821a516 feat: complete audit modules and improve layouts
```

已推送分支：

```text
main -> origin/main
```

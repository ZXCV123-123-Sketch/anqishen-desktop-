# 安企神 · 终端安全管理平台

基于 React + Vite + Express + SQLite 的终端安全管理平台。最终交付形态为 Electron 桌面应用，浏览器版本仅用于开发调试。

## 启动

```powershell
npm install
npm run dev
```

同时启动：

- 前端：<http://127.0.0.1:5173/>
- API：<http://127.0.0.1:8787/>
- 健康检查：<http://127.0.0.1:8787/api/health>

也可以双击根目录的 `start-preview.cmd`。

## 演示账号

- 账号：`admin`
- 密码：`admin123`

管理员密码使用 `scrypt` 加盐哈希存储在 SQLite 中，登录状态通过 HttpOnly Cookie 和服务端会话维护。

> 上线前请修改默认管理员密码，并增加密码重置与管理员管理功能。

## 数据库

默认数据库文件：

```text
server/data/anqishen.db
```

数据库已加入 `.gitignore`，首次启动会自动建表并写入演示数据。

当前数据表：

- tenants
- users
- departments
- devices
- sessions
- login_audits
- operation_logs
- agent_enrollments
- agent_heartbeats
- activity_events

SQLite 用于第一阶段快速落地，后续可迁移到 PostgreSQL。

## 数据接口

认证接口：

- `POST /api/auth/login`
- `GET /api/auth/me`
- `POST /api/auth/logout`

业务接口：

- `GET /api/organizations/tree`
- `GET /api/organizations/:id`
- `POST /api/departments`
- `GET /api/departments/:id/clients`
- `GET /api/devices`
- `GET /api/devices/:id`
- `GET /api/devices/:id/activity`
- `POST /api/devices`
- `PATCH /api/devices/:id`
- `GET /api/audit/logs`
- `GET /api/health`

除健康检查和登录接口外，其余业务接口都要求有效登录会话；部门与终端写操作要求管理员角色。


## 终端 Agent

管理端部门页面可以生成一次性 Agent 接入命令：

```powershell
node agent/agent.js --server http://127.0.0.1:8787 --enroll <一次性令牌>
```

接口包括：

- `POST /api/agent-enrollments`
- `POST /api/agent/register`
- `POST /api/agent/heartbeat`
- `POST /api/agent/inventory`
- `POST /api/agent/activity`

Agent 默认每 30 秒发送心跳，每 5 分钟更新硬件与软件清单。
## 已实现

- 管理员登录、退出、会话恢复与登录审计
- 登录失败限流
- 接口鉴权与管理员角色控制
- 左侧组织树、部门与终端数据库持久化
- 新增部门、新增终端
- 基本信息页通过设备详情 API 加载
- 部门客户端列表通过数据库接口加载
- 11 组一级导航与动态二级菜单
- 终端 Agent 注册、心跳与硬件清单采集
- 基本信息页展示 Agent 版本、最后心跳和已安装软件
- 真实时间画像：应用活动、窗口标题、活跃状态与 24 小时时间轴
- 时间画像交互骨架
- API 加载中、失败和重试状态

## 开发记录

- [2026-11-30 开发进展](docs/progress-2026-11-30.md)
- [第一阶段完成报告](docs/phase-1-completion.md)
- [第二阶段 Agent 接入](docs/phase-2-agent.md)
- [第三阶段 真实时间画像](docs/phase-3-time-portrait.md)
- [后续开发总清单](docs/backlog.md)

## 构建

```powershell
npm run build
```








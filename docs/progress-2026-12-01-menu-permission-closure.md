# 账号菜单权限闭环

更新时间：2026-12-01

## 本轮完成

- 新增统一的前端菜单权限判断，位置为 `src/menuAccess.js`。
- 顶部一级导航只显示当前账号至少拥有一个可访问功能的模块。
- 二级导航同时校验菜单授权和原有角色动作权限。
- 默认选中项会跳到当前账号可访问的功能，不再跳到未授权菜单。
- 没有任何菜单权限时显示“暂无可用功能”的明确状态。
- 修复刷新页面后 `/api/auth/me` 丢失 `all_menus` 与 `menu_permissions` 的问题。
- 管理员权限修改后，当前登录会话下一次请求立即使用最新权限。
- 后端增加菜单权限中间件，未授权接口返回 `403 MENU_PERMISSION_DENIED`。
- 已覆盖组织、设备、员工账号、管理员账号、账户安全、审计日志和 Agent 接入等现有接口。

## 权限边界

- 组织树读取仍作为管理端基础布局数据保留，所有已登录管理员可读取。
- 设备、部门操作需要非系统管理类菜单授权。
- 基本信息接口要求 `home:基本信息`。
- 时间画像接口要求 `home:时间画像`。
- 账户管理及员工账号接口要求 `system:账户管理`。
- 操作日志接口要求 `system:操作日志`。

## 验证结果

- `npm run build` 通过。
- `npm run test:menu-permissions` 通过。
- `npm run test:admin-identity-ui` 通过。
- `npm run test:account-security-api` 通过。
- `npm run test:employee-ui` 通过。
- `npm run test:phase1` 通过。
- `npm run test:admin-identity-api` 通过。

## 后续

下一主阶段为 Agent 服务化与远程指令中心，优先打通关机、重启、锁定、解锁的最小闭环。

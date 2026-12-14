# 远程文件管理 MVP

日期：2026-12-02

## 已完成

- 员工右键“远程文件管理”已从占位菜单接入真实功能。
- Agent 新增文件指令：
  - `file-list`：浏览目录。
  - `file-download`：下载 1MB 以内文件。
  - `file-upload`：上传 1MB 以内文件。
- 远程文件窗口支持：
  - 当前路径显示。
  - 上一级和刷新。
  - 文件夹双击/打开。
  - 文件大小、修改时间。
  - 上传文件。
  - 下载文件。
  - 操作进度和错误提示。
- 文件指令自动写入 Agent 管理页面的指令记录。
- 服务端增加路径、文件名、Base64 内容和大小校验。

## 版本

- Agent 版本：`0.1.2-go`
- 安装包版本：`0.1.3`
- 安装包 SHA-256：`34B4D768AED9B241CE0CF5BB9EEDB4BC0B778B6F4FC3A90EA7F0A79106CE28B8`

## 测试

- `npm run test:file-commands`：目录浏览、上传、下载通过。
- `npm run test:remote-file-ui`：管理端打开文件窗口、上传、列表刷新、下载通过。
- `npm run build`：通过。
- 测试截图：`test-results/remote-file-manager.png`。

## 限制

- 单个上传/下载文件最大 1MB。
- 暂不支持删除、重命名、新建文件夹和批量传输。
- 文件操作权限沿用管理员的客户端管理权限。
安企神终端 Agent 安装说明

一、安装前准备
1. 在管理端左侧选择一个具体部门。
2. 首次安装到新电脑时，点击“Agent 接入”，复制一次性接入令牌；升级安装可跳过。
3. 令牌只能使用一次，默认 60 分钟后过期。

二、安装
统一安装包推荐：
1. 解压本安装包。
2. 双击 install-windows-agent.cmd。
3. 首次安装时粘贴管理端生成的接入令牌，按回车。
4. Windows 提示管理员权限时点击“是”。
5. 等待提示“安装完成”。

手动安装：
1. 解压本安装包。
2. 双击 install-service.cmd。
3. 首次安装时粘贴管理端生成的接入令牌，按回车；已有身份数据时脚本会直接升级。
4. Windows 提示管理员权限时点击“是”。
5. 等待提示“安装成功”。

安装完成后 Agent 会作为 Windows 服务在后台运行，不需要保持任何命令行窗口。断线后会自动重连，服务日志写入 C:\ProgramData\AnQiShenAgent\agent.log，当前用户会话的活动采集日志写入 C:\ProgramData\AnQiShenAgent\activity-helper.log。

三、检查运行状态
以管理员身份打开 PowerShell，执行：
Get-Service AnQiShenAgent

状态为 Running 即安装成功。

四、卸载
双击 uninstall-service.cmd，并允许管理员权限。

五、目录说明
anqishen-agent.exe      Go Agent 主程序
install-service.cmd     一键安装并启动服务
uninstall-service.cmd   一键停止并卸载服务
README.txt              本说明文件

U盘管控说明
------------
Agent 会读取管理端下发的 U 盘策略，并通过 Windows USBSTOR 与 StorageDevicePolicies 注册表项执行“只读”或“禁止使用”。
Agent 服务需要以管理员或 LocalSystem 权限运行；策略切换后建议重新插拔 U 盘。
测试环境可设置 AGENT_USB_ENFORCEMENT=0 关闭真实注册表写入。

应用管控说明
------------
Agent 每 5 秒扫描一次运行进程，命中“应用黑名单”后会结束对应进程并回传拦截事件。
黑名单支持进程名称（如 Steam.exe）和完整路径；测试环境可设置 AGENT_APP_ENFORCEMENT=0 关闭真实进程结束。

网站控制说明
------------
网站黑名单通过 Windows hosts 文件中带专用标记的区段执行；策略移除后会清理该区段，不影响其他 hosts 记录。
修改 hosts 后 Agent 会尝试刷新 DNS 缓存。当前版本不支持网站白名单，且启用 DNS-over-HTTPS 的浏览器可能绕过 hosts 限制。

打印管控说明
------------
Agent 每 5 秒读取一次 Windows 打印队列。审计模式记录文档、打印机、页数和账号；禁止打印模式会尝试取消命中策略的打印任务。
打印队列读取依赖 Windows Print Spooler 服务；测试环境可设置 AGENT_PRINT_ENFORCEMENT=0 关闭真实任务取消。

文件操作审计说明
----------------
开启文件审计后，Agent 每 15 秒比对当前用户桌面、文档和下载目录，回传文件新增、修改和删除事件。
当前版本以审计为主，不做驱动级文件外发阻断；测试环境可通过 AGENT_FILE_AUDIT_DIRS 指定测试目录。

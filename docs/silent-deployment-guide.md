# 静默批量部署指南

## 适用场景

- 公司内部统一部署管理端 / 员工端
- 不想逐台电脑手动点“下一步”
- 有域环境或管理员可访问目标电脑

## 前置条件

- 当前操作账号在目标电脑上有管理员权限
- 目标电脑已开机、网络可达
- 已拿到最新安装包：
  - `安企神管理端-安装包-0.2.4.exe`
  - `安企神员工端-安装包-0.1.2.exe`

## 静默参数

electron-builder 的 NSIS 安装包支持：

- `/S`：静默安装，不弹界面
- `/D=安装目录`：指定安装目录，注意 `/D` 必须是最后一个参数

## 批量下发脚本

脚本位置：

```text
scripts/silent-deploy.ps1
```

先预览，不实际执行：

```powershell
powershell -ExecutionPolicy Bypass -File scripts/silent-deploy.ps1 `
  -Computers PC-001,PC-002,PC-003 `
  -AdminInstaller "C:\Users\27516\Desktop\安企神管理端-安装包-0.2.4.exe" `
  -EmployeeInstaller "C:\Users\27516\Desktop\安企神员工端-安装包-0.1.2.exe" `
  -InstallDir "C:\Program Files\AnQiShen" `
  -DryRun
```

确认无误后正式执行（去掉 `-DryRun`）：

```powershell
powershell -ExecutionPolicy Bypass -File scripts/silent-deploy.ps1 `
  -Computers PC-001,PC-002,PC-003 `
  -AdminInstaller "C:\Users\27516\Desktop\安企神管理端-安装包-0.2.4.exe" `
  -InstallDir "C:\Program Files\AnQiShen"
```

## 单台电脑手动静默安装

```cmd
"安企神管理端-安装包-0.2.4.exe" /S /D=C:\Program Files\AnQiShen
```

## 注意

- 脚本通过目标电脑的 `C$` 管理共享复制文件，需要管理员权限
- 如果目标电脑关闭了管理共享，需要改用 PsExec 或域推送
- 静默安装不会自动安装 Agent；员工端首次启动后仍需在“连接与 Agent 安装”里完成 Agent 接入
- 没有代码签名证书时，静默安装也可能被杀毒软件拦截，建议配合签名和白名单
# 安企神 Go Agent MVP

## 当前能力

- 兼容现有 Node Agent 身份文件 `identity.json`
- Agent 注册
- 30 秒心跳
- 硬件信息采集
- 10 秒前台活动采样
- 2 秒远程指令轮询
- 关机、重启、锁定计算机
- Windows 服务安装、启动、停止和卸载

## 构建

```powershell
cd E:\kjzs\kjzs-admin-console\agent-go
go build -o anqishen-agent.exe .
```

## 首次接入（推荐）

最简单的方式是在管理端点击“Agent 接入”，下载“一键安装脚本”，然后：

1. 双击脚本。
2. 在 Windows 管理员权限提示中点击“是”。
3. 等待提示“安装成功”。

安装成功后 Agent 会作为 Windows 服务在后台运行，不需要保留命令行窗口。

也可以直接双击本目录的 `install-service.cmd`，粘贴管理端生成的一次性令牌。

## 命令行接入

```powershell
.\anqishen-agent.exe --server http://127.0.0.1:8787 --enroll 一次性令牌 --data-dir C:\ProgramData\AnQiShenAgent
```

## 控制台运行

```powershell
.\anqishen-agent.exe --server http://127.0.0.1:8787 --data-dir C:\ProgramData\AnQiShenAgent
```

## 单次验证

```powershell
.\anqishen-agent.exe --server http://127.0.0.1:8787 --data-dir C:\ProgramData\AnQiShenAgent --once
```

## Windows 服务

需要以管理员身份运行 PowerShell：

```powershell
.\anqishen-agent.exe service install --server http://127.0.0.1:8787 --enroll 一次性令牌 --data-dir C:\ProgramData\AnQiShenAgent
.\anqishen-agent.exe service start
.\anqishen-agent.exe service stop
.\anqishen-agent.exe service uninstall
```

安装后服务名称为 `AnQiShenAgent`。

## 当前限制

- 安装包尚未制作。
- 自动升级尚未接入。
- Token 轮换与远程吊销尚未接入。
- 远程解锁仍受 Windows 安全机制限制。

# 安企神终端 Agent MVP

## 首次接入（推荐）

在管理后台选择一个具体部门，点击“Agent 接入”，下载“一键启动脚本”，然后直接双击运行。脚本会自动检查 Node.js 并使用完整路径启动 Agent，无需手动进入目录。

## 高级方式

也可以在项目根目录执行一次性命令：

```powershell
node agent/agent.js --server http://127.0.0.1:8787 --enroll <一次性令牌>
```

首次注册成功后，设备凭证会保存到：

```text
C:\Users\<用户名>\.anqishen-agent\identity.json
```

## 常驻运行

```powershell
node agent/agent.js --server http://127.0.0.1:8787
```

默认每 30 秒发送心跳，每 5 分钟更新一次硬件清单。

## 单次验证

```powershell
node agent/agent.js --server http://127.0.0.1:8787 --once
```

## 采集范围

- 主机名、操作系统、架构
- CPU、内存、磁盘
- 本地 IPv4 地址和 MAC 地址
- 开机时间、Agent 版本
- Windows 已安装软件清单

当前是 Node.js MVP，后续可替换为 Go 单文件客户端。

## 活动采集

Windows 环境下 Agent 每 10 秒采集当前前台应用、窗口标题和空闲时间，相同应用会聚合为活动段后上报。

```powershell
node agent/agent.js --server http://127.0.0.1:8787 --once
```

## 硬件信息说明

Windows 环境下默认采集准确的系统名称、制造商、电脑型号、CPU 核心数、内存、物理磁盘、显卡、主板、音频和 USB 外设信息。

硬件信息会缓存 5 分钟，并在每次硬件清单上报时更新。首次采集可能较慢，但不会每个心跳都重复执行 WMI 查询。

未采集到的字段会显示“暂未采集”，不会使用模拟值。


## 远程指令

Agent 会随心跳周期领取管理端下发的远程指令，并回传执行结果。

当前支持：

- 关机（延迟 5 秒）
- 重启（延迟 5 秒）
- 锁定计算机
- 解锁计算机（受 Windows 安全机制限制，当前会返回不支持）

自动化测试可使用模拟模式，避免真正关机或锁定电脑：

```powershell
node agent/agent.js --server http://127.0.0.1:8787 --once --command-simulation
```

# 桌面应用代码签名方案

## 为什么要签名

当前安装包没有代码签名，会出现：

- 安装时提示“未知发布者”
- Windows SmartScreen 可能拦截
- 部分杀毒软件对 Agent 的录屏、远程控制能力误报

代码签名可以解决以上问题。

## 方案一：购买正式代码签名证书（推荐正式对外发布）

可选类型：

- OV 代码签名证书：价格较低，需要积累 SmartScreen 信誉
- EV 代码签名证书：价格较高，通常可立即获得较高信誉

常见颁发机构：DigiCert、Sectigo、GlobalSign，阿里云/腾讯云也有代售。

拿到证书后一般是 `.pfx` 文件 + 密码。

## 方案二：内部自签名证书（仅限公司内部电脑）

适合内部统一部署：

1. 用脚本生成自签名证书
2. 通过组策略把 `.cer` 导入到“受信任的根证书颁发机构”和“受信任的发布者”
3. 公司电脑不再提示“未知发布者”

脚本：

```powershell
powershell -ExecutionPolicy Bypass -File scripts/create-self-signed-cert.ps1
```

注意：自签名证书只对公司内部已信任的电脑有效，对外分发仍会提示“未知发布者”。

## 用证书构建安装包

electron-builder 支持直接读取环境变量：

```powershell
$env:CSC_LINK = "E:\kjzs\cert\kjzs.pfx"
$env:CSC_KEY_PASSWORD = "证书密码"
```

然后执行：

```powershell
npm run desktop:build
npm run employee:build
```

也可以用统一脚本：

```powershell
powershell -ExecutionPolicy Bypass -File scripts/build-signed-desktop.ps1 -CertificatePath E:\kjzs\cert\kjzs.pfx -CertificatePassword 证书密码 -Target both
```

产物会自动签名：主程序 exe、安装包 exe、卸载程序 exe。

## Agent 签名

Agent 是 Go 程序，不会被 electron-builder 自动签名，需要用 Windows SDK 的 `signtool`：

```powershell
signtool sign /f "E:\kjzs\cert\kjzs.pfx" /p "证书密码" /tr http://timestamp.digicert.com /td sha256 /fd sha256 agent-go\anqishen-agent.exe
```

签名后再重新打包 Agent zip：

```powershell
npm run package:agent-go
```

## 验证签名

```powershell
signtool verify /pa /v "apps\admin-desktop\release\AnQiShenAdmin-Setup-0.2.2.exe"
```

## 建议

- 对外正式发布：购买 OV 或 EV 证书
- 公司内部部署：自签名证书 + 组策略信任 + 杀毒白名单
- 每次升级都要重新签名，建议把签名步骤写进发布脚本
## 本次代码签名收尾结果

已生成内部自签名代码签名证书：

- 证书主题：`CN=KJZS Software`
- 指纹（SHA1）：`1B482E09E716A273C1B46C48C0F3A73431C2FA11`
- 有效期：2026-12-09 至 2029-12-09
- PFX：`E:\kjzs\cert\kjzs-selfsigned.pfx`
- CER：`E:\kjzs\cert\kjzs-selfsigned.cer`

已使用该证书完成签名打包，产物全部验证为 `Valid`：

- `AnQiShenAdmin.exe`
- `anqishen-agent.exe`
- `ffmpeg.exe`
- `AnQiShenAdmin-Setup-0.2.7.exe`

时间戳服务器：`http://timestamp.sectigo.com`
时间戳颁发者：DigiCert SHA256 RSA4096 Timestamp Responder 2026

证书信任安装脚本：

```powershell
# 当前用户（测试用）
powershell -ExecutionPolicy Bypass -File scripts/install-trusted-cert.ps1 `
  -CertificatePath E:\kjzs\cert\kjzs-selfsigned.cer `
  -Scope CurrentUser

# 本机所有用户（需要管理员）
powershell -ExecutionPolicy Bypass -File scripts/install-trusted-cert.ps1 `
  -CertificatePath E:\kjzs\cert\kjzs-selfsigned.cer `
  -Scope LocalMachine
```

说明：

- 自签名证书只对已导入信任库的电脑有效
- 对外正式发布仍建议购买 OV/EV 代码签名证书
- 如果换成正式证书，只需把 `CSC_LINK` 和 `CSC_KEY_PASSWORD` 指向正式 PFX 即可，其他流程不变

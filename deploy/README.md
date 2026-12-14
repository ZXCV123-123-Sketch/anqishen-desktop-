# 安企神服务器部署

适用于 Ubuntu 24.04 云服务器。

## 一、先准备

服务器需要：

- Ubuntu 24.04
- 可以联网
- 如果使用域名 HTTPS，需要域名 A 记录指向服务器公网 IP
- 安全组放行端口：80、443，临时测试可放行 8787

## 二、第一次部署

把项目上传到服务器后执行：

```bash
sudo bash deploy/install-ubuntu.sh
```

第一次执行会自动：

1. 检查并安装 Docker
2. 生成 `.env`
3. 创建数据目录
4. 提示你修改配置

然后编辑：

```bash
nano .env
```

至少要修改：

```text
DOMAIN=你的域名
AGENT_SERVER_URL=http://服务器公网IP:8787
AI_ANALYSIS_BASE_URL=模型接口地址
AI_ANALYSIS_API_KEY=模型密钥
AI_ANALYSIS_MODEL=模型名称
```

再次执行：

```bash
sudo bash deploy/install-ubuntu.sh
```

浏览器访问：

```text
http://服务器公网IP:8787
```

## 三、启用域名和 HTTPS

确认域名 A 记录已指向服务器后：

```bash
sudo bash deploy/enable-https.sh
```

然后访问：

```text
https://你的域名
```

并把 `.env` 中的：

```text
AGENT_SERVER_URL=http://服务器公网IP:8787
```

改成：

```text
AGENT_SERVER_URL=https://你的域名
```

再重新执行：

```bash
sudo bash deploy/install-ubuntu.sh
sudo bash deploy/enable-https.sh
```

## 四、更新版本

拉取新代码后执行：

```bash
sudo bash deploy/install-ubuntu.sh
sudo docker compose -f deploy/docker-compose.yml --env-file .env up -d --build
```

## 五、备份

执行：

```bash
sudo bash deploy/backup.sh
```

备份内容：

- `server/data`：数据库和上传数据
- `user-data`：更新包、Agent 包和录屏资源

建议后续再加定时备份。

## 六、数据目录

```text
server/data                         数据库和运行数据
user-data/admin-desktop-updates     桌面端更新包
user-data/employee-desktop-updates  员工端更新包
user-data/agent-dist                Agent 安装包
backups                             备份目录
```

## 七、注意

- `.env` 包含 AI Key 和服务器配置，不能提交 Git。
- 不要把 `server/data`、`user-data`、`backups` 提交 Git。
- 正式使用建议关闭 8787 公网访问，只保留 80/443，通过域名 HTTPS 访问。
- 当前暂未接入 OSS，录屏和截图先存服务器；后续再迁移 OSS。
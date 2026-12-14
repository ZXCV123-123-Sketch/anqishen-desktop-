#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

if ! command -v docker >/dev/null 2>&1; then
  echo "Docker 未安装，正在使用官方脚本安装..."
  curl -fsSL https://get.docker.com | sh
fi

if ! docker compose version >/dev/null 2>&1; then
  echo "Docker Compose 不可用，请先安装 docker-compose-plugin。"
  exit 1
fi

systemctl enable --now docker

if [ ! -f "$ROOT/.env" ]; then
  cp "$ROOT/deploy/.env.example" "$ROOT/.env"
  echo "已生成 .env，请先编辑域名、管理端地址和 AI 配置。"
  echo "编辑完成后重新运行：sudo bash deploy/install-ubuntu.sh"
  exit 0
fi

mkdir -p "$ROOT/server/data"
mkdir -p "$ROOT/user-data/admin-desktop-updates"
mkdir -p "$ROOT/user-data/employee-desktop-updates"
mkdir -p "$ROOT/user-data/agent-dist"

docker compose -f deploy/docker-compose.yml --env-file .env up -d --build app
echo "部署完成。当前只启动 HTTP 端口，默认 http://服务器IP:8787"
echo "配置域名后执行：sudo bash deploy/enable-https.sh"
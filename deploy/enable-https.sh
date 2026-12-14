#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

if [ ! -f "$ROOT/.env" ]; then
  echo "缺少 .env，请先运行 deploy/install-ubuntu.sh"
  exit 1
fi

docker compose --profile https -f deploy/docker-compose.yml --env-file .env up -d --build
echo "HTTPS 配置已启动。确认 DNS A 记录已指向本服务器。"
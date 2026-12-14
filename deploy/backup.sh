#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
STAMP="$(date +%Y%m%d-%H%M%S)"
TARGET="$ROOT/backups/$STAMP"
mkdir -p "$TARGET/data" "$TARGET/updates"

if [ -d "$ROOT/server/data" ]; then
  cp -a "$ROOT/server/data/." "$TARGET/data/"
fi
if [ -d "$ROOT/user-data" ]; then
  cp -a "$ROOT/user-data/." "$TARGET/updates/"
fi
echo "备份完成：$TARGET"
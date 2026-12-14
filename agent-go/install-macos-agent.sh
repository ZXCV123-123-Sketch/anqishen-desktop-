#!/bin/bash
set -euo pipefail

DIR="$(cd "$(dirname "$0")" && pwd)"
BINARY="$DIR/anqishen-agent"
SERVER="${1:-${AQS_SERVER:-http://127.0.0.1:8787}}"
TOKEN="${2:-${AQS_ENROLL_TOKEN:-}}"
DATA_DIR="${AQS_DATA_DIR:-$HOME/Library/Application Support/AnQiShenAgent}"

if [[ ! -x "$BINARY" ]]; then
  chmod +x "$BINARY"
fi
if [[ -z "$TOKEN" ]]; then
  echo "Usage: ./install-macos-agent.sh <server-url> <enrollment-token>"
  echo "Or set AQS_SERVER and AQS_ENROLL_TOKEN."
  exit 1
fi
mkdir -p "$DATA_DIR"
"$BINARY" service install --server "$SERVER" --enroll "$TOKEN" --data-dir "$DATA_DIR"
"$BINARY" service start --server "$SERVER" --data-dir "$DATA_DIR"
echo "AnQiShen Agent installed. Data directory: $DATA_DIR"
echo "Grant Accessibility permission to AnQiShen Agent in System Settings > Privacy & Security > Accessibility."

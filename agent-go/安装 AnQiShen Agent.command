#!/bin/bash
set -euo pipefail

DIR="$(cd "$(dirname "$0")" && pwd)"
BINARY="$DIR/anqishen-agent"
DATA_DIR="${AQS_DATA_DIR:-$HOME/Library/Application Support/AnQiShenAgent}"
SERVER="${1:-${AQS_SERVER:-}}"
TOKEN="${2:-${AQS_ENROLL_TOKEN:-}}"

# 管理员可以提前把 install-config.sh 放进安装包。这样员工只需要双击。
if [[ -f "$DIR/install-config.sh" ]]; then
  # shellcheck disable=SC1091
  source "$DIR/install-config.sh"
  SERVER="${AQS_SERVER:-$SERVER}"
  TOKEN="${AQS_ENROLL_TOKEN:-$TOKEN}"
fi

dialog() {
  osascript     -e 'on run argv'     -e 'display dialog (item 1 of argv) buttons {"继续"} default button "继续" with title "安企神 Agent 安装" with icon note'     -e 'end run' "$1" >/dev/null 2>&1 || true
}

ask_text() {
  local prompt="$1"
  local default_value="${2:-}"
  osascript     -e 'on run argv'     -e 'set result to display dialog (item 1 of argv) default answer (item 2 of argv) buttons {"取消", "继续"} default button "继续" with title "安企神 Agent 安装"'     -e 'return text returned of result'     -e 'end run' "$prompt" "$default_value" 2>/dev/null || true
}

pause_and_exit() {
  local code="${1:-1}"
  echo
  echo "按回车键关闭窗口..."
  read -r _ || true
  exit "$code"
}

fail() {
  echo
  echo "安装失败：$1"
  dialog "安装失败：$1"
  pause_and_exit 1
}

if [[ "$(uname -s)" != "Darwin" ]]; then
  fail "这个安装脚本只能在 macOS 上运行。"
fi

if [[ ! -f "$BINARY" ]]; then
  fail "没有找到 anqishen-agent，请先完整解压安装包，不要把文件单独拖出来。"
fi

chmod +x "$BINARY" 2>/dev/null || true

if curl -fsS "http://127.0.0.1:17688/identity" >/dev/null 2>&1; then
  dialog "本机 AnQiShen Agent 已经在运行。接下来只需要授予辅助功能和屏幕录制权限。"
  open "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility" || true
  open "x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture" || true
  pause_and_exit 0
fi

mkdir -p "$DATA_DIR"

dialog "即将安装安企神 Agent。安装过程中会打开权限设置页面，请按提示操作。"

if [[ -z "$SERVER" ]]; then
  SERVER="$(ask_text "请输入管理端地址，例如 http://192.168.2.163:8787" "http://192.168.2.163:8787")"
fi

if [[ -z "$SERVER" ]]; then
  fail "没有填写管理端地址。"
fi

if command -v curl >/dev/null 2>&1; then
  echo "正在检查管理端连接..."
  curl -fsS "${SERVER%/}/api/health" >/dev/null || fail "无法连接管理端，请检查地址、网络和服务器是否已启动。"
fi

if [[ -z "$TOKEN" ]]; then
  TOKEN="$(ask_text "请输入管理员给你的安装码（接入令牌）" "")"
fi

if [[ -z "$TOKEN" ]]; then
  fail "没有填写安装码。"
fi

echo "正在安装 Agent 服务..."
"$BINARY" service install --server "${SERVER%/}" --enroll "$TOKEN" --data-dir "$DATA_DIR"

echo "正在启动 Agent 服务..."
"$BINARY" service start --server "${SERVER%/}" --data-dir "$DATA_DIR"

dialog "安企神 Agent 安装完成。接下来请授予辅助功能和屏幕录制权限。"
open "x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility" || true
open "x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture" || true

echo
echo "安装完成。"
echo "如果系统设置没有自动打开，请手动打开：系统设置 -> 隐私与安全性 -> 辅助功能 / 屏幕录制"
pause_and_exit 0

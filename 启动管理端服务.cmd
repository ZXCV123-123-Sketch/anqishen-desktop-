@echo off
chcp 936 >nul
cd /d "%~dp0"

echo ============================================================
echo   恪尽职守 远程办公 - 管理端服务（网页 + 接口）
echo ============================================================
echo.
echo 这台电脑作为服务端。请保持本窗口打开。
echo 其他电脑用下面的地址访问，看到的界面和数据与本机完全一致：
echo.
powershell -NoProfile -Command "Get-NetIPConfiguration | Where-Object { $_.IPv4DefaultGateway -ne $null -and $_.IPv4Address.IPAddress -notlike '127.*' -and $_.IPv4Address.IPAddress -notlike '169.254.*' } | Select-Object InterfaceAlias, @{n='IPv4Address';e={$_.IPv4Address.IPAddress}} | Format-Table -AutoSize"
echo   访问格式：http://这台电脑的IP:8787/
echo.

if not exist "node_modules" (
  echo 首次运行，正在安装依赖，请稍候...
  call npm install
)

if not exist "dist\index.html" (
  echo 正在构建前端页面，请稍候...
  call npm run build
)

echo 正在检查服务是否已经启动...
powershell -NoProfile -Command "try { $r = Invoke-WebRequest -UseBasicParsing -Uri 'http://127.0.0.1:8787/api/health' -TimeoutSec 2; if ($r.StatusCode -eq 200) { exit 0 } else { exit 1 } } catch { exit 1 }"
if not errorlevel 1 (
  echo 服务已经在运行，正在打开管理端页面...
  start "" http://127.0.0.1:8787/
  echo.
  echo 可以关闭本窗口。服务会继续在后台运行。
  pause
  exit /b 0
)

echo 正在启动服务（端口 8787）...
start "远程办公-服务端" cmd /k "npm run start:api"
timeout /t 3 /nobreak >nul
start "" http://127.0.0.1:8787/
echo.
echo 服务已在新窗口中启动。请不要关闭“远程办公-服务端”窗口。
echo 本窗口可以关闭。
pause
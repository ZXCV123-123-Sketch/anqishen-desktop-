@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo 正在启动前端与数据接口...
start "" cmd /c "timeout /t 2 /nobreak >nul & start http://127.0.0.1:5173/"
call npm run dev
pause

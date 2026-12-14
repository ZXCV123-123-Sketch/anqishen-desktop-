@echo off
setlocal EnableExtensions
title AnQiShen Agent Installer

set "SERVER_URL=__SERVER_URL__"
set "AGENT_DIR=%~dp0"

if not exist "%AGENT_DIR%\install-service.cmd" (
  echo [ERROR] Agent installer files were not found.
  echo Please unzip the whole package and run this file from the extracted folder.
  pause
  exit /b 1
)

cd /d "%AGENT_DIR%"
echo.
echo Installing AnQiShen Agent...
echo Server URL: %SERVER_URL%
echo Paste the enrollment token from the administrator, then press Enter.
echo.
call install-service.cmd "" "%SERVER_URL%"
if errorlevel 1 (
  echo.
  echo Installation failed. Please take a screenshot and contact the administrator.
  pause
  exit /b 1
)
echo.
echo Installation completed. Agent is running in the background.
pause

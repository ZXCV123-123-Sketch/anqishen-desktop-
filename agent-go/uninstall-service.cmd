@echo off
setlocal EnableExtensions
title AnQiShen Agent Uninstaller

set "INSTALL_DIR=%ProgramFiles%\AnQiShenAgent"
set "AGENT_EXE=%INSTALL_DIR%\anqishen-agent.exe"
if not exist "%AGENT_EXE%" set "AGENT_EXE=%~dp0anqishen-agent.exe"

net session >nul 2>&1
if not "%errorlevel%"=="0" (
  echo Requesting administrator permission...
  powershell -NoProfile -ExecutionPolicy Bypass -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b
)

if not exist "%AGENT_EXE%" (
  echo [ERROR] anqishen-agent.exe was not found.
  pause
  exit /b 1
)

echo Stopping AnQiShen Agent service...
"%AGENT_EXE%" service stop >nul 2>&1
timeout /t 2 /nobreak >nul

echo Uninstalling service...
"%AGENT_EXE%" service uninstall
if errorlevel 1 sc.exe delete AnQiShenAgent >nul 2>&1

echo Removing program files...
rmdir /s /q "%INSTALL_DIR%" >nul 2>&1

echo.
echo Uninstall completed.
echo Identity data remains in C:\ProgramData\AnQiShenAgent.
timeout /t 5 >nul
exit /b 0

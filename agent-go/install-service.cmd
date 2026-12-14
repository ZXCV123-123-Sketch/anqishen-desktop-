@echo off
setlocal EnableExtensions
title AnQiShen Agent Installer

cd /d "%~dp0"
set "SOURCE_EXE=%~dp0anqishen-agent.exe"
set "INSTALL_DIR=%ProgramFiles%\AnQiShenAgent"
set "AGENT_EXE=%INSTALL_DIR%\anqishen-agent.exe"
set "DATA_DIR=C:\ProgramData\AnQiShenAgent"
set "TOKEN=%~1"
if not defined TOKEN if defined ANQISHEN_AGENT_TOKEN set "TOKEN=%ANQISHEN_AGENT_TOKEN%"
set "SERVER=%~2"
if not defined SERVER if defined ANQISHEN_AGENT_SERVER set "SERVER=%ANQISHEN_AGENT_SERVER%"
if "%SERVER%"=="" set "SERVER=http://192.168.2.163:8787"

if "%TOKEN%"=="" if not exist "%DATA_DIR%\identity.json" if not exist "%USERPROFILE%\.anqishen-agent\identity.json" (
  echo.
  echo Paste the Agent enrollment token from the admin console and press Enter:
  set /p "TOKEN="
)


if "%SERVER%"=="" (
  echo.
  echo Enter the admin console address that this computer can reach.
  echo Example: http://192.168.2.163:8787
  set /p "SERVER="
)
if "%SERVER%"=="" (
  echo [ERROR] Admin console address is required. Check the LAN installation page on the admin computer.
  pause
  exit /b 1
)

if "%TOKEN%"=="" if not exist "%DATA_DIR%\identity.json" if not exist "%USERPROFILE%\.anqishen-agent\identity.json" (
  echo [ERROR] Enrollment token is required.
  pause
  exit /b 1
)

net session >nul 2>&1
if not "%errorlevel%"=="0" (
  echo Requesting administrator permission...
  set "ANQISHEN_AGENT_TOKEN=%TOKEN%"
  set "ANQISHEN_AGENT_SERVER=%SERVER%"
  powershell -NoProfile -ExecutionPolicy Bypass -Command "Start-Process -FilePath '%~f0' -Verb RunAs"
  exit /b
)

if not exist "%SOURCE_EXE%" (
  echo [ERROR] anqishen-agent.exe was not found:
  echo %SOURCE_EXE%
  pause
  exit /b 1
)

set "SOURCE_IDENTITY=%USERPROFILE%\.anqishen-agent\identity.json"
if exist "%SOURCE_IDENTITY%" if not exist "%DATA_DIR%\identity.json" (
  mkdir "%DATA_DIR%" >nul 2>&1
  copy /Y "%SOURCE_IDENTITY%" "%DATA_DIR%\identity.json" >nul
)

echo Stopping old service...
if exist "%AGENT_EXE%" "%AGENT_EXE%" service stop >nul 2>&1
sc.exe stop AnQiShenAgent >nul 2>&1

timeout /t 3 /nobreak >nul
sc.exe delete AnQiShenAgent >nul 2>&1
taskkill /F /IM anqishen-agent.exe >nul 2>&1
timeout /t 2 /nobreak >nul

echo Copying Agent files...
mkdir "%INSTALL_DIR%" >nul 2>&1
copy /Y "%SOURCE_EXE%" "%AGENT_EXE%" >nul
if errorlevel 1 goto failed
copy /Y "%~dp0uninstall-service.cmd" "%INSTALL_DIR%\uninstall-service.cmd" >nul

echo Installing AnQiShen Agent service...
if defined TOKEN (
  "%AGENT_EXE%" service install --server "%SERVER%" --enroll "%TOKEN%" --data-dir "%DATA_DIR%"
) else (
  "%AGENT_EXE%" service install --server "%SERVER%" --data-dir "%DATA_DIR%"
)
if errorlevel 1 goto failed

echo Configuring automatic startup and crash recovery...
sc.exe config AnQiShenAgent start= auto >nul
sc.exe failure AnQiShenAgent reset= 86400 actions= restart/5000/restart/10000/restart/30000 >nul

echo Starting service...
"%AGENT_EXE%" service start
if errorlevel 1 goto failed

timeout /t 3 /nobreak >nul
sc query AnQiShenAgent | findstr /I "RUNNING" >nul
if errorlevel 1 goto failed
sc.exe qc AnQiShenAgent | findstr /I "%AGENT_EXE%" >nul
if errorlevel 1 goto failed

echo.
echo Installation completed. The Agent is running in the background.
echo Install directory: %INSTALL_DIR%
echo Log file: %DATA_DIR%\agent.log
echo You may close this window.
pause
exit /b 0

:failed
echo.
echo [ERROR] Agent installation or startup failed.
echo Check %DATA_DIR%\agent.log and Windows Event Viewer.
echo If the old service is stuck in START_PENDING, restart Windows and run this script again.
pause
exit /b 1

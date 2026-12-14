import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const packageDirectory = path.resolve(__dirname, '../agent-go/dist')
export const LAN_PLATFORMS = {
  'windows-amd64': /^anqishen-agent-windows-amd64-(.+)\.zip$/,
  'darwin-amd64': /^anqishen-agent-darwin-amd64-(.+)\.zip$/,
  'darwin-arm64': /^anqishen-agent-darwin-arm64-(.+)\.zip$/,
}

export const getLatestLanPackage = (platform) => {
  const pattern = LAN_PLATFORMS[platform]
  if (!pattern || !fs.existsSync(packageDirectory)) return null
  const filename = fs.readdirSync(packageDirectory).filter((name) => pattern.test(name)).sort().at(-1)
  if (!filename) return null
  const packagePath = path.join(packageDirectory, filename)
  const stats = fs.statSync(packagePath)
  return {
    platform,
    path: packagePath,
    filename,
    version: filename.match(pattern)?.[1] || '',
    size: stats.size,
    modifiedAt: stats.mtime.toISOString(),
    sha256: crypto.createHash('sha256').update(fs.readFileSync(packagePath)).digest('hex').toUpperCase(),
  }
}

export const listLanPackages = () => Object.keys(LAN_PLATFORMS).map((platform) => getLatestLanPackage(platform)).filter(Boolean)

const VIRTUAL_INTERFACE_PATTERN = /(loopback|hyper-v|vethernet|vmware|virtualbox|vbox|wsl|wi-fi direct|microsoft wi-fi|hosted network|mobile hotspot|本地连接\s*\*|bluetooth|蓝牙|pseudo|kernel debug|wan miniport|tap|tun|npcap|teredo|isatap|vpn|wireguard|zerotier|tailscale)/i
const NON_ROUTABLE_IPV4_PATTERN = /^(127\.|169\.254\.|0\.|255\.|192\.168\.137\.)/

export const getLanServerAddresses = (request) => {
  const port = request.socket?.localPort || 8787
  const addresses = []
  const configured = String(process.env.AGENT_SERVER_URL || '').trim()
  if (configured) addresses.push(configured.replace(/\/$/, ''))
  const requestHost = String(request.headers?.host || '').split(':')[0].trim()
  if (requestHost && !/^(localhost|127\.0\.0\.1)$/i.test(requestHost) && !NON_ROUTABLE_IPV4_PATTERN.test(requestHost)) addresses.push(`http://${requestHost}:${port}`)
  const physical = []
  const virtual = []
  for (const [name, items] of Object.entries(os.networkInterfaces())) {
    const isVirtual = VIRTUAL_INTERFACE_PATTERN.test(name)
    for (const item of items || []) {
      if (!item || item.family !== 'IPv4' || item.internal) continue
      if (NON_ROUTABLE_IPV4_PATTERN.test(item.address)) continue
      const url = `http://${item.address}:${port}`
      if (isVirtual) virtual.push(url)
      else physical.push(url)
    }
  }
  addresses.push(...physical)
  if (!physical.length) addresses.push(...virtual)
  addresses.push(`http://127.0.0.1:${port}`)
  return [...new Set(addresses)]
}

export const createLanInstallationScript = ({ platform, serverUrl, token, packageInfo }) => {
  const baseUrl = String(serverUrl || '').replace(/\/$/, '')
  const downloadUrl = `${baseUrl}/api/lan-installation/packages/${platform}/download?token=${encodeURIComponent(token)}`
  if (platform === 'windows-amd64') {
    return [
      '@echo off',
      'chcp 65001 >nul',
      'setlocal EnableExtensions',
      'title AnQiShen Agent One-Click Installer',
      `set "SERVER=${serverUrl}"`,
      `set "TOKEN=${token}"`,
      'set "WORK=%TEMP%\\AnQiShenAgentInstall"',
      '',
      'net session >nul 2>&1',
      'if not "%errorlevel%"=="0" (',
      '  echo Requesting administrator permission...',
      '  powershell -NoProfile -Command "Start-Process -FilePath \'%~f0\' -Verb RunAs"',
      '  exit /b',
      ')',
      '',
      'echo ============================================================',
      'echo   AnQiShen Agent - One-Click Installer',
      'echo ============================================================',
      'echo.',
      'echo Server: %SERVER%',
      'echo This window will download, install and start the Agent automatically.',
      'echo Please do NOT close this window.',
      'echo.',
      'rmdir /S /Q "%WORK%" >nul 2>&1',
      'mkdir "%WORK%" >nul 2>&1',
      '',
      'echo [1/4] Downloading Agent package...',
      `powershell -NoProfile -ExecutionPolicy Bypass -Command "$ProgressPreference=\'SilentlyContinue\'; try { Invoke-WebRequest -UseBasicParsing -Uri \'${downloadUrl}\' -OutFile \'%WORK%\\agent.zip\'; exit 0 } catch { Write-Host $_.Exception.Message; exit 1 }"`,
      'if errorlevel 1 goto failed',
      '',
      'echo [2/4] Checking file integrity...',
      `powershell -NoProfile -Command "if ((Get-FileHash -LiteralPath \'%WORK%\\agent.zip\' -Algorithm SHA256).Hash -ne \'${packageInfo.sha256}\') { exit 1 }"`,
      'if errorlevel 1 goto failed',
      '',
      'echo [3/4] Extracting package...',
      `powershell -NoProfile -ExecutionPolicy Bypass -Command "try { Expand-Archive -LiteralPath \'%WORK%\\agent.zip\' -DestinationPath \'%WORK%\' -Force; exit 0 } catch { Write-Host $_.Exception.Message; exit 1 }"`,
      'if errorlevel 1 goto failed',
      'if not exist "%WORK%\\install-service.cmd" goto failed',
      '',
      'echo [4/4] Installing and starting Agent service...',
      'call "%WORK%\\install-service.cmd" "%TOKEN%" "%SERVER%"',
      'if errorlevel 1 goto failed',
      '',
      'echo.',
      'echo SUCCESS: Agent is installed and running.',
      'echo You can close this window now.',
      'pause',
      'exit /b 0',
      '',
      ':failed',
      'echo.',
      'echo FAILED: Installation did not finish.',
      'echo Please check the LAN connection and run this script again.',
      'pause',
      'exit /b 1',
      ''
    ].join('\r\n')
  }
  return `#!/bin/bash\nset -euo pipefail\nSERVER="${serverUrl}"\nTOKEN="${token}"\nWORK="$(mktemp -d /tmp/anqishen-agent.XXXXXX)"\necho "Downloading AnQiShen Agent ${packageInfo.version}..."\ncurl -fL "${downloadUrl}" -o "$WORK/agent.zip"\nunzip -q "$WORK/agent.zip" -d "$WORK"\nchmod +x "$WORK/install-macos-agent.sh"\n"$WORK/install-macos-agent.sh" "$SERVER" "$TOKEN"\n`
}

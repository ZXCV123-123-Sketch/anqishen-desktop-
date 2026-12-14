[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8
Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
using System.Text;

public static class AqsForeground {
    [DllImport("user32.dll")] private static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll", CharSet = CharSet.Unicode)] private static extern int GetWindowText(IntPtr hWnd, StringBuilder text, int count);
    [DllImport("user32.dll")] private static extern uint GetWindowThreadProcessId(IntPtr hWnd, out uint processId);
    [DllImport("user32.dll")] private static extern bool GetLastInputInfo(ref LASTINPUTINFO plii);

    [StructLayout(LayoutKind.Sequential)]
    private struct LASTINPUTINFO {
        public uint cbSize;
        public uint dwTime;
    }

    public static IntPtr Handle() { return GetForegroundWindow(); }

    public static string Title() {
        var builder = new StringBuilder(2048);
        GetWindowText(GetForegroundWindow(), builder, builder.Capacity);
        return builder.ToString();
    }

    public static uint ProcessId() {
        uint processId;
        GetWindowThreadProcessId(GetForegroundWindow(), out processId);
        return processId;
    }

    public static uint IdleMilliseconds() {
        var info = new LASTINPUTINFO();
        info.cbSize = (uint)Marshal.SizeOf(info);
        if (!GetLastInputInfo(ref info)) return 0;
        return unchecked((uint)Environment.TickCount - info.dwTime);
    }
}
"@

try {
  $processId = [AqsForeground]::ProcessId()
  $process = Get-Process -Id $processId -ErrorAction Stop
  $idleSeconds = [math]::Floor([AqsForeground]::IdleMilliseconds() / 1000)
  $title = [AqsForeground]::Title()
  [PSCustomObject]@{
    appName = $process.ProcessName
    processName = $process.ProcessName
    windowTitle = $title
    idleSeconds = [int]$idleSeconds
    active = ($idleSeconds -lt 120)
  } | ConvertTo-Json -Compress
} catch {
  [PSCustomObject]@{
    appName = 'Unknown'
    processName = $null
    windowTitle = $null
    idleSeconds = 0
    active = $true
    error = $_.Exception.Message
  } | ConvertTo-Json -Compress
}


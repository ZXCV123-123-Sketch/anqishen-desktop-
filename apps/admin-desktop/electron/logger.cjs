const fs = require("node:fs")
const path = require("node:path")

const MAX_LOG_SIZE = 5 * 1024 * 1024
let logDir = ""
let logFile = ""

const stringify = (value) => {
  if (typeof value === "string") return value
  if (value instanceof Error) return value.stack || value.message
  try { return JSON.stringify(value) } catch { return String(value) }
}

const write = (level, args) => {
  const line = `[${new Date().toISOString()}] [${level}] ${args.map(stringify).join(" ")}\n`
  try {
    if (!logFile) return
    if (fs.existsSync(logFile) && fs.statSync(logFile).size > MAX_LOG_SIZE) {
      const backup = logFile.replace(/\.log$/, ".1.log")
      try { fs.rmSync(backup, { force: true }) } catch {}
      try { fs.renameSync(logFile, backup) } catch {}
    }
    fs.appendFileSync(logFile, line, "utf8")
  } catch {}
}

const setupLogger = (userDataDir) => {
  logDir = path.join(userDataDir, "logs")
  fs.mkdirSync(logDir, { recursive: true })
  logFile = path.join(logDir, "app.log")
  const original = { log: console.log, warn: console.warn, error: console.error, info: console.info }
  console.log = (...args) => { write("INFO", args); original.log(...args) }
  console.info = (...args) => { write("INFO", args); original.info(...args) }
  console.warn = (...args) => { write("WARN", args); original.warn(...args) }
  console.error = (...args) => { write("ERROR", args); original.error(...args) }
  process.on("uncaughtException", (error) => write("FATAL", [error]))
  process.on("unhandledRejection", (reason) => write("FATAL", [reason]))
  write("INFO", ["logger started"])
  return { logDir, logFile }
}

const attachRendererLogging = (webContents) => {
  if (!webContents) return
  webContents.on("console-message", (...args) => {
    const detail = args[0] && typeof args[0] === "object" && "message" in args[0]
      ? args[0]
      : { message: args[2], line: args[3], sourceId: args[4] }
    write("RENDERER", [`${detail.message} (${detail.sourceId || ""}:${detail.line || ""})`])
  })
  webContents.on("render-process-gone", (event, details) => write("CRASH", [`renderer gone: ${stringify(details)}`]))
}

const exportLogs = (targetFile) => {
  try {
    if (!logFile) return false
    let content = ""
    const backup = logFile.replace(/\.log$/, ".1.log")
    if (fs.existsSync(backup)) content += `===== previous log =====\n${fs.readFileSync(backup, "utf8")}\n\n`
    if (fs.existsSync(logFile)) content += fs.readFileSync(logFile, "utf8")
    fs.writeFileSync(targetFile, content || "no log content", "utf8")
    return true
  } catch (error) {
    write("ERROR", [`export logs failed: ${error.message}`])
    return false
  }
}

module.exports = { setupLogger, attachRendererLogging, exportLogs }
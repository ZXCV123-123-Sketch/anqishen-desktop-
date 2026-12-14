const { contextBridge, ipcRenderer } = require("electron")

contextBridge.exposeInMainWorld("employeeApp", {
  platform: process.platform,
  versions: {
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node,
  },
  getConfig: () => ipcRenderer.invoke("employee:get-config"),
  getLoginConfig: () => ipcRenderer.invoke("employee:get-login-config"),
  login: (payload) => ipcRenderer.invoke("employee:login", payload),
  fetchLoginCaptcha: (serverUrl) => ipcRenderer.invoke("employee:login-captcha", serverUrl),
  applyServerUrl: (url) => ipcRenderer.invoke("employee:apply-server-url", url),
  getAgentStatus: () => ipcRenderer.invoke("employee:agent-status"),
  installAgent: (payload) => ipcRenderer.invoke("employee:install-agent", payload),
  startAgent: () => ipcRenderer.invoke("employee:start-agent"),
  retryConnection: () => ipcRenderer.invoke("employee:retry-connection"),
  openSetup: () => ipcRenderer.invoke("employee:open-setup"),
})


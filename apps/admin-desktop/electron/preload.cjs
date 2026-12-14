const { contextBridge, ipcRenderer } = require("electron")

contextBridge.exposeInMainWorld("desktopApp", {
  platform: process.platform,
  versions: {
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    node: process.versions.node,
  },
  getServerConfig: () => ipcRenderer.invoke("desktop:get-server-config"),
  applyServerUrl: (url) => ipcRenderer.invoke("desktop:apply-server-url", url),
  getConfig: () => ipcRenderer.invoke("desktop:get-config"),
  getAgentStatus: () => ipcRenderer.invoke("desktop:get-agent-status"),
  installAgent: (payload) => ipcRenderer.invoke("desktop:install-agent", payload),
  startAgent: () => ipcRenderer.invoke("desktop:start-agent"),
})
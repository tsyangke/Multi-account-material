const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("electronAPI", {
  platform: process.platform,
  setTheme: (isDark) => ipcRenderer.send("theme-changed", isDark),
});

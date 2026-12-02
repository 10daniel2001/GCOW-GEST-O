const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("brasa", Object.freeze({
  getAuthStatus: () => ipcRenderer.invoke("auth:status"),
  createAccount: (credentials) => ipcRenderer.invoke("auth:create-account", credentials),
  login: (credentials) => ipcRenderer.invoke("auth:login", credentials),
  loadData: () => ipcRenderer.invoke("app-data:read"),
  saveData: (data) => ipcRenderer.invoke("app-data:write", data),
  getOfficialCattle: () => ipcRenderer.invoke("market:fetch-official-cattle"),
  getOfficialSlaughter: () => ipcRenderer.invoke("market:fetch-official-slaughter")
}));

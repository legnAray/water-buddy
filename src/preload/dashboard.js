"use strict";

const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("waterBuddy", {
  getState: () => ipcRenderer.invoke("app:get-state"),
  saveConfig: (cfg) => ipcRenderer.invoke("app:save-config", cfg),
  logDrink: () => ipcRenderer.invoke("app:log-drink"),
  undoDrink: () => ipcRenderer.invoke("app:undo-drink"),
  snooze: () => ipcRenderer.invoke("app:snooze"),
  togglePause: () => ipcRenderer.invoke("app:toggle-pause"),
  testNotify: () => ipcRenderer.invoke("app:test-notify"),
  setPetEnabled: (enabled) => ipcRenderer.invoke("app:set-pet-enabled", enabled),
  setPetTheme: (themeId) => ipcRenderer.invoke("app:set-pet-theme", themeId),
  setAutostart: (enabled) => ipcRenderer.invoke("app:set-autostart", enabled),
  quitApp: () => ipcRenderer.invoke("app:quit"),
  onStateUpdate: (cb) => {
    const listener = (_ev, payload) => cb(payload);
    ipcRenderer.on("app:state-update", listener);
    return () => ipcRenderer.removeListener("app:state-update", listener);
  },
  onPlayChime: (cb) => {
    const listener = () => cb();
    ipcRenderer.on("app:play-chime", listener);
    return () => ipcRenderer.removeListener("app:play-chime", listener);
  },
  onFeedback: (cb) => {
    const listener = (_ev, payload) => cb(payload);
    ipcRenderer.on("app:feedback", listener);
    return () => ipcRenderer.removeListener("app:feedback", listener);
  },
});

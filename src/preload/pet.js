"use strict";

const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("petBridge", {
  getState: () => ipcRenderer.invoke("pet:get-state"),
  getWindowPos: () => ipcRenderer.invoke("pet:get-pos"),
  moveTo: (x, y) => ipcRenderer.send("pet:move", { x, y }),
  commitMove: (x, y) => ipcRenderer.send("pet:commit-move", { x, y }),
  logDrink: () => ipcRenderer.invoke("app:log-drink"),
  openContextMenu: () => ipcRenderer.send("pet:context-menu"),
  onUpdate: (cb) => {
    const listener = (_ev, payload) => cb(payload);
    ipcRenderer.on("pet:update", listener);
    return () => ipcRenderer.removeListener("pet:update", listener);
  },
  onSpeech: (cb) => {
    const listener = (_ev, payload) => cb(payload);
    ipcRenderer.on("pet:speech", listener);
    return () => ipcRenderer.removeListener("pet:speech", listener);
  },
  onBounce: (cb) => {
    const listener = () => cb();
    ipcRenderer.on("pet:bounce", listener);
    return () => ipcRenderer.removeListener("pet:bounce", listener);
  },
});

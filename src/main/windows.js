"use strict";

const path = require("path");
const { BrowserWindow, screen } = require("electron");
const { getThemeMeta } = require("../core/themes");

const PRELOAD_DIR = path.resolve(__dirname, "..", "preload");
const RENDERER_DIR = path.resolve(__dirname, "..", "renderer");

function clampPetPosition(pos, width, height) {
  const displays = screen.getAllDisplays();
  if (Array.isArray(pos) && pos.length === 2) {
    const [px, py] = pos;
    const match = screen.getDisplayMatching({ x: px, y: py, width, height });
    const wa = (match || screen.getPrimaryDisplay()).workArea;
    const x = Math.max(wa.x - 40, Math.min(wa.x + wa.width - width + 40, Math.round(px)));
    const y = Math.max(wa.y, Math.min(wa.y + wa.height - height + 20, Math.round(py)));
    return { x, y };
  }
  const wa = (displays[0] || screen.getPrimaryDisplay()).workArea;
  return {
    x: Math.max(wa.x, wa.x + wa.width - width - 24),
    y: Math.max(wa.y, wa.y + wa.height - height - 24),
  };
}

function createDashboardWindow({ iconPath, showOnReady, shouldHideOnClose }) {
  const win = new BrowserWindow({
    width: 530,
    height: 740,
    minWidth: 460,
    minHeight: 580,
    title: "水滴伴 WaterBuddy",
    icon: iconPath,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: "#f3f9fe",
    webPreferences: {
      preload: path.join(PRELOAD_DIR, "dashboard.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  win.setMenuBarVisibility(false);
  win.loadFile(path.join(RENDERER_DIR, "dashboard", "index.html"));

  win.once("ready-to-show", () => {
    if (showOnReady) {
      win.show();
    }
  });

  win.on("close", (ev) => {
    if (shouldHideOnClose()) {
      ev.preventDefault();
      win.hide();
    }
  });

  return win;
}

function createPetWindow({ themeId, initialPosition, visible }) {
  const meta = getThemeMeta(themeId);
  const { x, y } = clampPetPosition(initialPosition, meta.windowWidth, meta.windowHeight);

  const win = new BrowserWindow({
    width: meta.windowWidth,
    height: meta.windowHeight,
    x,
    y,
    title: "水滴伴桌宠",
    transparent: true,
    frame: false,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    hasShadow: false,
    focusable: false,
    show: false,
    backgroundColor: "#00000000",
    webPreferences: {
      preload: path.join(PRELOAD_DIR, "pet.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  win.setAlwaysOnTop(true, "floating");
  try {
    win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true });
  } catch {
    // Some Linux WMs ignore visibleOnFullScreen
  }

  win.loadFile(path.join(RENDERER_DIR, "pet", "index.html"));
  win.once("ready-to-show", () => {
    if (visible()) {
      win.showInactive();
    }
  });

  return win;
}

function resizePetWindowKeepingFeet(win, newThemeId) {
  if (!win || win.isDestroyed()) return;
  const meta = getThemeMeta(newThemeId);
  const [curX, curY] = win.getPosition();
  const [curW, curH] = win.getSize();
  if (curW === meta.windowWidth && curH === meta.windowHeight) return;
  const nextY = Math.max(0, curY + (curH - meta.windowHeight));
  const clamped = clampPetPosition([curX, nextY], meta.windowWidth, meta.windowHeight);
  win.setBounds({
    x: clamped.x,
    y: clamped.y,
    width: meta.windowWidth,
    height: meta.windowHeight,
  });
}

module.exports = {
  clampPetPosition,
  createDashboardWindow,
  createPetWindow,
  resizePetWindowKeepingFeet,
};

"use strict";

const { Menu, Tray, nativeImage } = require("electron");
const { PET_THEMES } = require("../core/themes");

class SystemTrayManager {
  constructor({ iconPath, actions }) {
    this._iconPath = iconPath;
    this._actions = actions;
    this._tray = null;
    this._lastKey = "";
  }

  start() {
    const raw = nativeImage.createFromPath(this._iconPath);
    const size = process.platform === "darwin" ? 18 : 24;
    const icon = raw.resize({ width: size, height: size, quality: "best" });

    this._tray = new Tray(icon);
    this._tray.setToolTip("水滴伴 WaterBuddy");

    if (process.platform !== "darwin") {
      this._tray.on("click", () => {
        if (this._actions.onShowWindow) this._actions.onShowWindow();
      });
    }
    return true;
  }

  destroy() {
    if (this._tray) {
      this._tray.destroy();
      this._tray = null;
    }
  }

  update(state) {
    if (!this._tray) return;
    const key = JSON.stringify(state);
    if (key === this._lastKey) return;
    this._lastKey = key;

    this._tray.setToolTip(`水滴伴 WaterBuddy\n${state.progressText}\n${state.countdownText}`);

    const themeSubmenu = PET_THEMES.map((t) => ({
      label: t.label,
      type: "radio",
      checked: state.petTheme === t.id,
      click: () => this._actions.onSelectPetTheme && this._actions.onSelectPetTheme(t.id),
    }));

    const template = [
      { label: `💧 ${state.progressText}`, enabled: false },
      { label: `⏰ ${state.countdownText}`, enabled: false },
      { type: "separator" },
      {
        label: `🥤 喝了一杯 (+${state.cupMl}ml)`,
        click: () => this._actions.onLogDrink && this._actions.onLogDrink(),
      },
      {
        label: "🔔 立即测试通知",
        click: () => this._actions.onTestNotify && this._actions.onTestNotify(),
      },
      {
        label: state.paused ? "▶ 恢复喝水提醒" : "⏸ 暂停喝水提醒",
        click: () => this._actions.onTogglePause && this._actions.onTogglePause(),
      },
      {
        label: state.petEnabled ? "🐾 隐藏桌面宠物" : "🐾 显示桌面宠物",
        click: () => this._actions.onTogglePet && this._actions.onTogglePet(),
      },
      {
        label: "🎨 桌宠形象",
        submenu: themeSubmenu,
      },
      { type: "separator" },
      {
        label: "⚙ 打开水滴伴设置",
        click: () => this._actions.onShowWindow && this._actions.onShowWindow(),
      },
      {
        label: "✕ 退出水滴伴",
        click: () => this._actions.onQuit && this._actions.onQuit(),
      },
    ];

    this._tray.setContextMenu(Menu.buildFromTemplate(template));
  }
}

module.exports = { SystemTrayManager };

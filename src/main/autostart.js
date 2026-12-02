"use strict";

const fs = require("fs");
const os = require("os");
const path = require("path");

function linuxAutostartPath() {
  const xdg = process.env.XDG_CONFIG_HOME || path.join(os.homedir(), ".config");
  return path.join(xdg, "autostart", "water-buddy.desktop");
}

function linuxExecCommand(app) {
  if (process.env.APPIMAGE) {
    return `"${process.env.APPIMAGE}" --minimized`;
  }
  if (app.isPackaged) {
    return `"${process.execPath}" --minimized`;
  }
  const runSh = path.resolve(__dirname, "..", "..", "run.sh");
  return `"${runSh}" --minimized`;
}

function getAutostartEnabled(app) {
  if (process.platform === "linux") {
    return fs.existsSync(linuxAutostartPath());
  }
  try {
    return Boolean(app.getLoginItemSettings().openAtLogin);
  } catch {
    return false;
  }
}

function setAutostartEnabled(app, enabled, iconPath) {
  const flag = Boolean(enabled);
  if (process.platform === "linux") {
    const target = linuxAutostartPath();
    if (!flag) {
      if (fs.existsSync(target)) {
        fs.unlinkSync(target);
      }
      return false;
    }
    fs.mkdirSync(path.dirname(target), { recursive: true });
    const entry = [
      "[Desktop Entry]",
      "Type=Application",
      "Version=1.0",
      "Name=WaterBuddy",
      "Name[zh_CN]=水滴伴",
      "Comment=Gentle hydration reminder with cute desktop pets",
      "Comment[zh_CN]=定时喝水提醒与可爱桌面宠物",
      `Exec=${linuxExecCommand(app)}`,
      `Icon=${iconPath}`,
      "Terminal=false",
      "Categories=Utility;",
      "X-GNOME-Autostart-enabled=true",
      "",
    ].join("\n");
    fs.writeFileSync(target, entry, "utf8");
    return true;
  }

  try {
    app.setLoginItemSettings({
      openAtLogin: flag,
      openAsHidden: true,
      args: ["--minimized"],
    });
    return Boolean(app.getLoginItemSettings().openAtLogin);
  } catch {
    return false;
  }
}

module.exports = {
  getAutostartEnabled,
  setAutostartEnabled,
};

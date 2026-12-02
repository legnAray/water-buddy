"use strict";

const { Notification, nativeImage } = require("electron");

class DesktopNotifier {
  constructor({ iconPath, onDrink, onSnooze, onOpenApp }) {
    this._icon = nativeImage.createFromPath(iconPath);
    this._onDrink = onDrink;
    this._onSnooze = onSnooze;
    this._onOpenApp = onOpenApp;
    this._activeNotification = null;
  }

  closeActive() {
    if (this._activeNotification) {
      try {
        this._activeNotification.close();
      } catch {
        // Ignore already-closed notifications
      }
      this._activeNotification = null;
    }
  }

  sendReminder(event, { urgency = "normal", useSystemSound = false } = {}) {
    if (!Notification.isSupported()) return false;
    this.closeActive();

    const body = event.scheduledLabel
      ? `${event.message}\n（${event.scheduledLabel}）`
      : event.message;

    const opts = {
      title: event.title || "💧 喝水时间到！",
      body,
      icon: this._icon,
      silent: !useSystemSound,
      urgency: ["low", "normal", "critical"].includes(urgency) ? urgency : "normal",
    };

    // macOS supports native action buttons in Notification Center
    if (process.platform === "darwin") {
      opts.actions = [
        { type: "button", text: `喝了一杯 (+${event.cupMl}ml)` },
        { type: "button", text: `稍后 (${event.snoozeMinutes}分钟)` },
      ];
    }

    const notif = new Notification(opts);
    this._activeNotification = notif;

    notif.on("click", () => {
      if (this._onOpenApp) this._onOpenApp();
    });

    notif.on("action", (_ev, index) => {
      if (index === 0 && this._onDrink) this._onDrink();
      else if (index === 1 && this._onSnooze) this._onSnooze();
    });

    notif.on("close", () => {
      if (this._activeNotification === notif) {
        this._activeNotification = null;
      }
    });

    notif.show();
    return true;
  }

  sendInfo(title, body) {
    if (!Notification.isSupported()) return false;
    const notif = new Notification({
      title,
      body,
      icon: this._icon,
      silent: true,
      urgency: "low",
    });
    notif.on("click", () => {
      if (this._onOpenApp) this._onOpenApp();
    });
    notif.show();
    return true;
  }
}

module.exports = { DesktopNotifier };

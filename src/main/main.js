"use strict";

const fs = require("fs");
const path = require("path");
const { app, ipcMain, Menu } = require("electron");

const { ConfigStore } = require("../core/config");
const { HydrationTracker, PetMood } = require("../core/state");
const { ReminderScheduler } = require("../core/scheduler");
const { PET_THEMES, VALID_PET_THEMES, getThemeMeta } = require("../core/themes");
const { getAutostartEnabled, setAutostartEnabled } = require("./autostart");
const { DesktopNotifier } = require("./notifier");
const { SystemTrayManager } = require("./tray");
const {
  createDashboardWindow,
  createPetWindow,
  resizePetWindowKeepingFeet,
} = require("./windows");

const APP_ID = "io.github.legnaray.waterbuddy";
const ASSETS_DIR = path.resolve(__dirname, "..", "..", "assets");
const APP_ICON_PATH = path.join(ASSETS_DIR, "icons", "water-buddy.png");
const TRAY_ICON_PATH = path.join(ASSETS_DIR, "icons", "water-buddy-tray.png");

// Enable crisp alpha transparency on Linux X11 compositors
if (process.platform === "linux") {
  app.commandLine.appendSwitch("enable-transparent-visuals");
}

if (process.platform === "win32") {
  app.setAppUserModelId(APP_ID);
}

function parseCliArgs(argv) {
  const args = argv.slice(1);
  const startMinimized = args.includes("--minimized");
  const forcePet = args.includes("--pet");
  const testNotify = args.includes("--test-notify");
  const selfTest = args.includes("--self-test");
  let theme = null;
  const idx = args.indexOf("--theme");
  if (idx >= 0 && args[idx + 1] && VALID_PET_THEMES.has(args[idx + 1])) {
    theme = args[idx + 1];
  }
  return { startMinimized, forcePet, testNotify, selfTest, theme };
}

const cli = parseCliArgs(process.argv);

// Ensure single instance across Windows / macOS / Linux (skip in isolated --self-test)
if (!cli.selfTest && !cli.testNotify) {
  const gotLock = app.requestSingleInstanceLock();
  if (!gotLock) {
    app.quit();
    process.exit(0);
  }
}

let isQuitting = false;
let configStore;
let config;
let tracker;
let scheduler;
let notifier;
let tray;
let dashboardWin = null;
let petWin = null;
let tickTimer = null;
let remindingTimer = null;
let isReminding = false;
let currentMood = PetMood.IDLE;

function getDataDir() {
  if (process.env.WATER_BUDDY_DATA_DIR) {
    return process.env.WATER_BUDDY_DATA_DIR;
  }
  return app.getPath("userData");
}

function formatTrayCountdown(snapshot) {
  if (snapshot.paused) return "下次提醒：已暂停";
  if (!snapshot.nextReminderAt) return "下次提醒：未配置";
  const secs = snapshot.secondsUntilNext || 0;
  let eta;
  if (secs < 60) {
    eta = "不到 1 分钟";
  } else {
    const mins = Math.ceil(secs / 60);
    const hours = Math.floor(mins / 60);
    const rem = mins % 60;
    eta = hours > 0 ? `约 ${hours} 小时 ${rem} 分钟` : `约 ${rem} 分钟`;
  }
  const hh = String(snapshot.nextReminderAt.getHours()).padStart(2, "0");
  const mm = String(snapshot.nextReminderAt.getMinutes()).padStart(2, "0");
  return `下次提醒：${eta} (${hh}:${mm})`;
}

function buildStatePayload(now = new Date()) {
  const snapshot = scheduler.snapshot(now);
  const todayMl = tracker.totalMlForDay(now);
  const cupsToday = tracker.cupsForDay(now);
  const streakDays = tracker.goalStreakDays(config.dailyGoalMl, now);
  const mood = tracker.computeMood(now, {
    dailyGoalMl: config.dailyGoalMl,
    paused: snapshot.paused,
    inQuietHours: snapshot.inQuietHours,
    isReminding,
    secondsUntilNext: snapshot.secondsUntilNext,
  });
  currentMood = mood;

  return {
    config,
    themes: PET_THEMES.map((t) => ({
      id: t.id,
      name: t.name,
      badge: t.badge,
      label: t.label,
      description: t.description,
      kind: t.kind,
    })),
    snapshot: {
      nextReminderAt: snapshot.nextReminderAt ? snapshot.nextReminderAt.toISOString() : null,
      secondsUntilNext: snapshot.secondsUntilNext,
      inQuietHours: snapshot.inQuietHours,
      paused: snapshot.paused,
      activeSource: snapshot.activeSource,
    },
    hydration: {
      todayMl,
      dailyGoalMl: config.dailyGoalMl,
      cupMl: config.cupMl,
      cupsToday,
      streakDays,
    },
    mood,
    platform: process.platform,
    version: app.getVersion(),
  };
}

function broadcastState(now = new Date()) {
  const payload = buildStatePayload(now);

  if (dashboardWin && !dashboardWin.isDestroyed()) {
    dashboardWin.webContents.send("app:state-update", payload);
  }
  if (petWin && !petWin.isDestroyed()) {
    petWin.webContents.send("pet:update", {
      theme: config.petTheme,
      mood: payload.mood,
      todayMl: payload.hydration.todayMl,
      dailyGoalMl: payload.hydration.dailyGoalMl,
    });
  }
  if (tray) {
    const rawSnap = scheduler.snapshot(now);
    const progressText = `今日饮水：${payload.hydration.todayMl} / ${config.dailyGoalMl} ml (${payload.hydration.cupsToday}杯)`;
    tray.update({
      progressText,
      countdownText: formatTrayCountdown(rawSnap),
      cupMl: config.cupMl,
      paused: rawSnap.paused,
      petEnabled: config.petEnabled,
      petTheme: config.petTheme,
    });
  }
  return payload;
}

function sendFeedback(message, isError = false) {
  if (dashboardWin && !dashboardWin.isDestroyed()) {
    dashboardWin.webContents.send("app:feedback", { message, isError });
  }
}

function sendPetSpeech(text, durationMs = 5500) {
  if (petWin && !petWin.isDestroyed() && config.petEnabled) {
    petWin.webContents.send("pet:speech", { text, durationMs });
  }
}

function showDashboard() {
  if (!dashboardWin || dashboardWin.isDestroyed()) {
    dashboardWin = createDashboardWindow({
      iconPath: APP_ICON_PATH,
      showOnReady: true,
      shouldHideOnClose: () => !isQuitting && config.minimizeToTray,
    });
    return;
  }
  if (dashboardWin.isMinimized()) dashboardWin.restore();
  dashboardWin.show();
  dashboardWin.focus();
}

function handleReminderDue(event) {
  isReminding = true;
  if (remindingTimer) clearTimeout(remindingTimer);
  remindingTimer = setTimeout(() => {
    isReminding = false;
    broadcastState();
  }, 90 * 1000);

  if (notifier) {
    notifier.sendReminder(event, {
      urgency: config.notificationUrgency,
      useSystemSound: false,
    });
  }

  if (config.soundEnabled && dashboardWin && !dashboardWin.isDestroyed()) {
    dashboardWin.webContents.send("app:play-chime");
  }

  const meta = getThemeMeta(config.petTheme);
  broadcastState();
  if (petWin && !petWin.isDestroyed() && config.petEnabled) {
    petWin.webContents.send("pet:bounce");
    sendPetSpeech(meta.dialogues.reminding, 12000);
  }
}

function logDrink(amountMl) {
  const now = new Date();
  const ml = Number.parseInt(amountMl || config.cupMl, 10) || config.cupMl;
  const prevTotal = tracker.totalMlForDay(now);
  tracker.logDrink(ml, now);
  const newTotal = tracker.totalMlForDay(now);
  const cups = tracker.cupsForDay(now);
  const reachedGoalNow = prevTotal < config.dailyGoalMl && newTotal >= config.dailyGoalMl;

  isReminding = false;
  if (remindingTimer) {
    clearTimeout(remindingTimer);
    remindingTimer = null;
  }
  scheduler.onWaterLogged(now);
  if (notifier) notifier.closeActive();

  const meta = getThemeMeta(config.petTheme);
  const payload = broadcastState(now);
  if (petWin && !petWin.isDestroyed() && config.petEnabled) {
    petWin.webContents.send("pet:bounce");
    sendPetSpeech(meta.dialogues.drink(ml), 4500);
  }
  if (reachedGoalNow && notifier) {
    notifier.sendInfo(
      "🎉 水滴伴 · 今日饮水目标达成！",
      `今天已经喝了 ${newTotal} ml（${cups} 杯），继续保持好习惯！`
    );
  }
  sendFeedback(`💧 已记录 +${ml}ml（今日 ${newTotal}/${config.dailyGoalMl} ml）`);
  return payload;
}

function undoDrink() {
  const now = new Date();
  const removed = tracker.undoLastDrink(now);
  const payload = broadcastState(now);
  if (removed) {
    sendFeedback(`已撤销一条 ${removed.amountMl}ml 记录`);
  }
  return payload;
}

function snoozeReminder() {
  const now = new Date();
  scheduler.snooze(config.snoozeMinutes, now);
  isReminding = false;
  if (notifier) notifier.closeActive();
  const meta = getThemeMeta(config.petTheme);
  sendPetSpeech(meta.dialogues.snooze(config.snoozeMinutes), 4000);
  sendFeedback(`⏰ 已推迟 ${config.snoozeMinutes} 分钟后提醒`);
  return broadcastState(now);
}

function togglePause() {
  const now = new Date();
  const nextPaused = !scheduler.paused;
  scheduler.setPaused(nextPaused, now);
  config.enabled = !nextPaused;
  config = configStore.save(config);
  return broadcastState(now);
}

function setPetEnabled(enabled) {
  config.petEnabled = Boolean(enabled);
  config = configStore.save(config);
  if (petWin && !petWin.isDestroyed()) {
    if (config.petEnabled) {
      petWin.showInactive();
      const meta = getThemeMeta(config.petTheme);
      sendPetSpeech(meta.dialogues.greeting, 5000);
    } else {
      petWin.hide();
    }
  }
  return broadcastState();
}

function setPetTheme(themeId, { autoShow = false } = {}) {
  if (!VALID_PET_THEMES.has(themeId)) return broadcastState();
  config.petTheme = themeId;
  if (autoShow && !config.petEnabled) {
    config.petEnabled = true;
  }
  config = configStore.save(config);
  if (petWin && !petWin.isDestroyed()) {
    resizePetWindowKeepingFeet(petWin, themeId);
    if (config.petEnabled) {
      if (!petWin.isVisible()) petWin.showInactive();
      petWin.webContents.send("pet:bounce");
      const meta = getThemeMeta(themeId);
      sendPetSpeech(meta.dialogues.greeting, 5000);
    }
  }
  const meta = getThemeMeta(themeId);
  sendFeedback(`✓ 桌宠形象已切换为：${meta.label}`);
  return broadcastState();
}

function setAutostart(enabled) {
  const actual = setAutostartEnabled(app, enabled, APP_ICON_PATH);
  config.autostart = actual;
  config = configStore.save(config);
  sendFeedback(actual ? "✓ 已开启开机自动启动" : "已关闭开机自动启动");
  return broadcastState();
}

function saveConfig(partial) {
  const merged = { ...config, ...partial };
  config = configStore.save(merged);
  scheduler.updateConfig(config);
  config.autostart = setAutostartEnabled(app, config.autostart, APP_ICON_PATH);
  config = configStore.save(config);

  if (petWin && !petWin.isDestroyed()) {
    resizePetWindowKeepingFeet(petWin, config.petTheme);
    if (config.petEnabled && !petWin.isVisible()) {
      petWin.showInactive();
    } else if (!config.petEnabled && petWin.isVisible()) {
      petWin.hide();
    }
  }
  sendFeedback("✓ 设置已保存并生效！");
  return broadcastState();
}

function triggerTestNotify() {
  const event = scheduler.buildManualEvent(new Date());
  handleReminderDue(event);
  sendFeedback("✓ 已向系统通知栏发送测试提醒");
  return true;
}

function showPetContextMenu() {
  if (!petWin || petWin.isDestroyed()) return;
  const themeItems = PET_THEMES.map((t) => ({
    label: t.label,
    type: "radio",
    checked: config.petTheme === t.id,
    click: () => setPetTheme(t.id, { autoShow: true }),
  }));

  const menu = Menu.buildFromTemplate([
    { label: `💧 喝了一杯 (+${config.cupMl}ml)`, click: () => logDrink() },
    { label: `⏰ 稍后提醒 (${config.snoozeMinutes}分钟)`, click: () => snoozeReminder() },
    { label: "🎨 切换桌宠形象", submenu: themeItems },
    { type: "separator" },
    { label: "⚙ 打开设置面板", click: () => showDashboard() },
    { label: "👁 暂时隐藏桌宠", click: () => setPetEnabled(false) },
  ]);
  menu.popup({ window: petWin });
}

function registerIpcHandlers() {
  ipcMain.handle("app:get-state", () => buildStatePayload());
  ipcMain.handle("app:save-config", (_ev, cfg) => saveConfig(cfg));
  ipcMain.handle("app:log-drink", () => logDrink());
  ipcMain.handle("app:undo-drink", () => undoDrink());
  ipcMain.handle("app:snooze", () => snoozeReminder());
  ipcMain.handle("app:toggle-pause", () => togglePause());
  ipcMain.handle("app:test-notify", () => triggerTestNotify());
  ipcMain.handle("app:set-pet-enabled", (_ev, flag) => setPetEnabled(flag));
  ipcMain.handle("app:set-pet-theme", (_ev, themeId) => setPetTheme(themeId));
  ipcMain.handle("app:set-autostart", (_ev, flag) => setAutostart(flag));
  ipcMain.handle("app:quit", () => {
    isQuitting = true;
    app.quit();
  });

  ipcMain.handle("pet:get-state", () => {
    const payload = buildStatePayload();
    return {
      theme: config.petTheme,
      mood: payload.mood,
      todayMl: payload.hydration.todayMl,
      dailyGoalMl: payload.hydration.dailyGoalMl,
    };
  });
  ipcMain.handle("pet:get-pos", () => {
    if (!petWin || petWin.isDestroyed()) return [0, 0];
    return petWin.getPosition();
  });
  ipcMain.on("pet:move", (_ev, { x, y }) => {
    if (!petWin || petWin.isDestroyed()) return;
    petWin.setPosition(Math.round(x), Math.round(y), false);
  });
  ipcMain.on("pet:commit-move", (_ev, { x, y }) => {
    config.petPosition = [Math.round(x), Math.round(y)];
    config = configStore.save(config);
  });
  ipcMain.on("pet:context-menu", () => showPetContextMenu());
}

app.on("second-instance", () => {
  showDashboard();
});

app.on("activate", () => {
  showDashboard();
});

app.on("before-quit", () => {
  isQuitting = true;
  if (tickTimer) clearInterval(tickTimer);
  if (remindingTimer) clearTimeout(remindingTimer);
  if (tray) tray.destroy();
  if (notifier) notifier.closeActive();
});

app.on("window-all-closed", () => {
  // Keep running in system tray on all platforms until explicitly quit
});

app.whenReady().then(() => {
  const dataDir = getDataDir();
  fs.mkdirSync(dataDir, { recursive: true });

  configStore = new ConfigStore(path.join(dataDir, "config.json"));
  config = configStore.load();
  if (cli.theme) config.petTheme = cli.theme;
  if (cli.forcePet) config.petEnabled = true;
  if (!cli.selfTest) {
    config.autostart = getAutostartEnabled(app);
  }

  tracker = new HydrationTracker(path.join(dataDir, "history.json"));
  scheduler = new ReminderScheduler(config);

  notifier = new DesktopNotifier({
    iconPath: APP_ICON_PATH,
    onDrink: () => logDrink(),
    onSnooze: () => snoozeReminder(),
    onOpenApp: () => showDashboard(),
  });

  if (cli.testNotify) {
    const ev = scheduler.buildManualEvent(new Date());
    notifier.sendReminder(ev, { urgency: config.notificationUrgency, useSystemSound: true });
    setTimeout(() => app.quit(), 1200);
    return;
  }

  registerIpcHandlers();

  tray = new SystemTrayManager({
    iconPath: TRAY_ICON_PATH,
    actions: {
      onShowWindow: () => showDashboard(),
      onLogDrink: () => logDrink(),
      onTestNotify: () => triggerTestNotify(),
      onTogglePause: () => togglePause(),
      onTogglePet: () => setPetEnabled(!config.petEnabled),
      onSelectPetTheme: (tid) => setPetTheme(tid, { autoShow: true }),
      onQuit: () => {
        isQuitting = true;
        app.quit();
      },
    },
  });
  tray.start();

  dashboardWin = createDashboardWindow({
    iconPath: APP_ICON_PATH,
    showOnReady: !cli.startMinimized,
    shouldHideOnClose: () => !isQuitting && config.minimizeToTray,
  });

  petWin = createPetWindow({
    themeId: config.petTheme,
    initialPosition: config.petPosition,
    visible: () => config.petEnabled,
  });

  dashboardWin.webContents.once("did-finish-load", () => {
    broadcastState();
  });
  petWin.webContents.once("did-finish-load", () => {
    broadcastState();
    if (config.petEnabled) {
      const meta = getThemeMeta(config.petTheme);
      setTimeout(() => sendPetSpeech(meta.dialogues.greeting, 4500), 350);
    }
  });

  tickTimer = setInterval(() => {
    const now = new Date();
    const due = scheduler.tick(now);
    if (due) {
      handleReminderDue(due);
    } else {
      broadcastState(now);
    }
  }, 1000);

  if (cli.selfTest) {
    setTimeout(() => {
      try {
        setPetTheme("anime-girl", { autoShow: true });
        setPetTheme("water-drop", { autoShow: true });
        setPetTheme("blue-rachel", { autoShow: true });
        setPetTheme("silver-star", { autoShow: true });
        logDrink();
        undoDrink();
        console.log("ELECTRON_SELF_TEST_OK");
      } catch (err) {
        console.error("ELECTRON_SELF_TEST_FAIL", err);
        process.exitCode = 1;
      } finally {
        isQuitting = true;
        app.quit();
      }
    }, 1500);
  }
});

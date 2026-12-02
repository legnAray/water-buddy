"use strict";

const fs = require("fs");
const path = require("path");
const { PET_THEME_BLUE_RACHEL, PET_THEME_WATER_DROP, VALID_PET_THEMES } = require("./themes");

const DEFAULT_FIXED_TIMES = ["09:30", "11:00", "14:30", "16:30", "20:00"];

const DEFAULT_REMINDER_MESSAGES = [
  "该喝口水啦！休息 10 秒，给身体补补水 💧",
  "咕嘟咕嘟时间到～喝一小杯温水，大脑更清醒！",
  "工作辛苦啦，先喝口水润润喉再继续吧 ✨",
  "小水滴来敲门啦：记得喝水，保持满满活力！",
  "伸个懒腰，顺便喝杯水吧，眼睛和皮肤都会感谢你 💙",
];

const VALID_URGENCIES = new Set(["low", "normal", "critical"]);
const HHMM_RE = /^(\d{1,2}):(\d{2})$/;

function parseHHMM(value) {
  const str = String(value || "").trim();
  const m = HHMM_RE.exec(str);
  if (!m) {
    throw new Error(`无效的时间格式: ${JSON.stringify(value)}（应为 HH:MM，例如 09:30）`);
  }
  const hour = Number(m[1]);
  const minute = Number(m[2]);
  if (hour < 0 || hour > 23 || minute < 0 || minute > 59) {
    throw new Error(`时间超出范围: ${JSON.stringify(value)}`);
  }
  return { hour, minute };
}

function formatHHMM(hour, minute) {
  return `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`;
}

function normalizeFixedTimes(values) {
  const seen = new Map();
  for (const raw of values || []) {
    const text = String(raw || "").trim();
    if (!text) continue;
    const { hour, minute } = parseHHMM(text);
    const key = hour * 60 + minute;
    seen.set(key, formatHHMM(hour, minute));
  }
  return Array.from(seen.entries())
    .sort((a, b) => a[0] - b[0])
    .map(([, formatted]) => formatted);
}

function defaultConfig() {
  return {
    enabled: true,
    intervalMinutes: 45,
    intervalEnabled: true,
    fixedTimesEnabled: false,
    fixedTimes: [...DEFAULT_FIXED_TIMES],
    quietHoursEnabled: true,
    quietStart: "22:30",
    quietEnd: "08:30",
    snoozeMinutes: 5,
    dailyGoalMl: 2000,
    cupMl: 250,
    soundEnabled: true,
    notificationUrgency: "normal",
    minimizeToTray: true,
    autostart: false,
    petEnabled: true,
    petPosition: null,
    petTheme: PET_THEME_BLUE_RACHEL,
    reminderMessages: [...DEFAULT_REMINDER_MESSAGES],
  };
}

function clampInt(value, min, max, fallback) {
  const n = Number.parseInt(value, 10);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function sanitizeConfig(raw) {
  const base = defaultConfig();
  const src = raw && typeof raw === "object" ? raw : {};

  // Accept both camelCase and snake_case keys when loading user config
  const pick = (camel, snake) =>
    src[camel] !== undefined ? src[camel] : snake && src[snake] !== undefined ? src[snake] : base[camel];

  const cfg = {
    enabled: Boolean(pick("enabled")),
    intervalEnabled: Boolean(pick("intervalEnabled", "interval_enabled")),
    intervalMinutes: clampInt(pick("intervalMinutes", "interval_minutes"), 1, 480, base.intervalMinutes),
    fixedTimesEnabled: Boolean(pick("fixedTimesEnabled", "fixed_times_enabled")),
    fixedTimes: base.fixedTimes,
    quietHoursEnabled: Boolean(pick("quietHoursEnabled", "quiet_hours_enabled")),
    quietStart: base.quietStart,
    quietEnd: base.quietEnd,
    snoozeMinutes: clampInt(pick("snoozeMinutes", "snooze_minutes"), 1, 60, base.snoozeMinutes),
    dailyGoalMl: clampInt(pick("dailyGoalMl", "daily_goal_ml"), 250, 10000, base.dailyGoalMl),
    cupMl: clampInt(pick("cupMl", "cup_ml"), 50, 1000, base.cupMl),
    soundEnabled: Boolean(pick("soundEnabled", "sound_enabled")),
    notificationUrgency: String(pick("notificationUrgency", "notification_urgency")),
    minimizeToTray: Boolean(pick("minimizeToTray", "minimize_to_tray")),
    autostart: Boolean(pick("autostart")),
    petEnabled: Boolean(pick("petEnabled", "pet_enabled")),
    petPosition: null,
    petTheme: String(pick("petTheme", "pet_theme")),
    reminderMessages: base.reminderMessages,
  };

  try {
    cfg.fixedTimes = normalizeFixedTimes(pick("fixedTimes", "fixed_times"));
  } catch {
    cfg.fixedTimes = [...DEFAULT_FIXED_TIMES];
  }

  for (const [camel, snake, fallback] of [
    ["quietStart", "quiet_start", "22:30"],
    ["quietEnd", "quiet_end", "08:30"],
  ]) {
    try {
      const { hour, minute } = parseHHMM(pick(camel, snake));
      cfg[camel] = formatHHMM(hour, minute);
    } catch {
      cfg[camel] = fallback;
    }
  }

  if (!VALID_URGENCIES.has(cfg.notificationUrgency)) {
    cfg.notificationUrgency = "normal";
  }

  if (!VALID_PET_THEMES.has(cfg.petTheme)) {
    cfg.petTheme = PET_THEME_WATER_DROP;
  }

  const rawPos = pick("petPosition", "pet_position");
  if (
    Array.isArray(rawPos) &&
    rawPos.length === 2 &&
    Number.isFinite(Number(rawPos[0])) &&
    Number.isFinite(Number(rawPos[1]))
  ) {
    cfg.petPosition = [Math.round(Number(rawPos[0])), Math.round(Number(rawPos[1]))];
  }

  const rawMsgs = pick("reminderMessages", "reminder_messages");
  if (Array.isArray(rawMsgs)) {
    const cleaned = rawMsgs.map((m) => String(m || "").trim()).filter(Boolean);
    if (cleaned.length > 0) {
      cfg.reminderMessages = cleaned;
    }
  }

  return cfg;
}

class ConfigStore {
  constructor(filePath) {
    this.filePath = filePath;
  }

  load() {
    if (!fs.existsSync(this.filePath)) {
      return defaultConfig();
    }
    try {
      const text = fs.readFileSync(this.filePath, "utf8");
      const parsed = JSON.parse(text);
      return sanitizeConfig(parsed);
    } catch {
      return defaultConfig();
    }
  }

  save(config) {
    const clean = sanitizeConfig(config);
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    const tmpPath = `${this.filePath}.tmp`;
    fs.writeFileSync(tmpPath, `${JSON.stringify(clean, null, 2)}\n`, "utf8");
    fs.renameSync(tmpPath, this.filePath);
    return clean;
  }
}

module.exports = {
  DEFAULT_FIXED_TIMES,
  DEFAULT_REMINDER_MESSAGES,
  parseHHMM,
  formatHHMM,
  normalizeFixedTimes,
  defaultConfig,
  sanitizeConfig,
  ConfigStore,
};

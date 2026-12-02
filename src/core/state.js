"use strict";

const fs = require("fs");
const path = require("path");

const PetMood = Object.freeze({
  HAPPY: "happy",
  IDLE: "idle",
  THIRSTY: "thirsty",
  REMINDING: "reminding",
  SLEEPING: "sleeping",
});

function localDateKey(dt = new Date()) {
  const y = dt.getFullYear();
  const m = String(dt.getMonth() + 1).padStart(2, "0");
  const d = String(dt.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

class HydrationTracker {
  constructor(filePath) {
    this.filePath = filePath;
    this._days = {};
    this.load();
  }

  load() {
    this._days = {};
    if (!fs.existsSync(this.filePath)) return;
    try {
      const raw = JSON.parse(fs.readFileSync(this.filePath, "utf8"));
      if (!raw || typeof raw !== "object") return;
      for (const [dayKey, entries] of Object.entries(raw)) {
        if (!Array.isArray(entries)) continue;
        const clean = [];
        for (const item of entries) {
          if (!item || typeof item !== "object") continue;
          const amount = Number.parseInt(item.amountMl ?? item.amount_ml, 10);
          if (item.timestamp && Number.isFinite(amount) && amount > 0) {
            clean.push({ timestamp: String(item.timestamp), amountMl: amount });
          }
        }
        if (clean.length > 0) {
          this._days[dayKey] = clean;
        }
      }
    } catch {
      this._days = {};
    }
  }

  save() {
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    const tmpPath = `${this.filePath}.tmp`;
    fs.writeFileSync(tmpPath, `${JSON.stringify(this._days, null, 2)}\n`, "utf8");
    fs.renameSync(tmpPath, this.filePath);
  }

  entriesForDay(dt = new Date()) {
    return [...(this._days[localDateKey(dt)] || [])];
  }

  totalMlForDay(dt = new Date()) {
    return this.entriesForDay(dt).reduce((sum, e) => sum + e.amountMl, 0);
  }

  cupsForDay(dt = new Date()) {
    return this.entriesForDay(dt).length;
  }

  lastDrinkAt(dt = new Date()) {
    const entries = this.entriesForDay(dt);
    if (entries.length === 0) return null;
    const ts = new Date(entries[entries.length - 1].timestamp);
    return Number.isNaN(ts.getTime()) ? null : ts;
  }

  logDrink(amountMl, now = new Date()) {
    const amount = Number.parseInt(amountMl, 10);
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new Error("饮水量必须大于 0");
    }
    const key = localDateKey(now);
    const entry = { timestamp: now.toISOString(), amountMl: amount };
    if (!this._days[key]) this._days[key] = [];
    this._days[key].push(entry);
    this.save();
    return entry;
  }

  undoLastDrink(now = new Date()) {
    const key = localDateKey(now);
    const entries = this._days[key];
    if (!entries || entries.length === 0) return null;
    const removed = entries.pop();
    if (entries.length === 0) {
      delete this._days[key];
    }
    this.save();
    return removed;
  }

  goalStreakDays(dailyGoalMl, today = new Date()) {
    let streak = 0;
    const cursor = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    if (this.totalMlForDay(cursor) >= dailyGoalMl) {
      streak += 1;
    }
    cursor.setDate(cursor.getDate() - 1);
    while (this.totalMlForDay(cursor) >= dailyGoalMl) {
      streak += 1;
      cursor.setDate(cursor.getDate() - 1);
    }
    return streak;
  }

  computeMood(now, { dailyGoalMl, paused, inQuietHours, isReminding, secondsUntilNext }) {
    if (paused || inQuietHours) return PetMood.SLEEPING;
    if (isReminding) return PetMood.REMINDING;

    const last = this.lastDrinkAt(now);
    if (last && now.getTime() - last.getTime() <= 10 * 60 * 1000) {
      return PetMood.HAPPY;
    }
    if (this.totalMlForDay(now) >= dailyGoalMl) {
      return PetMood.HAPPY;
    }
    if (secondsUntilNext !== null && secondsUntilNext !== undefined && secondsUntilNext <= 5 * 60) {
      return PetMood.THIRSTY;
    }
    return PetMood.IDLE;
  }
}

module.exports = {
  PetMood,
  localDateKey,
  HydrationTracker,
};

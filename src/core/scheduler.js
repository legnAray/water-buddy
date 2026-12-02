"use strict";

const { parseHHMM, sanitizeConfig } = require("./config");
const { localDateKey } = require("./state");

const FIXED_TIME_GRACE_MS = 5 * 60 * 1000;

class ReminderScheduler {
  constructor(config, { now = new Date(), randomFn = Math.random } = {}) {
    this._config = sanitizeConfig(config);
    this._random = randomFn;
    this._lastMessage = null;

    this._paused = !this._config.enabled;
    this._pauseStartedAt = this._paused ? new Date(now.getTime()) : null;
    this._wasInQuietHours = this.isQuietHours(now);

    this._intervalNextAt = null;
    this._snoozeUntil = null;
    this._firedFixedSlots = new Set();

    this._resetInterval(now);
    this._markPastFixedSlotsToday(now);
  }

  get config() {
    return this._config;
  }

  get paused() {
    return this._paused;
  }

  get snoozeUntil() {
    return this._snoozeUntil;
  }

  updateConfig(config, now = new Date()) {
    const oldInterval = this._config.intervalMinutes;
    const oldIntervalEnabled = this._config.intervalEnabled;
    const oldFixedEnabled = this._config.fixedTimesEnabled;
    const oldFixedStr = this._config.fixedTimes.join(",");

    this._config = sanitizeConfig(config);

    if (!this._config.enabled && !this._paused) {
      this.setPaused(true, now);
    } else if (this._config.enabled && this._paused) {
      this.setPaused(false, now);
    }

    if (!this._config.intervalEnabled) {
      this._intervalNextAt = null;
    } else if (
      !oldIntervalEnabled ||
      oldInterval !== this._config.intervalMinutes ||
      this._intervalNextAt === null
    ) {
      this._resetInterval(now);
    }

    if (
      this._config.fixedTimesEnabled &&
      (!oldFixedEnabled || oldFixedStr !== this._config.fixedTimes.join(","))
    ) {
      this._markPastFixedSlotsToday(now);
    }

    this._wasInQuietHours = this.isQuietHours(now);
  }

  setPaused(paused, now = new Date()) {
    const flag = Boolean(paused);
    if (flag === this._paused) return;
    if (flag) {
      this._paused = true;
      this._pauseStartedAt = new Date(now.getTime());
    } else {
      if (this._pauseStartedAt) {
        const deltaMs = Math.max(0, now.getTime() - this._pauseStartedAt.getTime());
        if (this._intervalNextAt) {
          this._intervalNextAt = new Date(this._intervalNextAt.getTime() + deltaMs);
        }
        if (this._snoozeUntil) {
          this._snoozeUntil = new Date(this._snoozeUntil.getTime() + deltaMs);
        }
      }
      this._paused = false;
      this._pauseStartedAt = null;
      this._markPastFixedSlotsToday(now);
      if (this._config.intervalEnabled && !this._intervalNextAt) {
        this._resetInterval(now);
      }
    }
  }

  onWaterLogged(now = new Date()) {
    this._snoozeUntil = null;
    if (this._config.intervalEnabled) {
      this._resetInterval(now);
    }
  }

  snooze(minutes, now = new Date()) {
    const mins =
      minutes === undefined || minutes === null
        ? this._config.snoozeMinutes
        : Math.max(1, Math.min(60, Number.parseInt(minutes, 10) || this._config.snoozeMinutes));
    this._snoozeUntil = new Date(now.getTime() + mins * 60 * 1000);
    return this._snoozeUntil;
  }

  isQuietHours(dt) {
    if (!this._config.quietHoursEnabled) return false;
    const start = parseHHMM(this._config.quietStart);
    const end = parseHHMM(this._config.quietEnd);
    const startMins = start.hour * 60 + start.minute;
    const endMins = end.hour * 60 + end.minute;
    const curMins = dt.getHours() * 60 + dt.getMinutes() + dt.getSeconds() / 60;

    if (startMins === endMins) return false;
    if (startMins < endMins) {
      return curMins >= startMins && curMins < endMins;
    }
    return curMins >= startMins || curMins < endMins;
  }

  quietHoursEndAfter(dt) {
    const end = parseHHMM(this._config.quietEnd);
    const candidate = new Date(dt.getFullYear(), dt.getMonth(), dt.getDate(), end.hour, end.minute, 0, 0);
    if (candidate.getTime() <= dt.getTime()) {
      candidate.setDate(candidate.getDate() + 1);
    }
    return candidate;
  }

  buildManualEvent(now = new Date()) {
    return this._makeEvent("manual_test", "测试提醒", now);
  }

  tick(now = new Date()) {
    this._pruneOldFixedSlots(now);
    if (this._paused) return null;

    if (this._snoozeUntil && now.getTime() >= this._snoozeUntil.getTime()) {
      this._snoozeUntil = null;
      if (this._config.intervalEnabled) {
        this._resetInterval(now);
      }
      return this._makeEvent("snooze", "稍后提醒", now);
    }

    const inQuiet = this.isQuietHours(now);
    if (inQuiet) {
      this._wasInQuietHours = true;
      return null;
    }

    if (this._wasInQuietHours) {
      this._wasInQuietHours = false;
      if (this._config.intervalEnabled) {
        this._resetInterval(now);
      }
    }

    if (this._config.fixedTimesEnabled && this._config.fixedTimes.length > 0) {
      const dueSlot = this._popDueFixedSlot(now);
      if (dueSlot) {
        if (this._config.intervalEnabled) {
          this._resetInterval(now);
        }
        return this._makeEvent("fixed_time", `定时提醒 ${dueSlot}`, now);
      }
    }

    if (this._config.intervalEnabled) {
      if (!this._intervalNextAt) {
        this._resetInterval(now);
      } else if (now.getTime() >= this._intervalNextAt.getTime()) {
        this._resetInterval(now);
        return this._makeEvent("interval", `每 ${this._config.intervalMinutes} 分钟提醒`, now);
      }
    }

    return null;
  }

  snapshot(now = new Date()) {
    const inQuietHours = this.isQuietHours(now);
    if (this._paused) {
      return {
        nextReminderAt: null,
        secondsUntilNext: null,
        inQuietHours,
        paused: true,
        activeSource: null,
      };
    }

    const candidates = [];
    if (this._snoozeUntil) {
      candidates.push({
        at: new Date(Math.max(now.getTime(), this._snoozeUntil.getTime())),
        source: "snooze",
      });
    }

    if (this._config.intervalEnabled) {
      let intervalAt;
      if (inQuietHours) {
        const resumeAt = this.quietHoursEndAfter(now);
        intervalAt = new Date(resumeAt.getTime() + this._config.intervalMinutes * 60 * 1000);
      } else {
        intervalAt =
          this._intervalNextAt || new Date(now.getTime() + this._config.intervalMinutes * 60 * 1000);
        if (this.isQuietHours(intervalAt)) {
          const resumeAt = this.quietHoursEndAfter(intervalAt);
          intervalAt = new Date(resumeAt.getTime() + this._config.intervalMinutes * 60 * 1000);
        }
      }
      candidates.push({ at: intervalAt, source: "interval" });
    }

    if (this._config.fixedTimesEnabled && this._config.fixedTimes.length > 0) {
      const fixedAt = this._nextFixedTimeAfter(now);
      if (fixedAt) {
        candidates.push({ at: fixedAt, source: "fixed_time" });
      }
    }

    if (candidates.length === 0) {
      return {
        nextReminderAt: null,
        secondsUntilNext: null,
        inQuietHours,
        paused: false,
        activeSource: null,
      };
    }

    candidates.sort((a, b) => a.at.getTime() - b.at.getTime());
    const chosen = candidates[0];
    const secs = Math.max(0, Math.floor((chosen.at.getTime() - now.getTime()) / 1000));
    return {
      nextReminderAt: chosen.at,
      secondsUntilNext: secs,
      inQuietHours,
      paused: false,
      activeSource: chosen.source,
    };
  }

  _resetInterval(now) {
    if (this._config.intervalEnabled) {
      this._intervalNextAt = new Date(now.getTime() + this._config.intervalMinutes * 60 * 1000);
    } else {
      this._intervalNextAt = null;
    }
  }

  _slotKey(dayKey, slot) {
    return `${dayKey}|${slot}`;
  }

  _markPastFixedSlotsToday(now) {
    const dayKey = localDateKey(now);
    for (const slot of this._config.fixedTimes) {
      const { hour, minute } = parseHHMM(slot);
      const slotDt = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour, minute, 0, 0);
      if (slotDt.getTime() < now.getTime()) {
        this._firedFixedSlots.add(this._slotKey(dayKey, slot));
      }
    }
  }

  _pruneOldFixedSlots(now) {
    const todayKey = localDateKey(now);
    for (const key of Array.from(this._firedFixedSlots)) {
      const [dayKey] = key.split("|");
      if (dayKey < todayKey) {
        this._firedFixedSlots.delete(key);
      }
    }
  }

  _popDueFixedSlot(now) {
    const dayKey = localDateKey(now);
    for (const slot of this._config.fixedTimes) {
      const key = this._slotKey(dayKey, slot);
      if (this._firedFixedSlots.has(key)) continue;
      const { hour, minute } = parseHHMM(slot);
      const slotDt = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hour, minute, 0, 0);
      const elapsed = now.getTime() - slotDt.getTime();
      if (elapsed >= 0 && elapsed <= FIXED_TIME_GRACE_MS) {
        this._firedFixedSlots.add(key);
        return slot;
      }
      if (elapsed > FIXED_TIME_GRACE_MS) {
        this._firedFixedSlots.add(key);
      }
    }
    return null;
  }

  _nextFixedTimeAfter(now) {
    for (const offset of [0, 1, 2]) {
      const base = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
      const dayKey = localDateKey(base);
      for (const slot of this._config.fixedTimes) {
        if (this._firedFixedSlots.has(this._slotKey(dayKey, slot))) continue;
        const { hour, minute } = parseHHMM(slot);
        const candidate = new Date(base.getFullYear(), base.getMonth(), base.getDate(), hour, minute, 0, 0);
        if (candidate.getTime() < now.getTime()) continue;
        if (this.isQuietHours(candidate)) continue;
        return candidate;
      }
    }
    return null;
  }

  _pickMessage() {
    const msgs = this._config.reminderMessages;
    if (msgs.length === 1) return msgs[0];
    const pool = msgs.filter((m) => m !== this._lastMessage);
    const list = pool.length > 0 ? pool : msgs;
    const picked = list[Math.floor(this._random() * list.length) % list.length];
    this._lastMessage = picked;
    return picked;
  }

  _makeEvent(reason, scheduledLabel, now) {
    return {
      reason,
      title: "💧 喝水时间到！",
      message: this._pickMessage(),
      scheduledLabel,
      cupMl: this._config.cupMl,
      snoozeMinutes: this._config.snoozeMinutes,
      triggeredAt: now.toISOString(),
    };
  }
}

module.exports = { ReminderScheduler };

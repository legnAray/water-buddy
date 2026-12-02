"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const { ReminderScheduler } = require("../src/core/scheduler");

function dt(year, month, day, hour = 0, minute = 0, second = 0) {
  return new Date(year, month - 1, day, hour, minute, second, 0);
}

describe("ReminderScheduler", () => {
  it("fires interval reminders and resets cleanly without double-firing", () => {
    const t0 = dt(2026, 12, 2, 10, 0, 0);
    const sched = new ReminderScheduler(
      { intervalEnabled: true, intervalMinutes: 30, fixedTimesEnabled: false, quietHoursEnabled: false },
      { now: t0, randomFn: () => 0.1 }
    );

    assert.equal(sched.tick(dt(2026, 12, 2, 10, 29, 59)), null);
    const ev = sched.tick(dt(2026, 12, 2, 10, 30, 0));
    assert.ok(ev);
    assert.equal(ev.reason, "interval");

    assert.equal(sched.tick(dt(2026, 12, 2, 10, 30, 1)), null);
    const snap = sched.snapshot(dt(2026, 12, 2, 10, 30, 1));
    assert.equal(snap.nextReminderAt.getTime(), dt(2026, 12, 2, 11, 0, 0).getTime());
  });

  it("resets interval and clears snooze when water is logged", () => {
    const t0 = dt(2026, 12, 2, 10, 0, 0);
    const sched = new ReminderScheduler(
      { intervalEnabled: true, intervalMinutes: 45, quietHoursEnabled: false },
      { now: t0 }
    );
    sched.snooze(5, dt(2026, 12, 2, 10, 10, 0));
    assert.ok(sched.snoozeUntil);

    const drinkAt = dt(2026, 12, 2, 10, 12, 0);
    sched.onWaterLogged(drinkAt);
    assert.equal(sched.snoozeUntil, null);
    const snap = sched.snapshot(drinkAt);
    assert.equal(snap.activeSource, "interval");
    assert.equal(snap.nextReminderAt.getTime(), dt(2026, 12, 2, 10, 57, 0).getTime());
  });

  it("fires fixed times once per calendar day and rolls over next day", () => {
    const t0 = dt(2026, 12, 2, 9, 0, 0);
    const sched = new ReminderScheduler(
      { intervalEnabled: false, fixedTimesEnabled: true, fixedTimes: ["09:30", "14:00"], quietHoursEnabled: false },
      { now: t0 }
    );

    assert.equal(sched.tick(dt(2026, 12, 2, 9, 29, 59)), null);
    const ev1 = sched.tick(dt(2026, 12, 2, 9, 30, 5));
    assert.ok(ev1);
    assert.equal(ev1.reason, "fixed_time");
    assert.match(ev1.scheduledLabel, /09:30/);

    assert.equal(sched.tick(dt(2026, 12, 2, 9, 31, 0)), null);

    const evNext = sched.tick(dt(2026, 12, 3, 9, 30, 0));
    assert.ok(evNext);
    assert.match(evNext.scheduledLabel, /09:30/);
  });

  it("suppresses overnight quiet hours and resumes cleanly at end", () => {
    const sched = new ReminderScheduler(
      { intervalEnabled: true, intervalMinutes: 30, quietHoursEnabled: true, quietStart: "22:30", quietEnd: "08:30" },
      { now: dt(2026, 12, 2, 22, 10, 0) }
    );

    assert.equal(sched.isQuietHours(dt(2026, 12, 2, 22, 29, 0)), false);
    assert.equal(sched.isQuietHours(dt(2026, 12, 2, 22, 30, 0)), true);
    assert.equal(sched.isQuietHours(dt(2026, 12, 3, 3, 0, 0)), true);
    assert.equal(sched.isQuietHours(dt(2026, 12, 3, 8, 30, 0)), false);

    assert.equal(sched.tick(dt(2026, 12, 2, 23, 0, 0)), null);
    const snap = sched.snapshot(dt(2026, 12, 2, 23, 0, 0));
    assert.equal(snap.inQuietHours, true);
    assert.equal(snap.nextReminderAt.getTime(), dt(2026, 12, 3, 9, 0, 0).getTime());

    assert.equal(sched.tick(dt(2026, 12, 3, 8, 30, 0)), null);
    assert.ok(sched.tick(dt(2026, 12, 3, 9, 0, 0)));
  });

  it("preserves remaining countdown across pause and resume", () => {
    const t0 = dt(2026, 12, 2, 10, 0, 0);
    const sched = new ReminderScheduler(
      { intervalEnabled: true, intervalMinutes: 40, quietHoursEnabled: false },
      { now: t0 }
    );
    sched.setPaused(true, dt(2026, 12, 2, 10, 10, 0));
    assert.equal(sched.tick(dt(2026, 12, 2, 11, 0, 0)), null);

    const resumeAt = dt(2026, 12, 2, 10, 30, 0);
    sched.setPaused(false, resumeAt);
    const snap = sched.snapshot(resumeAt);
    assert.equal(snap.nextReminderAt.getTime(), dt(2026, 12, 2, 11, 0, 0).getTime());
  });

  it("fires snooze on schedule", () => {
    const t0 = dt(2026, 12, 2, 10, 0, 0);
    const sched = new ReminderScheduler(
      { intervalEnabled: true, intervalMinutes: 60, quietHoursEnabled: false },
      { now: t0 }
    );
    const until = sched.snooze(5, t0);
    assert.equal(until.getTime(), dt(2026, 12, 2, 10, 5, 0).getTime());
    const ev = sched.tick(dt(2026, 12, 2, 10, 5, 0));
    assert.ok(ev);
    assert.equal(ev.reason, "snooze");
  });
});

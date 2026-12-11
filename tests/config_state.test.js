"use strict";

const { describe, it } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("fs");
const os = require("os");
const path = require("path");

const { ConfigStore, normalizeFixedTimes, parseHHMM } = require("../src/core/config");
const { HydrationTracker, PetMood } = require("../src/core/state");
const { PET_THEMES, PET_THEMES_ORDER, nextPetTheme } = require("../src/core/themes");

describe("Config, HydrationTracker, and Themes", () => {
  it("parses and normalizes HH:MM strings", () => {
    assert.deepEqual(parseHHMM("9:05"), { hour: 9, minute: 5 });
    assert.throws(() => parseHHMM("24:00"));
    assert.throws(() => parseHHMM("invalid"));
    assert.deepEqual(normalizeFixedTimes(["14:30", "9:05", "14:30", "08:00"]), ["08:00", "09:05", "14:30"]);
  });

  it("sanitizes, migrates snake_case, and persists ConfigStore", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "wb-cfg-"));
    try {
      const store = new ConfigStore(path.join(tmp, "config.json"));
      const saved = store.save({
        interval_minutes: 9999,
        cup_ml: 10,
        daily_goal_ml: 99999,
        notification_urgency: "bad",
        pet_theme: "blue-rachel",
        pet_position: [120, 340],
      });
      assert.equal(saved.intervalMinutes, 480);
      assert.equal(saved.cupMl, 50);
      assert.equal(saved.dailyGoalMl, 10000);
      assert.equal(saved.notificationUrgency, "normal");
      assert.equal(saved.petTheme, "blue-rachel");
      assert.deepEqual(saved.petPosition, [120, 340]);

      const reloaded = store.load();
      assert.equal(reloaded.petTheme, "blue-rachel");
      assert.deepEqual(reloaded.petPosition, [120, 340]);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("tracks hydration, undo, streaks, and pet moods", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "wb-hist-"));
    try {
      const histPath = path.join(tmp, "history.json");
      const tracker = new HydrationTracker(histPath);
      const day1 = new Date(2026, 11, 1, 10, 0, 0);
      const day2 = new Date(2026, 11, 2, 11, 0, 0);

      tracker.logDrink(1000, day1);
      tracker.logDrink(500, day2);
      tracker.logDrink(500, new Date(2026, 11, 2, 11, 30, 0));

      assert.equal(tracker.totalMlForDay(day2), 1000);
      assert.equal(tracker.cupsForDay(day2), 2);
      assert.equal(tracker.goalStreakDays(1000, day2), 2);

      assert.equal(
        tracker.computeMood(new Date(2026, 11, 2, 11, 33, 0), {
          dailyGoalMl: 2000,
          paused: false,
          inQuietHours: false,
          isReminding: false,
          secondsUntilNext: 1800,
        }),
        PetMood.HAPPY
      );

      assert.ok(tracker.undoLastDrink(day2));
      assert.equal(tracker.totalMlForDay(day2), 500);

      const reloaded = new HydrationTracker(histPath);
      assert.equal(reloaded.totalMlForDay(day2), 500);
      assert.equal(reloaded.totalMlForDay(day1), 1000);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("verifies all cross-platform icon assets and 5-mood sprites exist", () => {
    const root = path.resolve(__dirname, "..");
    for (const rel of [
      "assets/icons/water-buddy.png",
      "assets/icons/water-buddy.ico",
      "assets/icons/water-buddy-tray.png",
    ]) {
      assert.ok(fs.existsSync(path.join(root, rel)), `Missing icon ${rel}`);
    }

    assert.equal(nextPetTheme("water-drop"), "anime-girl");
    assert.equal(nextPetTheme("anime-girl"), "blue-rachel");
    assert.equal(nextPetTheme("blue-rachel"), "silver-star");
    assert.equal(nextPetTheme("silver-star"), "water-drop");
    assert.equal(PET_THEMES_ORDER.length, 4);

    for (const theme of PET_THEMES) {
      if (theme.kind !== "sprite") continue;
      for (const mood of Object.values(PetMood)) {
        const spritePath = path.join(root, "assets", "pets", theme.id, `${mood}.png`);
        assert.ok(fs.existsSync(spritePath), `Missing sprite ${spritePath}`);
      }
    }
  });
});

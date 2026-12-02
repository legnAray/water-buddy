"use strict";

const $ = (id) => document.getElementById(id);

const THEME_PREVIEW_IMG = {
  "water-drop": "../../../assets/icons/water-buddy.png",
  "anime-girl": "../../../assets/pets/anime-girl/idle.png",
  "blue-rachel": "../../../assets/pets/blue-rachel/idle.png",
};

const PLATFORM_LABEL = {
  win32: "Windows 版",
  darwin: "macOS 版",
  linux: "Linux 版",
};

let currentState = null;
let formHydrated = false;
let audioCtx = null;

function playGentleWaterChime() {
  try {
    const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
    if (!AudioContextCtor) return;
    if (!audioCtx) audioCtx = new AudioContextCtor();
    if (audioCtx.state === "suspended") audioCtx.resume();

    const now = audioCtx.currentTime;
    const notes = [
      { freq: 783.99, start: 0, dur: 0.24, gain: 0.14 },
      { freq: 1174.66, start: 0.13, dur: 0.34, gain: 0.12 },
    ];
    for (const n of notes) {
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(n.freq, now + n.start);
      gain.gain.setValueAtTime(0.0001, now + n.start);
      gain.gain.exponentialRampToValueAtTime(n.gain, now + n.start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + n.start + n.dur);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now + n.start);
      osc.stop(now + n.start + n.dur + 0.02);
    }
  } catch {
    // Ignore audio context autoplay errors
  }
}

function formatCountdown(seconds) {
  if (seconds === null || seconds === undefined) return "--:--";
  const total = Math.max(0, Math.floor(seconds));
  const hours = Math.floor(total / 3600);
  const mins = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  if (hours > 0) {
    return `${String(hours).padStart(2, "0")}:${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
  }
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function formatNextTime(iso) {
  const dt = new Date(iso);
  const now = new Date();
  const hh = String(dt.getHours()).padStart(2, "0");
  const mm = String(dt.getMinutes()).padStart(2, "0");
  if (dt.toDateString() === now.toDateString()) {
    return `${hh}:${mm}`;
  }
  return `明天 ${hh}:${mm}`;
}

function showFeedback(message, isError = false) {
  const el = $("feedbackText");
  el.textContent = message || "";
  el.className = `feedback ${isError ? "err" : "ok"}`;
}

function hydrateForm(cfg) {
  $("intervalEnabled").checked = Boolean(cfg.intervalEnabled);
  $("intervalMinutes").value = cfg.intervalMinutes;
  $("fixedTimesEnabled").checked = Boolean(cfg.fixedTimesEnabled);
  $("fixedTimes").value = (cfg.fixedTimes || []).join(", ");
  $("quietHoursEnabled").checked = Boolean(cfg.quietHoursEnabled);
  $("quietStart").value = cfg.quietStart;
  $("quietEnd").value = cfg.quietEnd;
  $("snoozeMinutes").value = cfg.snoozeMinutes;

  $("dailyGoalMl").value = cfg.dailyGoalMl;
  $("cupMl").value = cfg.cupMl;
  $("notificationUrgency").value = cfg.notificationUrgency;
  $("soundEnabled").checked = Boolean(cfg.soundEnabled);
  $("reminderMessages").value = (cfg.reminderMessages || []).join("\n");

  $("petEnabled").checked = Boolean(cfg.petEnabled);
  $("minimizeToTray").checked = Boolean(cfg.minimizeToTray);
  $("autostart").checked = Boolean(cfg.autostart);
}

function renderGallery(themes, activeThemeId) {
  const container = $("petGallery");
  container.innerHTML = "";
  for (const t of themes || []) {
    const card = document.createElement("button");
    card.type = "button";
    card.className = `pet-card ${t.id === activeThemeId ? "selected" : ""}`;
    card.title = t.description;
    card.innerHTML = `
      <img src="${THEME_PREVIEW_IMG[t.id] || THEME_PREVIEW_IMG["water-drop"]}" alt="${t.name}" />
      <span class="pet-card-name">${t.badge} ${t.name}</span>
    `;
    card.addEventListener("click", async () => {
      const next = await window.waterBuddy.setPetTheme(t.id);
      renderState(next, { updateForm: false });
    });
    container.appendChild(card);
  }
}

function renderState(state, { updateForm = false } = {}) {
  if (!state) return;
  currentState = state;
  const { config, snapshot, hydration, themes, platform, version } = state;

  $("heroAvatar").src = THEME_PREVIEW_IMG[config.petTheme] || THEME_PREVIEW_IMG["water-drop"];
  $("platformBadge").textContent = `${PLATFORM_LABEL[platform] || "桌面版"} v${version}`;

  $("btnDrink").textContent = `💧 喝了一杯 (+${hydration.cupMl}ml)`;
  $("btnUndo").disabled = hydration.cupsToday <= 0;

  $("progressText").textContent = `今日饮水：${hydration.todayMl} / ${hydration.dailyGoalMl} ml（${hydration.cupsToday} 杯）`;
  const pct = Math.min(100, (hydration.todayMl / Math.max(1, hydration.dailyGoalMl)) * 100);
  $("progressFill").style.width = `${pct.toFixed(1)}%`;

  if (hydration.streakDays > 0) {
    $("streakText").textContent = `🔥 已连续达标 ${hydration.streakDays} 天`;
  } else if (hydration.todayMl >= hydration.dailyGoalMl) {
    $("streakText").textContent = "🎉 今日目标已达成！";
  } else {
    $("streakText").textContent = `距目标还差 ${Math.max(0, hydration.dailyGoalMl - hydration.todayMl)} ml`;
  }

  const pill = $("statusPill");
  if (snapshot.paused) {
    pill.textContent = "已暂停";
    pill.className = "status-pill status-paused";
    $("btnPause").textContent = "▶ 恢复";
    $("countdownDisplay").textContent = "--:--";
    $("nextDetail").textContent = "提醒已暂停，点击「恢复」继续计时";
  } else {
    $("btnPause").textContent = "⏸ 暂停";
    if (snapshot.inQuietHours && snapshot.activeSource !== "snooze") {
      pill.textContent = "免打扰中";
      pill.className = "status-pill status-quiet";
    } else {
      pill.textContent = "提醒运行中";
      pill.className = "status-pill status-running";
    }
    $("countdownDisplay").textContent = formatCountdown(snapshot.secondsUntilNext);
    if (!snapshot.nextReminderAt) {
      $("nextDetail").textContent = "请至少开启「按间隔提醒」或「固定时间点提醒」";
    } else {
      const sourceLabel =
        { snooze: "稍后提醒", interval: "间隔提醒", fixed_time: "固定时间点" }[
          snapshot.activeSource
        ] || "计划提醒";
      const prefix = snapshot.inQuietHours && snapshot.activeSource !== "snooze" ? "免打扰中 · " : "";
      $("nextDetail").textContent = `${prefix}下次提醒：${formatNextTime(snapshot.nextReminderAt)}（${sourceLabel}）`;
    }
  }

  $("petEnabled").checked = Boolean(config.petEnabled);
  $("autostart").checked = Boolean(config.autostart);
  renderGallery(themes, config.petTheme);

  if (updateForm || !formHydrated) {
    hydrateForm(config);
    formHydrated = true;
  }
}

function validateHHMM(text) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(text || "").trim());
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 23 || min < 0 || min > 59) return null;
  return `${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}`;
}

async function handleSave() {
  const intervalEnabled = $("intervalEnabled").checked;
  const fixedTimesEnabled = $("fixedTimesEnabled").checked;

  const rawTokens = $("fixedTimes")
    .value.replace(/，/g, ",")
    .replace(/\n/g, ",")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);

  const fixedTimes = [];
  for (const tok of rawTokens) {
    const ok = validateHHMM(tok);
    if (!ok) {
      showFeedback(`固定时间点格式有误：${tok}（应为 HH:MM）`, true);
      return;
    }
    fixedTimes.push(ok);
  }

  if (fixedTimesEnabled && fixedTimes.length === 0) {
    showFeedback("已开启固定时间点提醒，请至少填写一个 HH:MM 时间", true);
    return;
  }
  if (!intervalEnabled && !fixedTimesEnabled) {
    showFeedback("请至少启用「按间隔提醒」或「固定时间点提醒」之一", true);
    return;
  }

  const qStart = validateHHMM($("quietStart").value);
  const qEnd = validateHHMM($("quietEnd").value);
  if (!qStart || !qEnd) {
    showFeedback("免打扰时间格式有误（应为 HH:MM，例如 22:30）", true);
    return;
  }

  const reminderMessages = $("reminderMessages")
    .value.split("\n")
    .map((s) => s.trim())
    .filter(Boolean);

  const payload = {
    intervalEnabled,
    intervalMinutes: Number.parseInt($("intervalMinutes").value, 10) || 45,
    fixedTimesEnabled,
    fixedTimes,
    quietHoursEnabled: $("quietHoursEnabled").checked,
    quietStart: qStart,
    quietEnd: qEnd,
    snoozeMinutes: Number.parseInt($("snoozeMinutes").value, 10) || 5,
    dailyGoalMl: Number.parseInt($("dailyGoalMl").value, 10) || 2000,
    cupMl: Number.parseInt($("cupMl").value, 10) || 250,
    notificationUrgency: $("notificationUrgency").value,
    soundEnabled: $("soundEnabled").checked,
    reminderMessages,
    petEnabled: $("petEnabled").checked,
    minimizeToTray: $("minimizeToTray").checked,
    autostart: $("autostart").checked,
    petTheme: currentState ? currentState.config.petTheme : "blue-rachel",
  };

  const next = await window.waterBuddy.saveConfig(payload);
  renderState(next, { updateForm: true });
}

function bindEvents() {
  document.querySelectorAll(".tab-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      document.querySelectorAll(".tab-btn").forEach((b) => b.classList.remove("active"));
      document.querySelectorAll(".tab-pane").forEach((p) => p.classList.remove("active"));
      btn.classList.add("active");
      $(`tab-${btn.dataset.tab}`).classList.add("active");
    });
  });

  document.querySelectorAll(".chip").forEach((chip) => {
    chip.addEventListener("click", () => {
      $("intervalMinutes").value = chip.dataset.mins;
    });
  });

  $("btnDrink").addEventListener("click", async () => {
    const next = await window.waterBuddy.logDrink();
    renderState(next);
  });
  $("btnUndo").addEventListener("click", async () => {
    const next = await window.waterBuddy.undoDrink();
    renderState(next);
  });
  $("btnPause").addEventListener("click", async () => {
    const next = await window.waterBuddy.togglePause();
    renderState(next);
  });
  $("btnTest").addEventListener("click", () => window.waterBuddy.testNotify());
  $("btnSave").addEventListener("click", handleSave);
  $("btnQuit").addEventListener("click", () => window.waterBuddy.quitApp());

  $("petEnabled").addEventListener("change", async (e) => {
    const next = await window.waterBuddy.setPetEnabled(e.target.checked);
    renderState(next);
  });
  $("autostart").addEventListener("change", async (e) => {
    const next = await window.waterBuddy.setAutostart(e.target.checked);
    renderState(next);
  });

  window.waterBuddy.onStateUpdate((state) => renderState(state));
  window.waterBuddy.onPlayChime(() => playGentleWaterChime());
  window.waterBuddy.onFeedback(({ message, isError }) => showFeedback(message, isError));
}

async function init() {
  bindEvents();
  const state = await window.waterBuddy.getState();
  renderState(state, { updateForm: true });
}

init();

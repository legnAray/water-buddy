"use strict";

const stage = document.getElementById("stage");
const petBody = document.getElementById("petBody");
const spriteImg = document.getElementById("spriteImg");
const waterDropSvg = document.getElementById("waterDropSvg");
const speechBubble = document.getElementById("speechBubble");
const speechText = document.getElementById("speechText");

let currentTheme = "blue-rachel";
let currentMood = "idle";
let speechTimer = null;

// Cross-platform smooth drag handling (does not block dblclick or right-click)
let dragging = false;
let didDrag = false;
let startScreenX = 0;
let startScreenY = 0;
let winStartX = 0;
let winStartY = 0;
let lastTargetX = 0;
let lastTargetY = 0;

function applyVisual(theme, mood) {
  currentTheme = theme || "blue-rachel";
  currentMood = mood || "idle";

  stage.className = `stage mood-${currentMood} theme-${currentTheme}`;

  if (currentTheme === "water-drop") {
    spriteImg.classList.add("hidden");
    waterDropSvg.classList.remove("hidden");
  } else {
    waterDropSvg.classList.add("hidden");
    spriteImg.classList.remove("hidden");
    spriteImg.src = `../../../assets/pets/${currentTheme}/${currentMood}.png`;
  }
}

function showSpeech(text, durationMs = 5500) {
  if (speechTimer) {
    clearTimeout(speechTimer);
    speechTimer = null;
  }
  const clean = String(text || "").trim();
  if (!clean) {
    speechBubble.classList.add("hidden");
    return;
  }
  speechText.textContent = clean;
  speechBubble.classList.remove("hidden");
  if (durationMs > 0) {
    speechTimer = setTimeout(() => {
      speechBubble.classList.add("hidden");
      speechTimer = null;
    }, durationMs);
  }
}

function triggerBounce() {
  petBody.classList.remove("bouncing");
  void petBody.offsetWidth;
  petBody.classList.add("bouncing");
  setTimeout(() => petBody.classList.remove("bouncing"), 600);
}

petBody.addEventListener("mousedown", async (e) => {
  if (e.button !== 0) return;
  dragging = true;
  didDrag = false;
  startScreenX = e.screenX;
  startScreenY = e.screenY;
  const [wx, wy] = await window.petBridge.getWindowPos();
  winStartX = wx;
  winStartY = wy;
  lastTargetX = wx;
  lastTargetY = wy;
  petBody.classList.add("dragging");
});

window.addEventListener("mousemove", (e) => {
  if (!dragging) return;
  const dx = e.screenX - startScreenX;
  const dy = e.screenY - startScreenY;
  if (!didDrag && Math.hypot(dx, dy) > 4) {
    didDrag = true;
  }
  if (didDrag) {
    lastTargetX = winStartX + dx;
    lastTargetY = winStartY + dy;
    window.petBridge.moveTo(lastTargetX, lastTargetY);
  }
});

window.addEventListener("mouseup", () => {
  if (!dragging) return;
  dragging = false;
  petBody.classList.remove("dragging");
  if (didDrag) {
    window.petBridge.commitMove(lastTargetX, lastTargetY);
  }
});

petBody.addEventListener("dblclick", (e) => {
  e.preventDefault();
  triggerBounce();
  window.petBridge.logDrink();
});

window.addEventListener("contextmenu", (e) => {
  e.preventDefault();
  window.petBridge.openContextMenu();
});

window.petBridge.onUpdate(({ theme, mood }) => {
  applyVisual(theme, mood);
});

window.petBridge.onSpeech(({ text, durationMs }) => {
  showSpeech(text, durationMs);
});

window.petBridge.onBounce(() => {
  triggerBounce();
});

async function init() {
  const state = await window.petBridge.getState();
  applyVisual(state.theme, state.mood);
}

init();

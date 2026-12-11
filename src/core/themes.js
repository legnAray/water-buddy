"use strict";

const PET_THEME_WATER_DROP = "water-drop";
const PET_THEME_ANIME_GIRL = "anime-girl";
const PET_THEME_BLUE_RACHEL = "blue-rachel";
const PET_THEME_SILVER_STAR = "silver-star";

const PET_THEMES = [
  {
    id: PET_THEME_WATER_DROP,
    name: "软萌水滴",
    badge: "💧",
    label: "💧 软萌水滴",
    description: "元气满满的矢量水滴宝宝，会眨眼、呼吸和撒星光",
    kind: "vector",
    windowWidth: 250,
    windowHeight: 190,
    dialogues: {
      greeting: "嗨！我会按时提醒你喝水哟 💧",
      reminding: "💧 该喝口水啦~",
      drink: (ml) => `咕嘟咕嘟 +${ml}ml!`,
      snooze: (mins) => `好哒，${mins}分钟后再叫你`,
    },
  },
  {
    id: PET_THEME_ANIME_GIRL,
    name: "可爱小雫",
    badge: "🎀",
    label: "🎀 可爱小雫",
    description: "冰蓝双马尾水系少女，开朗元气陪伴日常补水",
    kind: "sprite",
    windowWidth: 250,
    windowHeight: 260,
    dialogues: {
      greeting: "嗨！我是小雫，会陪你按时喝水哟 💙",
      reminding: "💧 休息一下，该喝水啦~",
      drink: (ml) => `喝水真棒 +${ml}ml ✨`,
      snooze: (mins) => `好哒，${mins}分钟后再叫你`,
    },
  },
  {
    id: PET_THEME_BLUE_RACHEL,
    name: "清冷瑞秋",
    badge: "🦋",
    label: "🦋 清冷瑞秋",
    description: "淡冰蓝长直发清冷少女，安静守候、准时递水",
    kind: "sprite",
    windowWidth: 250,
    windowHeight: 260,
    dialogues: {
      greeting: "……你好。我会按时提醒你喝水的。",
      reminding: "💧 ……时间到了，请喝水。",
      drink: (ml) => `……嗯，+${ml}ml，很好。`,
      snooze: (mins) => `……好，${mins}分钟后再叫你。`,
    },
  },
  {
    id: PET_THEME_SILVER_STAR,
    name: "银发星姬",
    badge: "💎",
    label: "💎 银发星姬",
    description: "银白长发绯红眼眸的未来风少女，甜美元气陪伴补水",
    kind: "sprite",
    windowWidth: 250,
    windowHeight: 260,
    dialogues: {
      greeting: "耶~ 我是银发星姬，记得按时补水哦 ✌️",
      reminding: "💧 补水充能时间到！来喝一口吧~",
      drink: (ml) => `能量补充 +${ml}ml！超棒的 ✨`,
      snooze: (mins) => `收到~ ${mins}分钟后再提醒你 💎`,
    },
  },
];

const PET_THEME_MAP = Object.fromEntries(PET_THEMES.map((t) => [t.id, t]));
const PET_THEMES_ORDER = PET_THEMES.map((t) => t.id);
const VALID_PET_THEMES = new Set(PET_THEMES_ORDER);

function getThemeMeta(themeId) {
  return PET_THEME_MAP[themeId] || PET_THEME_MAP[PET_THEME_WATER_DROP];
}

function nextPetTheme(currentId) {
  const idx = PET_THEMES_ORDER.indexOf(currentId);
  if (idx < 0) return PET_THEME_WATER_DROP;
  return PET_THEMES_ORDER[(idx + 1) % PET_THEMES_ORDER.length];
}

module.exports = {
  PET_THEME_WATER_DROP,
  PET_THEME_ANIME_GIRL,
  PET_THEME_BLUE_RACHEL,
  PET_THEME_SILVER_STAR,
  PET_THEMES,
  PET_THEMES_ORDER,
  VALID_PET_THEMES,
  getThemeMeta,
  nextPetTheme,
};

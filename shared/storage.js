// Helpers sobre chrome.storage.local. Toda la fuente de verdad vive aquí:
// el service worker de MV3 es efímero y no puede guardar estado en memoria.

export const DEFAULTS = {
  settings: {
    blockedSites: [
      "youtube.com",
      "twitter.com",
      "x.com",
      "reddit.com",
      "twitch.tv",
      "facebook.com",
      "instagram.com",
      "tiktok.com"
    ],
    missionDurations: [25, 50],
    bypass: { waitSeconds: 45, minChars: 80, accessMinutes: 10 },
    dailyMission: { enabled: false, time: "09:00", minutes: 25 }
  },
  session: null,
  progress: {
    xp: 0,
    level: 1,
    streak: { days: 0, lastMissionDate: null },
    stats: { missionsCompleted: 0, blocksResisted: 0, bypasses: 0, minutesFocused: 0 },
    achievements: [],
    history: {}
  }
};

export const XP = { resist: 15, missionComplete: 50, bypass: -30 };

export const MAX_DURATIONS = 3;

// Sanea la lista de duraciones de misión: acepta un string "25, 50" o un
// array. Solo enteros positivos (sin 0, negativos ni decimales), sin
// duplicados y con un máximo de MAX_DURATIONS valores. Si no queda ninguno
// válido, vuelve al valor por defecto.
export function sanitizeDurations(raw) {
  const tokens = Array.isArray(raw)
    ? raw
    : String(raw ?? "").split(",").map((s) => s.trim()).filter((s) => s !== "");
  const valid = [];
  for (const t of tokens) {
    const n = typeof t === "number" ? t : (/^\d+$/.test(t) ? Number(t) : NaN);
    if (Number.isInteger(n) && n > 0 && !valid.includes(n)) valid.push(n);
  }
  return valid.length ? valid.slice(0, MAX_DURATIONS) : [...DEFAULTS.settings.missionDurations];
}

export async function getState() {
  const stored = await chrome.storage.local.get(["settings", "session", "progress"]);
  // structuredClone: los llamadores mutan el resultado en sitio; sin copia
  // profunda, las refs anidadas de DEFAULTS se contaminarían.
  const defaults = structuredClone(DEFAULTS);
  return {
    settings: { ...defaults.settings, ...stored.settings },
    session: stored.session ?? null,
    progress: { ...defaults.progress, ...stored.progress }
  };
}

export function setState(partial) {
  return chrome.storage.local.set(partial);
}

export function levelForXp(xp) {
  return Math.floor(Math.sqrt(xp / 100)) + 1;
}

// XP necesario para alcanzar un nivel dado: inversa de levelForXp.
export function xpForLevel(level) {
  return Math.pow(level - 1, 2) * 100;
}

export const TITLES = [
  [1, "Aprendiz del Foco"],
  [3, "Escudero Atento"],
  [5, "Caballero de la Concentración"],
  [8, "Paladín de la Productividad"],
  [12, "Maestro de la Misión"],
  [18, "Leyenda del Foco"]
];

export function titleForLevel(level) {
  let title = TITLES[0][1];
  for (const [min, name] of TITLES) if (level >= min) title = name;
  return title;
}

export const ACHIEVEMENTS = [
  { id: "first-mission", name: "Primer paso", desc: "Completa tu primera misión", test: (p) => p.stats.missionsCompleted >= 1 },
  { id: "missions-5", name: "Veterano", desc: "Completa 5 misiones", test: (p) => p.stats.missionsCompleted >= 5 },
  { id: "missions-25", name: "Cruzado", desc: "Completa 25 misiones", test: (p) => p.stats.missionsCompleted >= 25 },
  { id: "streak-3", name: "Llama encendida", desc: "Racha de 3 días", test: (p) => p.streak.days >= 3 },
  { id: "streak-7", name: "Hoguera eterna", desc: "Racha de 7 días", test: (p) => p.streak.days >= 7 },
  { id: "streak-30", name: "Fénix", desc: "Racha de 30 días", test: (p) => p.streak.days >= 30 },
  { id: "resist-10", name: "Voluntad de hierro", desc: "Resiste 10 bloqueos", test: (p) => p.stats.blocksResisted >= 10 },
  { id: "resist-100", name: "Muralla", desc: "Resiste 100 bloqueos", test: (p) => p.stats.blocksResisted >= 100 },
  { id: "level-5", name: "Caballero", desc: "Alcanza el nivel 5", test: (p) => p.level >= 5 },
  { id: "level-10", name: "Campeón", desc: "Alcanza el nivel 10", test: (p) => p.level >= 10 },
  { id: "pure-10", name: "Honor intacto", desc: "10 misiones completadas sin usar ningún bypass", test: (p) => p.stats.missionsCompleted >= 10 && p.stats.bypasses === 0 },
  { id: "hours-1", name: "Primera vela", desc: "1 hora de foco acumulada", test: (p) => (p.stats.minutesFocused ?? 0) >= 60 },
  { id: "hours-10", name: "Guardián del tiempo", desc: "10 horas de foco acumuladas", test: (p) => (p.stats.minutesFocused ?? 0) >= 600 },
  { id: "hours-50", name: "Señor de las horas", desc: "50 horas de foco acumuladas", test: (p) => (p.stats.minutesFocused ?? 0) >= 3000 }
];

// Devuelve los logros recién desbloqueados y los añade a progress.achievements.
export function checkAchievements(progress) {
  const unlocked = [];
  for (const a of ACHIEVEMENTS) {
    if (!progress.achievements.includes(a.id) && a.test(progress)) {
      progress.achievements.push(a.id);
      unlocked.push(a);
    }
  }
  return unlocked;
}

/** Formatea un objeto Date local como YYYY-MM-DD. */
export function formatLocalDate(d) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

// Fecha local YYYY-MM-DD. daysAgo usa el constructor local de Date, que
// normaliza "día - n" correctamente incluso cruzando meses y cambios de
// horario (un día de 23/25 h no descuadra el cálculo).
export function dateStr(daysAgo = 0) {
  const now = new Date();
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - daysAgo);
  return formatLocalDate(d);
}

export function todayStr() {
  return dateStr(0);
}

// Próximo Date.now()-timestamp en que toca la misión diaria para "HH:MM"
// local: hoy si aún no pasó, mañana si ya pasó.
export function nextDailyOccurrence(timeStr, now = new Date()) {
  const [h, m] = timeStr.split(":").map(Number);
  const next = new Date(now.getFullYear(), now.getMonth(), now.getDate(), h, m, 0, 0);
  if (next <= now) next.setDate(next.getDate() + 1);
  return next.getTime();
}

// Registra una misión completada en el log diario y poda entradas con más
// de `keepDays` días (el popup solo muestra 7; 60 da margen sin crecer sin tope).
export function recordMissionInHistory(progress, dateKey, minutes, keepDays = 60) {
  progress.history = progress.history ?? {};
  const day = progress.history[dateKey] ?? { missions: 0, minutes: 0 };
  day.missions += 1;
  day.minutes += minutes;
  progress.history[dateKey] = day;
  const cutoff = dateStr(keepDays);
  for (const key of Object.keys(progress.history)) {
    if (key < cutoff) delete progress.history[key]; // YYYY-MM-DD ordena lexicográficamente
  }
}

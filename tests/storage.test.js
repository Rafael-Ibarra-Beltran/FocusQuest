import { test } from "node:test";
import assert from "node:assert/strict";
import {
  levelForXp,
  xpForLevel,
  titleForLevel,
  checkAchievements,
  todayStr,
  dateStr,
  formatLocalDate,
  recordMissionInHistory,
  nextDailyOccurrence,
  sanitizeDurations,
  MAX_DURATIONS,
  DEFAULTS
} from "../shared/storage.js";

// --- Duraciones de misión ---
test("sanitizeDurations: acepta hasta 3 enteros positivos desde string", () => {
  assert.deepEqual(sanitizeDurations("25, 50, 90"), [25, 50, 90]);
});

test("sanitizeDurations: recorta a un máximo de 3", () => {
  assert.equal(MAX_DURATIONS, 3);
  assert.deepEqual(sanitizeDurations("10, 20, 30, 40, 50"), [10, 20, 30]);
});

test("sanitizeDurations: rechaza 0, negativos y decimales", () => {
  assert.deepEqual(sanitizeDurations("0, -5, 2.5, 25"), [25]);
  assert.deepEqual(sanitizeDurations([0, -5, 2.5, 25]), [25]);
});

test("sanitizeDurations: elimina duplicados y basura no numérica", () => {
  assert.deepEqual(sanitizeDurations("25, 25, abc, 50"), [25, 50]);
});

test("sanitizeDurations: vacío o todo inválido vuelve al default", () => {
  assert.deepEqual(sanitizeDurations(""), DEFAULTS.settings.missionDurations);
  assert.deepEqual(sanitizeDurations("-1, 0, x"), DEFAULTS.settings.missionDurations);
  assert.deepEqual(sanitizeDurations(null), DEFAULTS.settings.missionDurations);
  assert.deepEqual(sanitizeDurations([]), DEFAULTS.settings.missionDurations);
});

// --- Inversión nivel/XP ---
test("levelForXp(xpForLevel(level)) === level para niveles 1..30", () => {
  for (let level = 1; level <= 30; level++) {
    assert.equal(levelForXp(xpForLevel(level)), level, `fallo en nivel ${level}`);
  }
});

test("levelForXp(xpForLevel(level) - 1) === level - 1 para niveles 2..30", () => {
  for (let level = 2; level <= 30; level++) {
    assert.equal(levelForXp(xpForLevel(level) - 1), level - 1, `fallo en nivel ${level}`);
  }
});

// --- Valores ancla ---
test("levelForXp(0) === 1", () => {
  assert.equal(levelForXp(0), 1);
});

test("levelForXp(100) === 2", () => {
  assert.equal(levelForXp(100), 2);
});

test("xpForLevel(1) === 0", () => {
  assert.equal(xpForLevel(1), 0);
});

// --- titleForLevel ---
test("nivel 1 → 'Aprendiz del Foco'", () => {
  assert.equal(titleForLevel(1), "Aprendiz del Foco");
});

test("nivel 4 → 'Escudero Atento'", () => {
  assert.equal(titleForLevel(4), "Escudero Atento");
});

test("nivel 18 → 'Leyenda del Foco'", () => {
  assert.equal(titleForLevel(18), "Leyenda del Foco");
});

test("nivel 99 → 'Leyenda del Foco'", () => {
  assert.equal(titleForLevel(99), "Leyenda del Foco");
});

// --- checkAchievements ---
test("checkAchievements desbloquea first-mission cuando missionsCompleted === 1", () => {
  const progress = structuredClone(DEFAULTS.progress);
  progress.stats.missionsCompleted = 1;
  const unlocked = checkAchievements(progress);
  assert.equal(unlocked.length, 1);
  assert.equal(unlocked[0].id, "first-mission");
  assert.ok(progress.achievements.includes("first-mission"));
});

test("checkAchievements no re-desbloquea logros ya obtenidos", () => {
  const progress = structuredClone(DEFAULTS.progress);
  progress.stats.missionsCompleted = 1;
  checkAchievements(progress); // primera llamada
  const second = checkAchievements(progress); // segunda llamada
  assert.equal(second.length, 0);
});

test("checkAchievements incluye pure-10 con 10 misiones y 0 bypasses", () => {
  const progress = structuredClone(DEFAULTS.progress);
  progress.stats.missionsCompleted = 10;
  progress.stats.bypasses = 0;
  const unlocked = checkAchievements(progress);
  const ids = unlocked.map((a) => a.id);
  assert.ok(ids.includes("pure-10"), `esperaba pure-10 en [${ids}]`);
});

test("checkAchievements NO incluye pure-10 cuando bypasses > 0", () => {
  const progress = structuredClone(DEFAULTS.progress);
  progress.stats.missionsCompleted = 10;
  progress.stats.bypasses = 1;
  const unlocked = checkAchievements(progress);
  const ids = unlocked.map((a) => a.id);
  assert.ok(!ids.includes("pure-10"), `pure-10 no debería estar en [${ids}]`);
});

// --- Logros de horas (plan 009) ---
test("checkAchievements desbloquea hours-1 con 60 minutesFocused y no hours-10", () => {
  const progress = structuredClone(DEFAULTS.progress);
  progress.stats.minutesFocused = 60;
  const unlocked = checkAchievements(progress);
  const ids = unlocked.map((a) => a.id);
  assert.ok(ids.includes("hours-1"), `esperaba hours-1 en [${ids}]`);
  assert.ok(!ids.includes("hours-10"), `hours-10 no debería estar en [${ids}]`);
});

test("checkAchievements no lanza y no desbloquea logros de horas con minutesFocused ausente (datos viejos)", () => {
  const progress = structuredClone(DEFAULTS.progress);
  delete progress.stats.minutesFocused;
  let unlocked;
  assert.doesNotThrow(() => { unlocked = checkAchievements(progress); });
  const ids = unlocked.map((a) => a.id);
  assert.ok(!ids.includes("hours-1"), `hours-1 no debería estar en [${ids}]`);
  assert.ok(!ids.includes("hours-10"), `hours-10 no debería estar en [${ids}]`);
  assert.ok(!ids.includes("hours-50"), `hours-50 no debería estar en [${ids}]`);
});

// --- DEFAULTS no se muta (regresión plan 002) ---
test("DEFAULTS.progress.achievements permanece vacío tras todos los tests anteriores", () => {
  assert.equal(
    DEFAULTS.progress.achievements.length,
    0,
    "DEFAULTS.progress.achievements fue mutado — regresión de structuredClone"
  );
});

// --- todayStr ---
test("todayStr tiene formato YYYY-MM-DD", () => {
  assert.match(todayStr(), /^\d{4}-\d{2}-\d{2}$/);
});

test("todayStr coincide con la fecha local de hoy", () => {
  const d = new Date();
  const expected = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  assert.equal(todayStr(), expected);
});

// --- dateStr y formatLocalDate ---
test("dateStr(0) === todayStr()", () => {
  assert.equal(dateStr(0), todayStr());
});

test("dateStr(1) es exactamente un día antes que dateStr(0)", () => {
  const parse = (s) => { const [y, m, d] = s.split("-").map(Number); return new Date(y, m - 1, d); };
  const today = parse(dateStr(0));
  const yesterday = parse(dateStr(1));
  const diffMs = today - yesterday;
  assert.equal(diffMs, 24 * 60 * 60 * 1000, `diferencia esperada 1 día, obtenida ${diffMs}ms`);
});

test("formatLocalDate(new Date(2026, 0, 1)) === '2026-01-01'", () => {
  assert.equal(formatLocalDate(new Date(2026, 0, 1)), "2026-01-01");
});

test("formatLocalDate(new Date(2026, 0, 0)) === '2025-12-31' (cruce de año)", () => {
  assert.equal(formatLocalDate(new Date(2026, 0, 0)), "2025-12-31");
});

test("formatLocalDate(new Date(2026, 2, 0)) === '2026-02-28' (cruce de mes, año no bisiesto)", () => {
  assert.equal(formatLocalDate(new Date(2026, 2, 0)), "2026-02-28");
});

// --- recordMissionInHistory ---

test("recordMissionInHistory: día nuevo crea { missions: 1, minutes: 25 }", () => {
  const progress = { history: {} };
  recordMissionInHistory(progress, "2026-06-11", 25);
  assert.deepEqual(progress.history["2026-06-11"], { missions: 1, minutes: 25 });
});

test("recordMissionInHistory: mismo día dos veces acumula { missions: 2, minutes: 50 }", () => {
  const progress = { history: {} };
  recordMissionInHistory(progress, "2026-06-11", 25);
  recordMissionInHistory(progress, "2026-06-11", 25);
  assert.deepEqual(progress.history["2026-06-11"], { missions: 2, minutes: 50 });
});

test("recordMissionInHistory: poda elimina claves antiguas y conserva las recientes", () => {
  const progress = { history: { "2000-01-01": { missions: 1, minutes: 10 } } };
  recordMissionInHistory(progress, todayStr(), 5);
  assert.equal(progress.history["2000-01-01"], undefined, "clave antigua debe eliminarse");
  assert.ok(progress.history[todayStr()], "entrada de hoy debe quedar");
});

test("recordMissionInHistory: progress sin clave history no lanza", () => {
  const progress = {};
  assert.doesNotThrow(() => recordMissionInHistory(progress, todayStr(), 10));
  assert.ok(progress.history[todayStr()]);
});

// --- nextDailyOccurrence ---

test("nextDailyOccurrence: hora futura hoy → mismo día a las 09:00", () => {
  const now = new Date(2026, 5, 11, 8, 0); // 2026-06-11 08:00
  const result = nextDailyOccurrence("09:00", now);
  const expected = new Date(2026, 5, 11, 9, 0, 0, 0).getTime();
  assert.equal(result, expected);
});

test("nextDailyOccurrence: hora pasada hoy → día siguiente a las 09:00", () => {
  const now = new Date(2026, 5, 11, 10, 0); // 2026-06-11 10:00
  const result = nextDailyOccurrence("09:00", now);
  const expected = new Date(2026, 5, 12, 9, 0, 0, 0).getTime();
  assert.equal(result, expected);
});

test("nextDailyOccurrence: cruce de mes (30 jun 23:00 → 1 jul 08:00)", () => {
  const now = new Date(2026, 5, 30, 23, 0); // 2026-06-30 23:00
  const result = nextDailyOccurrence("08:00", now);
  const expected = new Date(2026, 6, 1, 8, 0, 0, 0).getTime(); // 2026-07-01
  assert.equal(result, expected);
});

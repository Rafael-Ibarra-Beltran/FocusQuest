import { getState, setState, levelForXp, ACHIEVEMENTS, sanitizeDurations } from "../shared/storage.js";

const $ = (id) => document.getElementById(id);

function normalizeDomain(line) {
  return line
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, "")
    .replace(/^www\./, "")
    .replace(/\/.*$/, "");
}

async function load() {
  const { settings } = await getState();
  $("sites").value = settings.blockedSites.join("\n");
  $("durations").value = settings.missionDurations.join(", ");
  $("wait").value = settings.bypass.waitSeconds;
  $("min-chars").value = settings.bypass.minChars;
  $("access").value = settings.bypass.accessMinutes;
  const dm = settings.dailyMission ?? { enabled: false, time: "09:00", minutes: 25 };
  $("daily-enabled").checked = !!dm.enabled;
  $("daily-time").value = dm.time ?? "09:00";
  $("daily-minutes").value = dm.minutes ?? 25;
}

$("save").addEventListener("click", async () => {
  const blockedSites = [...new Set(
    $("sites").value.split("\n").map(normalizeDomain).filter(Boolean)
  )];
  const rawDurations = $("durations").value;
  const missionDurations = sanitizeDurations(rawDurations);
  // Refleja la lista saneada en el campo y avisa si hubo que ajustarla.
  $("durations").value = missionDurations.join(", ");
  const durationsAdjusted =
    rawDurations.split(",").map((s) => s.trim()).filter(Boolean).join(", ") !==
    missionDurations.join(", ");

  await setState({
    settings: {
      blockedSites,
      missionDurations,
      bypass: {
        waitSeconds: Math.max(5, parseInt($("wait").value, 10) || 45),
        minChars: Math.max(10, parseInt($("min-chars").value, 10) || 80),
        accessMinutes: Math.max(1, parseInt($("access").value, 10) || 10)
      },
      dailyMission: {
        enabled: $("daily-enabled").checked,
        time: /^\d{2}:\d{2}$/.test($("daily-time").value) ? $("daily-time").value : "09:00",
        minutes: Math.max(1, parseInt($("daily-minutes").value, 10) || 25)
      }
    }
  });
  // Si hay misión activa, el service worker reaplica las reglas de bloqueo.
  await chrome.runtime.sendMessage({ type: "SETTINGS_CHANGED" });
  $("status").textContent = durationsAdjusted
    ? "✔ Guardado. Las duraciones se ajustaron (máx. 3 enteros positivos)."
    : "✔ Guardado. Aplica de inmediato.";
  setTimeout(() => ($("status").textContent = ""), 4000);
});

$("reset").addEventListener("click", async () => {
  const ok = confirm(
    "¿Reiniciar la aventura? Se borra TODO el progreso (XP, nivel, racha, trofeos, estadísticas y ajustes) y se cancela la misión activa si la hay."
  );
  if (!ok) return;
  await chrome.runtime.sendMessage({ type: "RESET" });
  await load(); // recarga el formulario con los valores por defecto
  $("status").textContent = "💀 Aventura reiniciada. Empiezas de cero.";
  setTimeout(() => ($("status").textContent = ""), 4000);
});

// ── Export ──────────────────────────────────────────────────────────────────
$("export").addEventListener("click", async () => {
  const { settings, progress } = await getState();
  const payload = {
    app: "focusquest",
    version: 4,
    exportedAt: new Date().toISOString(),
    settings,
    progress
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `focusquest-${new Date().toISOString().slice(0, 10)}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
});

// ── Import ───────────────────────────────────────────────────────────────────
$("import").addEventListener("click", () => {
  $("import-file").click();
});

$("import-file").addEventListener("change", async () => {
  const input = $("import-file");
  const file = input.files[0];
  if (!file) return;

  let payload;
  try {
    payload = JSON.parse(await file.text());
  } catch {
    $("status").textContent = "⚠ Archivo no válido.";
    setTimeout(() => ($("status").textContent = ""), 3000);
    input.value = "";
    return;
  }

  if (payload.app !== "focusquest" || ![1, 2, 3, 4].includes(payload.version)) {
    $("status").textContent = "⚠ Archivo no válido.";
    setTimeout(() => ($("status").textContent = ""), 3000);
    input.value = "";
    return;
  }

  const src = payload.settings ?? {};
  const prg = payload.progress ?? {};

  // Sanear settings (allowlist de claves conocidas)
  const blockedSites = [...new Set(
    Array.isArray(src.blockedSites)
      ? src.blockedSites.map(normalizeDomain).filter(Boolean)
      : []
  )];
  const missionDurations = sanitizeDurations(src.missionDurations ?? []);
  const bypass = src.bypass ?? {};
  const rawDm = src.dailyMission ?? {};
  const importedSettings = {
    blockedSites,
    missionDurations,
    bypass: {
      waitSeconds: Math.max(5, parseInt(bypass.waitSeconds, 10) || 45),
      minChars: Math.max(10, parseInt(bypass.minChars, 10) || 80),
      accessMinutes: Math.max(1, parseInt(bypass.accessMinutes, 10) || 10)
    },
    dailyMission: {
      enabled: !!rawDm.enabled,
      time: /^\d{2}:\d{2}$/.test(rawDm.time) ? rawDm.time : "09:00",
      minutes: Math.max(1, parseInt(rawDm.minutes, 10) || 25)
    }
  };

  // Sanear progress (allowlist de claves conocidas)
  const xp = Math.max(0, parseInt(prg.xp, 10) || 0);
  const level = levelForXp(xp);
  const streak = prg.streak ?? {};
  const streakDays = Math.max(0, parseInt(streak.days, 10) || 0);
  const lastMissionDate =
    typeof streak.lastMissionDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(streak.lastMissionDate)
      ? streak.lastMissionDate
      : null;
  const stats = prg.stats ?? {};
  const knownAchievementIds = new Set(ACHIEVEMENTS.map((a) => a.id));
  const achievements = Array.isArray(prg.achievements)
    ? prg.achievements.filter((id) => typeof id === "string" && knownAchievementIds.has(id))
    : [];
  // Sanear history: objeto cuyas claves sean YYYY-MM-DD y valores { missions, minutes } enteros ≥ 0
  const rawHistory = (prg.history && typeof prg.history === "object" && !Array.isArray(prg.history))
    ? prg.history : {};
  const importedHistory = {};
  for (const [k, v] of Object.entries(rawHistory)) {
    if (
      /^\d{4}-\d{2}-\d{2}$/.test(k) &&
      v && typeof v === "object" &&
      Number.isFinite(parseInt(v.missions, 10)) && parseInt(v.missions, 10) >= 0 &&
      Number.isFinite(parseInt(v.minutes, 10)) && parseInt(v.minutes, 10) >= 0
    ) {
      importedHistory[k] = {
        missions: Math.max(0, parseInt(v.missions, 10)),
        minutes: Math.max(0, parseInt(v.minutes, 10))
      };
    }
  }

  const importedProgress = {
    xp,
    level,
    streak: { days: streakDays, lastMissionDate },
    stats: {
      missionsCompleted: Math.max(0, parseInt(stats.missionsCompleted, 10) || 0),
      blocksResisted: Math.max(0, parseInt(stats.blocksResisted, 10) || 0),
      bypasses: Math.max(0, parseInt(stats.bypasses, 10) || 0),
      minutesFocused: Math.max(0, parseInt(stats.minutesFocused, 10) || 0)
    },
    achievements,
    history: importedHistory
  };

  const ok = confirm(
    "¿Importar aventura? Esto sobreescribirá tu progreso y ajustes actuales. No se puede deshacer."
  );
  if (!ok) {
    input.value = "";
    return;
  }

  await setState({ settings: importedSettings, progress: importedProgress });
  await chrome.runtime.sendMessage({ type: "SETTINGS_CHANGED" });
  await load();
  $("status").textContent = "✔ Aventura importada.";
  setTimeout(() => ($("status").textContent = ""), 3000);
  input.value = "";
});

load();

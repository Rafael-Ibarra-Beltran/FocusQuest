import { levelForXp, xpForLevel, titleForLevel, ACHIEVEMENTS, dateStr } from "../shared/storage.js";

const $ = (id) => document.getElementById(id);
let timerId = null;

function send(msg) {
  return chrome.runtime.sendMessage(msg);
}

function fmtMinutes(min) {
  return min >= 60 ? `${Math.floor(min / 60)} h ${min % 60} min` : `${min} min`;
}

function fmt(ms) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function renderWeek(history) {
  const container = $("week");
  container.innerHTML = "";
  // Build array of last 7 days: index 0 = 6 days ago, index 6 = today
  const days = Array.from({ length: 7 }, (_, i) => dateStr(6 - i));
  const maxMinutes = Math.max(1, ...days.map((key) => (history[key]?.minutes ?? 0)));

  for (const key of days) {
    const entry = history[key];
    const minutes = entry?.minutes ?? 0;
    const missions = entry?.missions ?? 0;
    const heightPct = minutes > 0 ? Math.max(10, Math.round((minutes / maxMinutes) * 100)) : 0;

    // Label: narrow weekday initial from date parts
    const [y, m, d] = key.split("-").map(Number);
    const label = new Date(y, m - 1, d).toLocaleDateString("es", { weekday: "narrow" });
    const tooltip = missions > 0 ? `${missions} misiones · ${minutes} min` : "Sin misiones";

    const col = document.createElement("div");
    col.className = "week-day";
    col.title = tooltip;

    const barWrap = document.createElement("div");
    barWrap.className = "week-bar-wrap";

    const bar = document.createElement("div");
    bar.className = missions > 0 ? "week-bar has-data" : "week-bar";
    bar.style.height = minutes > 0 ? `${heightPct}%` : "4px";

    const lbl = document.createElement("span");
    lbl.className = "week-label";
    lbl.textContent = label;

    barWrap.appendChild(bar);
    col.appendChild(barWrap);
    col.appendChild(lbl);
    container.appendChild(col);
  }
}

function renderProgress(progress) {
  const level = progress.level ?? levelForXp(progress.xp);
  const base = xpForLevel(level);
  const next = xpForLevel(level + 1);
  const pct = Math.min(100, ((progress.xp - base) / (next - base)) * 100);

  $("char-title").textContent = titleForLevel(level);
  $("char-level").textContent = `Nv. ${level}`;
  $("xp-fill").style.width = `${pct}%`;
  $("xp-text").textContent = `${progress.xp} XP (${next - progress.xp} para subir)`;
  $("streak-days").textContent = `racha: ${progress.streak.days}`;

  $("medals").innerHTML = "";
  const achieved = progress.achievements ?? [];
  const allDone = ACHIEVEMENTS.every((a) => achieved.includes(a.id));
  if (allDone) {
    // Salón completo: una sola medalla grande con el conteo total.
    const img = document.createElement("img");
    img.src = "../assets/sprites/medal.svg";
    img.className = "medal medal-grand";
    img.alt = "Todos los trofeos";
    const text = document.createElement("span");
    text.className = "medal-count";
    text.textContent = `${achieved.length} / ${ACHIEVEMENTS.length} trofeos. ¡Salón completo!`;
    $("medals").append(img, text);
  } else {
    for (const a of ACHIEVEMENTS) {
      const unlocked = achieved.includes(a.id);
      const img = document.createElement("img");
      img.src = "../assets/sprites/medal.svg";
      img.className = unlocked ? "medal" : "medal locked";
      img.title = `${a.name} — ${a.desc}${unlocked ? "" : " (bloqueado)"}`;
      img.alt = a.name;
      $("medals").appendChild(img);
    }
  }

  renderWeek(progress.history ?? {});

  $("stats").innerHTML = "";
  for (const [label, value] of [
    ["misiones", progress.stats.missionsCompleted],
    ["resistidos", progress.stats.blocksResisted],
    ["bypasses", progress.stats.bypasses],
    ["foco", fmtMinutes(progress.stats.minutesFocused ?? 0)]
  ]) {
    const span = document.createElement("span");
    span.textContent = `${label}: ${value}`;
    $("stats").appendChild(span);
  }
}

function renderSession(session) {
  const active = session && Date.now() < session.endsAt;
  $("mission-idle").hidden = !!active;
  $("mission-active").hidden = !active;
  clearInterval(timerId);
  if (!active) return;

  const tick = () => {
    const left = session.endsAt - Date.now();
    if (left <= 0) {
      clearInterval(timerId);
      refresh();
      return;
    }
    $("time-left").textContent = fmt(left);
    const total = session.endsAt - session.startedAt;
    $("mission-fill").style.width = `${((total - left) / total) * 100}%`;
  };
  tick();
  timerId = setInterval(tick, 1000);
}

function renderDurations(settings) {
  const row = $("durations");
  row.innerHTML = "";
  for (const minutes of settings.missionDurations) {
    const btn = document.createElement("button");
    btn.className = "btn";
    btn.textContent = `${minutes} min`;
    btn.addEventListener("click", async () => {
      const res = await send({ type: "START_MISSION", minutes });
      if (res.error) alert(res.error);
      refresh();
    });
    row.appendChild(btn);
  }
}

async function refresh() {
  const state = await send({ type: "GET_STATE" });
  renderProgress(state.progress);
  renderDurations(state.settings);
  renderSession(state.session);
}

$("abandon").addEventListener("click", async () => {
  await send({ type: "ABANDON_MISSION" });
  refresh();
});

$("open-options").addEventListener("click", () => chrome.runtime.openOptionsPage());

refresh();

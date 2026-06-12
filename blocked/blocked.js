import { findBlockedDomain } from "../shared/domains.js";

const $ = (id) => document.getElementById(id);
const send = (msg) => chrome.runtime.sendMessage(msg);

// El redirect de DNR no urlencodea la URL original, así que un "&" en ella
// rompería URLSearchParams. Se toma todo lo que sigue a "from=" tal cual.
const rawFrom = location.search.startsWith("?from=")
  ? location.search.slice("?from=".length)
  : "";
// Solo se navega a URLs http(s): blocked.html es accesible desde la web y
// un "from" malicioso (javascript:, data:) se ejecutaría con privilegios.
const fromUrl = /^https?:\/\//i.test(rawFrom) ? rawFrom : "";

// window.close() falla en pestañas que no abrió un script; al ser página de
// extensión podemos cerrar la pestaña vía chrome.tabs.
async function closeTab() {
  try {
    const tab = await chrome.tabs.getCurrent();
    if (tab?.id != null) {
      await chrome.tabs.remove(tab.id);
      return;
    }
  } catch {}
  history.back();
}
let blockedDomain = "";
let settings = null;
let resistRecorded = false;
let inBypassFlow = false;

function fmt(ms) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

function show(stepId) {
  for (const el of document.querySelectorAll(".step")) el.hidden = el.id !== stepId;
}

// Solo cuenta como "resistido" si la página estuvo visible unos segundos
// y el usuario no completó el bypass: evita inflar XP con redirects fugaces.
let visibleEnough = false;
setTimeout(() => { visibleEnough = true; }, 5000);

async function recordResist() {
  if (resistRecorded || !visibleEnough) return;
  resistRecorded = true;
  const res = await send({ type: "RESIST", domain: blockedDomain });
  if (res?.xpGained) {
    $("xp-note").textContent = `+${res.xpGained} XP por resistir la tentación`;
  } else {
    $("xp-note").textContent = "El guardián asiente. Tu honor ya fue contado en esta misión.";
  }
  $("xp-note").hidden = false;
}

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "hidden" && !inBypassFlow) recordResist();
});

async function init() {
  const state = await send({ type: "GET_STATE" });
  settings = state.settings;
  blockedDomain = findBlockedDomain(fromUrl, settings.blockedSites) ?? "";
  if (blockedDomain) $("domain").textContent = blockedDomain;

  if (state.session) {
    const tick = () => {
      const left = state.session.endsAt - Date.now();
      $("time-left").textContent = fmt(left);
      if (left <= 0 && fromUrl) location.href = fromUrl; // misión terminada
    };
    tick();
    setInterval(tick, 1000);
  }
}

$("retreat").addEventListener("click", async () => {
  visibleEnough = true;
  await recordResist(); // pinta la nota de XP antes de cerrar
  setTimeout(closeTab, 900);
});

$("negotiate").addEventListener("click", () => {
  inBypassFlow = true;
  show("step-wait");
  const total = settings.bypass.waitSeconds * 1000;
  const start = Date.now();
  const interval = setInterval(() => {
    const elapsed = Date.now() - start;
    $("wait-fill").style.width = `${Math.min(100, (elapsed / total) * 100)}%`;
    $("wait-text").textContent = `${Math.max(0, Math.ceil((total - elapsed) / 1000))} s`;
    if (elapsed >= total) {
      clearInterval(interval);
      show("step-justify");
      $("chars-left").textContent = `Mínimo ${settings.bypass.minChars} caracteres.`;
    }
  }, 250);
});

for (const id of ["cancel-wait", "cancel-justify"]) {
  $(id).addEventListener("click", async () => {
    inBypassFlow = false;
    show("step-choice");
    visibleEnough = true;
    await recordResist();
  });
}

$("reason").addEventListener("paste", (e) => e.preventDefault());
$("reason").addEventListener("drop", (e) => e.preventDefault());
$("reason").addEventListener("input", () => {
  const missing = settings.bypass.minChars - $("reason").value.trim().length;
  $("confirm").disabled = missing > 0;
  $("chars-left").textContent =
    missing > 0 ? `Te faltan ${missing} caracteres.` : "El guardián escucha tu súplica…";
});

$("confirm").addEventListener("click", async () => {
  if (!blockedDomain) return;
  $("confirm").disabled = true;
  let res;
  try {
    res = await send({ type: "BYPASS", domain: blockedDomain });
  } catch (e) {
    res = { error: "No se pudo contactar al guardián. Inténtalo de nuevo." };
  }
  if (res?.error) {
    $("chars-left").textContent = `⚠ ${res.error}`;
    $("confirm").disabled = false;
    return;
  }
  location.href = fromUrl || `https://${blockedDomain}`;
});

init();

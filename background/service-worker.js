import {
  getState,
  setState,
  levelForXp,
  todayStr,
  dateStr,
  checkAchievements,
  recordMissionInHistory,
  nextDailyOccurrence,
  XP
} from "../shared/storage.js";
import { domainRegex, findBlockedDomain } from "../shared/domains.js";

const BLOCK_RULE_BASE = 1000; // reglas de redirect, una por dominio
const ALLOW_RULE_BASE = 2000; // excepciones temporales por bypass
const MISSION_ALARM = "mission-end";
const BADGE_ALARM = "badge-tick";
const BYPASS_ALARM_PREFIX = "bypass-expire:";
const DAILY_ALARM = "daily-mission";
const DAILY_NOTIFICATION = "daily-mission-invite";

// ---------- Reglas declarativeNetRequest ----------

function blockRule(domain, index) {
  const blockedUrl = chrome.runtime.getURL("blocked/blocked.html");
  return {
    id: BLOCK_RULE_BASE + index,
    priority: 1,
    action: {
      type: "redirect",
      redirect: { regexSubstitution: `${blockedUrl}?from=\\0` }
    },
    condition: {
      regexFilter: domainRegex(domain),
      resourceTypes: ["main_frame"]
    }
  };
}

function allowRule(domain, index) {
  return {
    id: ALLOW_RULE_BASE + index,
    priority: 10,
    action: { type: "allow" },
    condition: {
      regexFilter: domainRegex(domain),
      resourceTypes: ["main_frame"]
    }
  };
}

async function clearAllRules() {
  const existing = await chrome.declarativeNetRequest.getDynamicRules();
  if (existing.length) {
    await chrome.declarativeNetRequest.updateDynamicRules({
      removeRuleIds: existing.map((r) => r.id)
    });
  }
}

// Reaplica desde cero las reglas de bloqueo y las excepciones vigentes.
// Los IDs dependen del índice en blockedSites, así que ante cualquier
// cambio de lista hay que reconstruir todo, no parchear.
async function applyBlockRules(blockedSites, tempAllowed = {}) {
  await clearAllRules();
  const now = Date.now();
  const addRules = blockedSites.map(blockRule);
  for (const [domain, expiresAt] of Object.entries(tempAllowed)) {
    const index = blockedSites.indexOf(domain);
    if (index !== -1 && expiresAt > now) addRules.push(allowRule(domain, index));
  }
  await chrome.declarativeNetRequest.updateDynamicRules({ addRules });
}

// ---------- Capa 2 de bloqueo: pestañas ----------
// DNR no basta: en sitios con service worker propio (x.com, reddit, facebook)
// la navegación la sirve su SW y el redirect de DNR se cuelga o no aplica, y
// la navegación interna de una SPA nunca toca la red. Esta capa vigila las
// URLs de las pestañas y redirige lo que DNR deje pasar; también bloquea
// pestañas que ya estaban abiertas al iniciar la misión.

async function enforceOnTab(tabId, url) {
  if (!url || !/^https?:/i.test(url)) return;
  const { settings, session } = await getState();
  if (!session || Date.now() >= session.endsAt) return;
  const domain = findBlockedDomain(url, settings.blockedSites);
  if (!domain) return;
  const allowedUntil = session.tempAllowed[domain];
  if (allowedUntil && allowedUntil > Date.now()) return;
  const blockedUrl = `${chrome.runtime.getURL("blocked/blocked.html")}?from=${url}`;
  try {
    await chrome.tabs.update(tabId, { url: blockedUrl });
  } catch {} // la pestaña pudo cerrarse mientras tanto
}

// Dispara con la URL destino ANTES de que la navegación se confirme: es la
// única señal fiable cuando el redirect de DNR se cuelga en sitios con
// service worker propio (la pestaña gira para siempre y tab.url nunca cambia).
// tabs.update desde aquí cancela esa navegación colgada.
chrome.webNavigation.onBeforeNavigate.addListener((details) => {
  if (details.frameId === 0) enforceOnTab(details.tabId, details.url);
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo, tab) => {
  const url = changeInfo.url ?? tab.pendingUrl ?? (changeInfo.status === "loading" ? tab.url : null);
  if (url) enforceOnTab(tabId, url);
});

// Revisa todas las pestañas abiertas (al iniciar misión, cambiar la lista
// o expirar un bypass).
async function sweepOpenTabs() {
  const tabs = await chrome.tabs.query({ url: ["http://*/*", "https://*/*"] });
  await Promise.all(tabs.map((t) => enforceOnTab(t.id, t.pendingUrl ?? t.url ?? "")));
}

// ---------- Badge ----------

async function updateBadge() {
  const { session } = await getState();
  if (!session || Date.now() >= session.endsAt) {
    await chrome.action.setBadgeText({ text: "" });
    return;
  }
  const minutes = Math.ceil((session.endsAt - Date.now()) / 60_000);
  await chrome.action.setBadgeBackgroundColor({ color: "#c8881e" });
  await chrome.action.setBadgeText({ text: `${minutes}m` });
}

// ---------- Notificaciones ----------

function notify(title, message) {
  chrome.notifications.create({
    type: "basic",
    iconUrl: chrome.runtime.getURL("assets/icon128.png"),
    title,
    message
  });
}

function notifyAchievements(unlocked) {
  for (const a of unlocked) {
    notify(`🏅 Logro: ${a.name}`, a.desc);
  }
}

// ---------- Misión diaria ----------

async function scheduleDailyMission() {
  const { settings } = await getState();
  await chrome.alarms.clear(DAILY_ALARM);
  if (settings.dailyMission?.enabled) {
    chrome.alarms.create(DAILY_ALARM, { when: nextDailyOccurrence(settings.dailyMission.time) });
  }
}

// El listener debe registrarse en el top-level del SW (patrón MV3).
chrome.notifications.onClicked.addListener(async (id) => {
  if (id !== DAILY_NOTIFICATION) return;
  chrome.notifications.clear(id);
  const { settings, session } = await getState();
  if (!session) {
    startMission(settings.dailyMission?.minutes ?? 25);
  }
});

// ---------- Misiones ----------

async function startMission(minutes) {
  const { settings } = await getState();
  if (!settings.blockedSites.length) {
    return { error: "No hay sitios en la lista de bloqueo." };
  }
  const now = Date.now();
  const session = {
    startedAt: now,
    endsAt: now + minutes * 60_000,
    bypassesUsed: 0,
    tempAllowed: {},
    resistedDomains: {}
  };
  await applyBlockRules(settings.blockedSites);
  await setState({ session });
  chrome.alarms.create(MISSION_ALARM, { when: session.endsAt });
  chrome.alarms.create(BADGE_ALARM, { periodInMinutes: 1 });
  await updateBadge();
  await sweepOpenTabs(); // bloquea también lo que ya estaba abierto
  return { ok: true, session };
}

async function endMission(completed) {
  const { session, progress } = await getState();
  if (!session) return { ok: true };

  await clearAllRules();
  chrome.alarms.clear(MISSION_ALARM);
  chrome.alarms.clear(BADGE_ALARM);
  for (const domain of Object.keys(session.tempAllowed ?? {})) {
    chrome.alarms.clear(BYPASS_ALARM_PREFIX + domain);
  }
  await chrome.action.setBadgeText({ text: "" });

  if (completed) {
    const minutes = Math.round((session.endsAt - session.startedAt) / 60_000);
    progress.xp += XP.missionComplete;
    progress.stats.missionsCompleted += 1;
    progress.stats.minutesFocused = (progress.stats.minutesFocused ?? 0) + minutes;
    recordMissionInHistory(progress, todayStr(), minutes);
    updateStreakOnComplete(progress, session);
  }
  const prevLevel = progress.level;
  progress.level = levelForXp(progress.xp);
  const unlocked = checkAchievements(progress);
  await setState({ session: null, progress });

  if (completed) {
    notify(
      "⚔ Misión cumplida",
      `+${XP.missionComplete} XP · Nivel ${progress.level} · 🔥 racha: ${progress.streak.days}`
    );
    if (progress.level > prevLevel) {
      notify("⬆ ¡Subiste de nivel!", `Ahora eres nivel ${progress.level}.`);
    }
    notifyAchievements(unlocked);
  }
  return { ok: true, completed };
}

function updateStreakOnComplete(progress, session) {
  if (session.bypassesUsed > 0) return; // una misión con bypass no suma racha
  const today = todayStr();
  const last = progress.streak.lastMissionDate;
  if (last === today) return;
  const yStr = dateStr(1);
  progress.streak.days = last === yStr ? progress.streak.days + 1 : 1;
  progress.streak.lastMissionDate = today;
}

// ---------- Bypass y resistencias ----------

async function grantBypass(domain) {
  const { settings, session, progress } = await getState();
  if (!session) return { error: "No hay misión activa." };
  const index = settings.blockedSites.indexOf(domain);
  if (index === -1) return { error: `${domain} no está en la lista.` };

  const expiresAt = Date.now() + settings.bypass.accessMinutes * 60_000;
  session.bypassesUsed += 1;
  session.tempAllowed[domain] = expiresAt;
  progress.xp = Math.max(0, progress.xp + XP.bypass);
  progress.level = levelForXp(progress.xp);
  progress.stats.bypasses += 1;
  progress.streak.days = 0; // el bypass rompe la racha

  await chrome.declarativeNetRequest.updateDynamicRules({
    removeRuleIds: [ALLOW_RULE_BASE + index],
    addRules: [allowRule(domain, index)]
  });
  chrome.alarms.create(BYPASS_ALARM_PREFIX + domain, { when: expiresAt });
  await setState({ session, progress });
  return { ok: true, expiresAt };
}

async function expireBypass(domain) {
  const { settings, session } = await getState();
  const index = settings.blockedSites.indexOf(domain);
  if (index !== -1) {
    await chrome.declarativeNetRequest.updateDynamicRules({
      removeRuleIds: [ALLOW_RULE_BASE + index]
    });
  }
  if (session?.tempAllowed) {
    delete session.tempAllowed[domain];
    await setState({ session });
    await sweepOpenTabs(); // re-bloquea pestañas del dominio cuyo permiso expiró
  }
}

async function recordResist(domain) {
  const { session, progress } = await getState();
  // El XP por resistir se otorga una vez por dominio por misión: sin cap,
  // visitar y retirarse en bucle inflaría la economía de XP.
  const eligible = !!session && !!domain && !session.resistedDomains?.[domain];
  progress.stats.blocksResisted += 1;
  let xpGained = 0;
  if (eligible) {
    xpGained = XP.resist;
    progress.xp += xpGained;
    progress.level = levelForXp(progress.xp);
    session.resistedDomains = session.resistedDomains ?? {};
    session.resistedDomains[domain] = true;
  }
  const unlocked = checkAchievements(progress);
  await setState(eligible ? { session, progress } : { progress });
  notifyAchievements(unlocked);
  return { ok: true, xpGained };
}

// Reset total: termina la misión si la hay y borra todo el almacenamiento
// (progreso, logros, racha y ajustes vuelven a los valores por defecto).
async function resetAll() {
  await clearAllRules();
  await chrome.alarms.clearAll();
  await chrome.action.setBadgeText({ text: "" });
  await chrome.storage.local.clear();
  return { ok: true };
}

// Tras guardar opciones: si hay misión activa, reaplicar reglas con la
// lista nueva (los IDs por índice quedarían desalineados si no).
async function settingsChanged() {
  const { settings, session } = await getState();
  await scheduleDailyMission(); // aplica aunque no haya misión activa
  if (!session) return { ok: true };
  // Limpia excepciones de dominios que ya no están en la lista.
  for (const domain of Object.keys(session.tempAllowed)) {
    if (!settings.blockedSites.includes(domain)) {
      delete session.tempAllowed[domain];
      chrome.alarms.clear(BYPASS_ALARM_PREFIX + domain);
    }
  }
  await applyBlockRules(settings.blockedSites, session.tempAllowed);
  await setState({ session });
  await sweepOpenTabs();
  return { ok: true };
}

// ---------- Eventos ----------

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name === MISSION_ALARM) {
    endMission(true);
  } else if (alarm.name === BADGE_ALARM) {
    updateBadge();
  } else if (alarm.name.startsWith(BYPASS_ALARM_PREFIX)) {
    expireBypass(alarm.name.slice(BYPASS_ALARM_PREFIX.length));
  } else if (alarm.name === DAILY_ALARM) {
    await scheduleDailyMission(); // reprograma para mañana
    const { settings, session } = await getState();
    if (!session && settings.blockedSites.length > 0) {
      const mins = settings.dailyMission?.minutes ?? 25;
      chrome.notifications.create(DAILY_NOTIFICATION, {
        type: "basic",
        iconUrl: chrome.runtime.getURL("assets/icon128.png"),
        title: "⚔ Tu misión diaria te espera",
        message: `Pulsa para iniciar ${mins} min de foco.`
      });
    }
  }
});

// Si el navegador se cerró durante una misión, al arrancar se reconcilia:
// misión expirada → se cierra como completada; activa → se reponen alarms.
async function reconcile() {
  const { settings, session } = await getState();
  if (!session) {
    await clearAllRules();
    await chrome.action.setBadgeText({ text: "" });
    await scheduleDailyMission();
    return;
  }
  if (Date.now() >= session.endsAt) {
    await endMission(true);
    await scheduleDailyMission();
  } else {
    chrome.alarms.create(MISSION_ALARM, { when: session.endsAt });
    chrome.alarms.create(BADGE_ALARM, { periodInMinutes: 1 });
    for (const [domain, expiresAt] of Object.entries(session.tempAllowed)) {
      if (Date.now() >= expiresAt) await expireBypass(domain);
      else chrome.alarms.create(BYPASS_ALARM_PREFIX + domain, { when: expiresAt });
    }
    await applyBlockRules(settings.blockedSites, session.tempAllowed);
    await updateBadge();
    await sweepOpenTabs();
    await scheduleDailyMission();
  }
}

chrome.runtime.onStartup.addListener(reconcile);
chrome.runtime.onInstalled.addListener(reconcile);

chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
  const handlers = {
    GET_STATE: () => getState(),
    START_MISSION: () => startMission(msg.minutes),
    ABANDON_MISSION: () => endMission(false),
    BYPASS: () => grantBypass(msg.domain),
    RESIST: () => recordResist(msg.domain),
    SETTINGS_CHANGED: () => settingsChanged(),
    RESET: () => resetAll()
  };
  const handler = handlers[msg.type];
  if (!handler) return false;
  handler().then(sendResponse).catch((e) => sendResponse({ error: e.message }));
  return true; // respuesta asíncrona
});

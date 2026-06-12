// shared/domains.js
// Única definición de "URL ∈ dominio bloqueado". Las dos capas de bloqueo
// (DNR y pestañas) y la pantalla de bloqueo deben importar desde aquí.
// No cambiar la semántica sin tests que lo cubran.

function escapeRegex(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// Genera el regexFilter para declarativeNetRequest.
// Cubre dominio y subdominios, con puerto, query o fragmento pegados al
// host (youtube.com:443, youtube.com?x, youtube.com#y). Consume la URL
// completa para que \0 en regexSubstitution lleve la URL original entera.
export function domainRegex(domain) {
  return `^https?://([^/]*\\.)?${escapeRegex(domain)}(?::\\d+)?(?:[/?#].*)?$`;
}

// Devuelve el dominio de la lista que coincide con la URL dada, o null.
// Normaliza el host a minúsculas y elimina el punto final (trailing dot)
// antes de comparar.
export function findBlockedDomain(url, blockedSites) {
  let host;
  try {
    host = new URL(url).hostname.toLowerCase().replace(/\.$/, "");
  } catch {
    return null;
  }
  return blockedSites.find((d) => host === d || host.endsWith("." + d)) ?? null;
}

/* Zugriff auf die Daten: im Betrieb die Datenbank (supabase/schema.sql), sonst der Testbetrieb. */
import { CONFIG, TESTBETRIEB } from "./config.js";
import { bremse } from "./laden.js";

// Shop und Teambereich haben getrennte Anmeldungen (<html data-bereich="team">)
const SCHLUESSEL = document.documentElement.dataset.bereich === "team" ? "rc-snackbar-team" : "rc-snackbar-sitzung";
/* Kleiner Zwischenspeicher auf dem Gerät: der letzte Stand ist sofort da, während der neue lädt */
export const merk = {
  lesen(k) { try { return JSON.parse(localStorage.getItem(`rc-snackbar-merk1-${k}`)); } catch { return null; } },
  setzen(k, w) { if (TESTBETRIEB || k === "meine" && sitzung.lesen()?.merken === false) return; try { localStorage.setItem(`rc-snackbar-merk1-${k}`, JSON.stringify(w)); } catch { /* voll oder privater Modus */ } },
  weg(k) { try { localStorage.removeItem(`rc-snackbar-merk1-${k}`); } catch { /* egal */ } },
};
// merken: false (Team auf einem fremden Gerät) → nur in diesem Tab, weg beim Schließen
export const sitzung = {
  lesen() { try { return JSON.parse(sessionStorage.getItem(SCHLUESSEL) ?? localStorage.getItem(SCHLUESSEL)); } catch { return null; } },
  setzen(s) {
    merk.weg("meine");
    try {
      sessionStorage.removeItem(SCHLUESSEL); localStorage.removeItem(SCHLUESSEL);
      if (s) (s.merken === false ? sessionStorage : localStorage).setItem(SCHLUESSEL, JSON.stringify(s));
    } catch { /* privater Modus */ }
  },
};

// In einem anderen Tab ab- oder umgemeldet? Dann hier nichts Altes stehen lassen.
globalThis.addEventListener?.("storage", e => { if (e.key === SCHLUESSEL || e.key === null) location.reload(); });

export class Fehler extends Error {
  constructor(text, code) { super(text); this.code = code; }
}

async function datenbank(name, args) {
  let antwort;
  try {
    antwort = await fetch(`${CONFIG.SUPABASE_URL}/rest/v1/rpc/shop_${name}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", apikey: CONFIG.SUPABASE_KEY },
      body: JSON.stringify(args),
      signal: AbortSignal.timeout(15000),
      keepalive: ["status", "stimme", "abmelden"].includes(name),   // kommt auch an, wenn die Seite gleich danach zugeht
    });
  } catch {
    throw new Fehler("Keine Verbindung. Prüfe dein Internet und versuch es noch einmal.", "netz");
  }
  const text = await antwort.text();
  let inhalt = null;
  try { inhalt = text ? JSON.parse(text) : null; } catch { /* keine JSON-Antwort */ }
  if (antwort.ok) return inhalt;
  // Eigene Meldungen der Datenbank haben Codes, die mit P0 beginnen. Alles andere ist technisch.
  if (inhalt?.code?.startsWith("P0")) throw new Fehler(inhalt.message, inhalt.code);
  console.error(name, antwort.status, inhalt);
  throw new Fehler("Der Shop ist gerade nicht erreichbar. Versuch es später noch einmal.", "server");
}

let demo;
/* ruf("bestellen", {p_id: …}) → Funktion public.shop_bestellen. Das Token kommt automatisch dazu. */
export async function ruf(name, args = {}) {
  const offen = ["start", "anmelden", "team_anmelden"].includes(name);
  const alle = offen ? args : { p_token: sitzung.lesen()?.token ?? "", ...args };
  if (!TESTBETRIEB) return datenbank(name, alle);
  await bremse();
  demo ??= await import("./demo.js");
  return structuredClone(await demo.ruf(name, alle));
}

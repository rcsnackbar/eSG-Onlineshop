/* Kleine Helfer für beide Seiten */
import { TESTBETRIEB } from "./config.js";
import { jetztLokal, plusTage, wochentag } from "./kalender.js";
import { ruf, sitzung } from "./daten.js";

export const $ = id => document.getElementById(id);
export const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const eur = cent => (cent / 100).toFixed(2).replace(".", ",") + " €";

const TAGE = ["Sonntag", "Montag", "Dienstag", "Mittwoch", "Donnerstag", "Freitag", "Samstag"];
export const datumKurz = d => `${d.slice(8, 10)}.${d.slice(5, 7)}.`;
export const datumVoll = d => `${datumKurz(d)}${d.slice(0, 4)}`;
export function tagName(d) {
  const heute = jetztLokal().slice(0, 10);
  return (d === heute ? "Heute" : d === plusTage(heute, 1) ? "Morgen" : TAGE[wochentag(d)]) + `, ${datumKurz(d)}`;
}
export const zeitraum = s => s.von === s.bis ? datumVoll(s.von) : `${datumKurz(s.von)} bis ${datumVoll(s.bis)}`;
/* Feiertage, die ohnehin in Ferien liegen, nicht extra nennen */
export const ohneDoppelte = liste => liste.filter(s => s.art !== "feiertag" || !liste.some(f => f.art === "ferien" && f.von <= s.von && s.bis <= f.bis));
export const zeitpunkt = t => `${tagName(t.slice(0, 10))} um ${t.slice(11, 16)} Uhr`;
export const artikel = b => b.positionen.map(p => `${p.menge}× ${p.name}`).join(", ");

/* wie Object.groupBy, das ältere iPads noch nicht kennen */
export const gruppiere = (liste, f) => { const g = {}; for (const x of liste) (g[f(x)] ??= []).push(x); return g; };

let uhr;
export function meldung(text) {
  const t = $("toast");
  t.textContent = text; t.classList.add("an");
  clearTimeout(uhr); uhr = setTimeout(() => t.classList.remove("an"), 4500);
}

/* Rückfrage als eigener Dialog. true = bestätigt */
export function frage(text, ja) {
  const d = document.createElement("dialog");
  d.innerHTML = `<h2>${esc(text)}</h2><div class="akt" style="margin-top:18px"><button class="btn" value="ja">${esc(ja)}</button><button class="btn ghost" value="">Abbrechen</button></div>`;
  d.addEventListener("click", e => { const b = e.target.closest("button"); if (b) d.close(b.value); });
  document.body.append(d);
  d.showModal();
  return new Promise(ok => d.addEventListener("close", () => { d.remove(); ok(d.returnValue === "ja"); }));
}

/* Führt eine Aktion mit gesperrtem Knopf aus und zeigt Fehler als Meldung. true = geklappt */
export async function mitKnopf(knopf, aktion) {
  if (knopf) knopf.disabled = true;
  try { await aktion(); return true; }
  catch (e) { if (!e.code) console.error(e); meldung(e.code ? e.message : "Das hat nicht geklappt. Lade die Seite neu und versuch es noch einmal."); return false; }
  finally { if (knopf) knopf.disabled = false; }
}

export function kopf() {
  const s = sitzung.lesen();
  $("who").classList.toggle("hidden", !s);
  if (s) $("whoTxt").textContent = `${s.name} (${s.klasse})`;
  $("teamlink")?.classList.toggle("hidden", !s || s.rolle === "schueler");
  $("test").classList.toggle("hidden", !TESTBETRIEB);
}
export async function abmelden() {
  await ruf("abmelden").catch(() => {});
  sitzung.setzen(null);
  location.href = "index.html";
}

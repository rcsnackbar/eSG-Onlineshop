/* Kleine Helfer für beide Seiten */
import { TESTBETRIEB } from "./config.js";
import { jetztLokal, plusTage, wochentag } from "./kalender.js";
import { ruf, sitzung } from "./daten.js";
import { AB, wennsDauert } from "./laden.js";

// In eine fremde Seite eingebettet könnte man jemanden unbemerkt auf Knöpfe klicken lassen. Die Testversion darf eingebettet sein.
if (!TESTBETRIEB && globalThis.top !== globalThis.self) {
  document.body.innerHTML = `<p style="padding:24px"><a href="${location.pathname}" target="_blank" rel="noopener">Snackbar in einem eigenen Fenster öffnen</a></p>`;
  throw new Error("Eingebettet");
}

export const $ = id => document.getElementById(id);
export const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
/* Bilder aus bilder/ gibt es auch klein in bilder/klein/. Der Browser lädt nur die Größe, die zum Bildschirm passt. Eigene Fotos (data:) sind schon klein. */
export const klein = b => b.startsWith("bilder/") ? b.replace("bilder/", "bilder/klein/") : b;
export const quelle = b => `src="${esc(b)}"${klein(b) === b ? "" : ` srcset="${esc(klein(b))} 1x, ${esc(b)} 2x"`}`;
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
export const artikel = b => b.positionen.map(p => `${p.menge}× ${p.name}${p.inhalt ? ` (${p.inhalt.map(t => t.name).join(", ")})` : ""}`).join(", ");

/* Bestand, wie ihn das Team eingetragen hat. Infinity = keine Angabe */
export const frei = p => p.teile ? Math.min(...p.teile.map(frei)) : p.bestand ?? Infinity;
export const da = p => p.verfuegbar && frei(p) > 0 && (!p.teile || p.teile.every(da));
/* Verknüpft Snack-Tüten mit ihren Artikeln. Allergene einer Tüte ergeben sich aus dem Inhalt. */
export function verknuepfe(produkte) {
  for (const p of produkte) if (p.inhalt) {
    p.teile = p.inhalt.map(id => produkte.find(x => x.id === id)).filter(Boolean);
    const a = p.teile.map(t => t.angaben), alle = k => [...new Set(a.flatMap(x => x[k]))];
    p.angaben = a.length && a.every(Boolean) ? { allergene: alle("allergene"), spuren: alle("spuren").filter(s => !alle("allergene").includes(s)), vegan: a.every(x => x.vegan), halal: a.every(x => x.halal) } : null;
  }
  return produkte;
}

/* wie Object.groupBy, das ältere iPads noch nicht kennen */
export const gruppiere = (liste, f) => { const g = Object.create(null); for (const x of liste) (g[f(x)] ??= []).push(x); return g; };

let uhr;
export function meldung(text) {
  const t = $("toast");
  t.textContent = text; t.classList.add("an");
  clearTimeout(uhr); uhr = setTimeout(() => t.classList.remove("an"), 4500);
}

/* Aufrufe zu derselben Sache nacheinander schicken, damit schnelles Hin und Her in der richtigen Reihenfolge ankommt */
const reihen = new Map();
export function nacheinander(id, f) {
  const p = (reihen.get(id) ?? Promise.resolve()).catch(() => {}).then(f);
  reihen.set(id, p); return p;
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
  const halt = [wennsDauert(() => knopf?.setAttribute("aria-busy", "true"), AB), wennsDauert(() => document.querySelector(".platz") || meldung("Die Verbindung ist gerade langsam. Einen Moment noch."), 5000)];
  try { await aktion(); return true; }
  catch (e) { if (!e.code) console.error(e); meldung(e.code ? e.message : "Das hat nicht geklappt. Lade die Seite neu und versuch es noch einmal."); return false; }
  finally { halt.forEach(h => h()); if (knopf) { knopf.disabled = false; knopf.removeAttribute("aria-busy"); } }
}

export function kopf() {
  const s = sitzung.lesen();
  $("who").classList.toggle("hidden", !s);
  if (s) $("whoTxt").textContent = s.klasse ? `${s.name} (${s.klasse})` : s.name;
  $("test").classList.toggle("hidden", !TESTBETRIEB);
}
export async function abmelden() {
  const p_token = sitzung.lesen()?.token ?? "";
  sitzung.setzen(null);   // zuerst hier weg, falls der Tab bei langsamem WLAN gleich zugeht
  await ruf("abmelden", { p_token }).catch(() => {});
  try { localStorage.removeItem(ERKLAERT + (document.documentElement.dataset.bereich === "team" ? "team" : "shop")); } catch { /* privater Modus */ }
  location.reload();
}
/* Kurze Erklärung nur beim ersten Mal. Beim Abmelden vergessen, damit an gemeinsamen Laptops auch die nächste Person sie sieht. */
const ERKLAERT = "rc-snackbar-erklaert-";
export function ersterBesuch(bereich) {
  try { if (localStorage.getItem(ERKLAERT + bereich)) return false; localStorage.setItem(ERKLAERT + bereich, "1"); return true; } catch { return false; }
}

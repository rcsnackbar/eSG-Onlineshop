/* Ladeanimationen für schlechtes WLAN. Sie erscheinen erst, wenn es wirklich dauert (ab einer Viertelsekunde),
   und bremsen nichts: Sobald die Daten da sind, verschwinden sie. Aussehen in css/shop.css unter „Ladeanimationen“. */
import { TESTBETRIEB } from "./config.js";

export const AB = 250;   // Millisekunden, ab denen man etwas sieht
/* Kleine Tüte, in die Snacks fallen. Steht auch fest in index.html und team.html, damit sie vor dem Skript da ist. */
export const LADER = '<span class="lader" aria-hidden="true"><i></i><i></i><b></b></span>';
const spaet = '<p class="spaet">Die Verbindung ist gerade langsam. Es lädt noch.</p>';
const karten = (n, klasse = "") => `<i class="pk ${klasse}"><b></b><b></b><b></b><b></b></i>`.repeat(n);
/* Graue Vorschau in der Form der Seite, die gleich kommt */
export const PLATZ = {
  shop: `<span class="nur-vorlesen">Der Shop wird geladen …</span><div class="platz" aria-hidden="true"><div class="ph1">${LADER}${spaet}</div><i class="ph3"></i><div class="grid">${karten(8)}</div></div>`,
  team: `<span class="nur-vorlesen" role="status">Wird geladen …</span><div class="platz" aria-hidden="true"><div class="ph1 hell">${LADER}${spaet}</div>${karten(3, "zeilig")}</div>`,
  auswertung: `<span class="nur-vorlesen" role="status">Die Auswertung wird geladen …</span><div class="platz" aria-hidden="true"><div class="ph1 hell">${LADER}${spaet}</div><div class="kacheln">${karten(4, "zahl")}</div></div>`,
};
/* Führt f aus, wenn es länger dauert. Gibt die Funktion zum Abbrechen zurück. */
export function wennsDauert(f, ms = AB) { const uhr = setTimeout(f, ms); return () => clearTimeout(uhr); }

/* Nur im Testbetrieb: langsames WLAN nachstellen, damit man die Ladeanimationen auch bei gutem Netz sieht */
const SCHALTER = "rc-snackbar-langsam";
let an = false;
try { an = TESTBETRIEB && sessionStorage.getItem(SCHALTER) === "1"; } catch { /* privater Modus */ }
export const bremse = (ms = 1800) => an ? new Promise(ok => setTimeout(ok, ms)) : null;
const knopf = TESTBETRIEB && document.getElementById?.("langsam");
if (knopf) {
  const zeige = () => { knopf.setAttribute("aria-pressed", an); knopf.textContent = an ? "Langsames WLAN: an" : "Langsames WLAN ausprobieren"; };
  zeige();
  knopf.onclick = () => {
    an = !an; zeige();
    try { sessionStorage.setItem(SCHALTER, an ? "1" : ""); if (an) location.reload(); } catch { /* gilt dann bis zum Neuladen */ }
  };
}

/* Produktbilder, die noch laden, bekommen einen Platzhalter. Nach jedem Zeichnen aufrufen. */
const gezeigt = new Set();   // nur fürs Ausprobieren: Bilder, die schon „geladen“ sind
const fertig = img => {
  const feld = img.closest(".img.wartet"); if (!feld) return;
  if ([...feld.querySelectorAll("img")].every(i => i.complete)) feld.classList.remove("wartet");
};
for (const art of ["load", "error"]) document.addEventListener(art, e => { if (!an && e.target.tagName === "IMG") fertig(e.target); }, true);
export function bilderWarten(wo) {
  const los = () => {
    for (const img of wo.querySelectorAll(".img img")) if (an ? !gezeigt.has(img.src) : !img.complete) {
      img.closest(".img").classList.add("wartet");
      if (an) setTimeout(() => { gezeigt.add(img.src); fertig(img); }, 500 + Math.random() * 1500);
    }
  };
  an ? los() : setTimeout(los, AB);
}

/* Bühne der Anmeldeseiten: eine 3D-Tüte mit Snacks, deren Schild beim Tippen beschriftet wird.
   So wie das Team später Name und Klasse auf die echte Tüte schreibt. */
import { $, esc, quelle, tagName } from "./ui.js";
import { bewege } from "./fluessig.js";

/* [Bild, Mitte waagerecht, Mitte über dem Boden, Breite, Drehung, Tiefe], Maße in Tütenbreiten */
const SNACKS = [
  ["corny-milch", -.27, 1.2, .98, -98, -.12], ["pickup-original", .3, 1.17, .92, 79, -.14],
  ["corny-erdbeer", .02, 1.27, 1.02, -86, -.2], ["skittles-original", -.23, 1.03, .78, -30, 0], ["mm-peanut", .13, .96, .72, 14, .1],
];
const tuete = (name, klasse) => `<div class="t3d gross3d" aria-hidden="true"><div class="tk"><div class="hi"></div>
  ${SNACKS.map(([b, x, y, w, r, z], i) => `<div class="stk" style="--x:${x};--y:${y};--w:${w};--r:${r}deg;--z:${z}"><img ${quelle(`bilder/${b}.webp`)} alt="" decoding="async" style="animation-delay:${i * .07}s"></div>`).join("")}
  <div class="se"></div><div class="vo"><div class="schild"><img src="bilder/app-192.png" alt=""><b id="sName">${esc(name)}</b><span id="sKlasse">${esc(klasse)}</span></div></div></div></div>`;

export const nurAnmeldung = an => document.body.classList.toggle("anm", an);

/* felder: { name, klasse } als Eingabefelder. Ohne Eingabe steht der Beispieltext auf dem Schild. */
export function buehne(ziel, felder, leer) {
  if (!ziel.children.length) ziel.innerHTML = tuete(leer.name, leer.klasse);
  const zeige = () => {
    for (const [id, feld, text] of [["sName", felder.name, leer.name], ["sKlasse", felder.klasse, leer.klasse]]) {
      const v = feld?.value.trim() ?? "";
      $(id).textContent = v || text; $(id).classList.toggle("da", !!v);
    }
  };
  zeige();
  felder.name.addEventListener("input", zeige);
  felder.klasse?.addEventListener("change", () => { zeige(); bewege(ziel.querySelector(".schild"), [{ transform: "scale(1)" }, { transform: "scale(1.1)" }, { transform: "scale(1)" }], 320); });
}

export const naechste = (f, pause) => pause ? "Die eSG hat gerade geschlossen."
  : f?.zeiten[0] ? `Nächste Abholung: ${tagName(f.zeiten[0].datum)}, ${f.zeiten[0].von} Uhr` : "";

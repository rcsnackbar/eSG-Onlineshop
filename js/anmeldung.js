/* Bühne der Anmeldeseiten: die Papiertüte mit Snacks, deren Schild beim Tippen beschriftet wird.
   So wie das Team später Name und Klasse auf die echte Tüte schreibt. */
import { beutel, fuelle, lang } from "./beutel.js";
import { tagName } from "./ui.js";
import { bewege } from "./fluessig.js";

const SNACKS = ["corny-milch", "corny-erdbeer", "pickup-original", "skittles-original", "mm-peanut"].map(b => `bilder/${b}.webp`);

export const nurAnmeldung = an => document.body.classList.toggle("anm", an);

/* felder: { name, klasse } als Eingabefelder. Ohne Eingabe steht der Beispieltext auf dem Schild. */
export function buehne(ziel, felder, leer) {
  if (!ziel.children.length) { ziel.innerHTML = beutel(SNACKS, leer.name, leer.klasse); fuelle(ziel); }
  const [sName, sKlasse] = ziel.querySelector(".schild").children;
  const zeige = () => {
    for (const [el, feld, text] of [[sName, felder.name, leer.name], [sKlasse, felder.klasse, leer.klasse]]) {
      const v = feld?.value.trim() ?? "";
      el.textContent = v || text; el.className = `${v ? "da" : ""} ${el === sName ? lang(v) : ""}`;
    }
  };
  zeige();
  felder.name.addEventListener("input", zeige);
  felder.klasse?.addEventListener("change", () => { zeige(); bewege(sKlasse, [{ transform: "scale(.7)", opacity: 0 }, { transform: "none", opacity: 1 }], 260); });
}

export const naechste = (f, pause) => pause ? "Die eSG hat gerade geschlossen."
  : f?.zeiten[0] ? `Nächste Abholung: ${tagName(f.zeiten[0].datum)}, ${f.zeiten[0].von} Uhr` : "";

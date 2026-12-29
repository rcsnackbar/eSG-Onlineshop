/* Allergene als kleine Symbole auf der Karte und ausführlich im Fenster dahinter */
import { ALLERGENE, einzelstueck } from "./sortiment.js";
import { datumVoll, esc } from "./ui.js";

const PFADE = {
  Gluten: "M12 22V7M12 7c-2-1.5-2-4 0-5.5C14 3 14 5.5 12 7zM12 12.5c-3 0-4.5-1.5-4.5-4.5 3 0 4.5 1.5 4.5 4.5zM12 12.5c3 0 4.5-1.5 4.5-4.5-3 0-4.5 1.5-4.5 4.5zM12 18c-3 0-4.5-1.5-4.5-4.5 3 0 4.5 1.5 4.5 4.5zM12 18c3 0 4.5-1.5 4.5-4.5-3 0-4.5 1.5-4.5 4.5z",
  Milch: "M9 2.5h6M9.5 2.5V7L7 11v9.5a1 1 0 0 0 1 1h8a1 1 0 0 0 1-1V11l-2.5-4V2.5M7 14.5h10",
  Erdnüsse: "M12 2.5c-3 0-5 2-5 4.7 0 2 1.2 2.9 1.2 4.3S6 14 6 16.7c0 2.9 2.6 4.8 6 4.8s6-1.9 6-4.8c0-2.7-2.2-3.8-2.2-5.2S17 9.2 17 7.2c0-2.7-2-4.7-5-4.7zM10.5 6.5h.01M13.5 8.5h.01M10 15.5h.01M14 17.5h.01",
  Schalenfrüchte: "M12 3.5v-2M4.5 10.5c0-4.5 3-7 7.5-7s7.5 2.5 7.5 7zM6 10.5c0 5 2.5 8.5 6 11 3.5-2.5 6-6 6-11",
  Soja: "M4 20C3 11 9 4 20 4c1 9-6 16-16 16zM7.8 14.4a1.9 1.9 0 1 0 3.8 0 1.9 1.9 0 1 0-3.8 0zM12.4 9.6a1.9 1.9 0 1 0 3.8 0 1.9 1.9 0 1 0-3.8 0z",
  Eier: "M12 2.5c-3.5 0-6.5 5.5-6.5 10.5a6.5 6.5 0 0 0 13 0c0-5-3-10.5-6.5-10.5z",
  Sesam: "M12 3c-2.5 2.5-2.5 6 0 7.5 2.5-1.5 2.5-5 0-7.5zM6.5 12.5c-2.5 2.5-2.5 6 0 7.5 2.5-1.5 2.5-5 0-7.5zM17.5 12.5c-2.5 2.5-2.5 6 0 7.5 2.5-1.5 2.5-5 0-7.5z",
};
// Jedes Symbol liegt nur einmal in der Seite, die Karten verweisen darauf
document.body.insertAdjacentHTML("beforeend", `<svg width="0" height="0" style="position:absolute" aria-hidden="true">${ALLERGENE.map((a, i) =>
  `<symbol id="al-${i}" viewBox="0 0 24 24">${PFADE[a] ? `<path d="${PFADE[a]}"/>` : `<text x="12" y="16.5" text-anchor="middle">${a.slice(0, 2)}</text>`}</symbol>`).join("")}</svg>`);
const symbol = (a, art = "") => `<span class="al ${art}" title="${a}${art ? " (Spuren möglich)" : ""}"><svg aria-hidden="true"><use href="#al-${ALLERGENE.indexOf(a)}"/></svg></span>`;

/* Knopf auf der Karte: Symbole für das, was enthalten ist. Alles Weitere steht im Fenster. */
export function allergenKnopf(p) {
  const a = p.angaben;
  if (!a) return '<button class="ang offen" data-info>Allergene noch nicht geprüft</button>';
  const text = a.allergene.length ? `Enthält ${a.allergene.join(", ")}` : "Keine Allergene angegeben";
  return `<button class="ang" data-info aria-label="${esc(p.name)}: ${text}${a.spuren.length ? `, Spuren möglich von ${a.spuren.join(", ")}` : ""}. Mehr dazu">
    ${a.allergene.map(x => symbol(x)).join("")}<span>${a.allergene.length ? "Allergene" : a.spuren.length ? "Nur Spuren möglich" : "Keine Allergene"}</span></button>`;
}

export function allergenFenster(p) {
  const d = document.createElement("dialog"), a = p.angaben;
  const liste = (namen, art) => `<ul class="alliste">${namen.map(x => `<li>${symbol(x, art)} ${x}</li>`).join("")}</ul>`;
  const woher = (p.teile ?? [p]).map(t => {
    const vor = p.teile ? `<b>${esc(t.name)}:</b> ` : "", x = t.angaben;
    return `<p>${vor}${!x ? "Noch nicht geprüft." : x.quelle ? `Online nachgeschlagen am ${datumVoll(x.am)} bei <a href="${esc(x.quelle)}" target="_blank" rel="noopener noreferrer">${esc(new URL(x.quelle).hostname.replace(/^www\./, ""))}</a>, noch nicht mit unserer Packung verglichen.` : `Vom Team am ${datumVoll(x.am)} mit der Packung verglichen.`}</p>`;
  }).join("");
  d.setAttribute("aria-label", `Allergene: ${p.name}`);
  d.innerHTML = `<h2>${esc(p.name)}</h2>${einzelstueck(p) ? `<p><b>Du bekommst ${einzelstueck(p)},</b> nicht die ganze Packung.</p>` : ""}${a ? `
    ${a.vegan || a.halal ? `<div style="margin:6px 0">${a.vegan ? '<span class="st gepackt">Vegan</span> ' : ""}${a.halal ? '<span class="st gepackt">Halal</span>' : ""}</div>` : ""}
    <h3>Enthält</h3>${a.allergene.length ? liste(a.allergene) : "<p>Laut Angaben keine der 14 kennzeichnungspflichtigen Allergene.</p>"}
    ${a.spuren.length ? `<h3>Kann Spuren enthalten von</h3>${liste(a.spuren, "spur")}` : ""}
    <h3>Woher wir das wissen</h3>${woher}` : `<p>Wir wissen noch nicht sicher, was drin ist. Frag im Bistro nach der Packung, wenn du eine Allergie hast.</p>${p.teile ? `<h3>Stand der einzelnen Artikel</h3>${woher}` : ""}`}
    <p class="hinweis" style="margin:16px 0">Rezepturen ändern sich. Verbindlich ist immer die Packung: Lies sie vor dem Essen, wenn du eine Allergie hast.</p>
    <button class="btn voll">Schließen</button>`;
  d.addEventListener("click", e => { if (e.target === d || e.target.closest("button")) d.close(); });
  d.addEventListener("close", () => d.remove());
  document.body.append(d); d.showModal();
}

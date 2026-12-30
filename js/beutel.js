/* Die Papiertüte: ein fertig gerendertes 3D-Modell (werkzeug/tuete.py) in zwei Bildern, Rückwand und Vorderseite.
   Dazwischen fallen die Snacks hinein. Bewegt werden nur Bilder mit transform und opacity, kein 3D auf dem Gerät. */
import { esc, quelle } from "./ui.js";
import { bewege } from "./fluessig.js";

/* Plätze von hinten nach vorn: Mitte waagerecht, Oberkante, Neigung. Angaben in Tütenbildern (1 = ganze Breite). */
const PLAETZE = {
  1: [[.47, -.03, 5]], 2: [[.36, -.08, -9], [.58, -.03, 8]], 3: [[.34, -.1, -11], [.62, -.08, 10], [.47, .0, -3]],
  5: [[.31, -.1, -10], [.5, -.13, 3], [.66, -.09, 12], [.36, .02, -14], [.55, .0, 6]],
};
export const lang = name => name.length > 17 ? "lang" : "";   // lange Namen kleiner, damit sie ganz aufs Schild passen
export const beutel = (bilder, name = "", klasse = "") => `<div class="beutel" aria-hidden="true"><div class="bt">
  <img class="wand" ${quelle("bilder/tuete-hinten.webp")} alt="" fetchpriority="high">
  ${bilder.map(b => `<div class="stk"><img ${quelle(b)} alt="" decoding="async"></div>`).join("")}
  <img class="wand" ${quelle("bilder/tuete-vorn.webp")} alt="" fetchpriority="high">
  <div class="mass"><div class="schild"><b class="${lang(name)}">${esc(name)}</b><span>${esc(klasse)}</span></div></div></div></div>`;

/* Riegel stehen hochkant, Beutel und Packungen aufrecht. Die Größe richtet sich nach dem Seitenverhältnis des Bildes. */
function stelle(stk, [x, oben, neigung]) {
  const img = stk.firstElementChild, a = img.naturalWidth / img.naturalHeight || 1, riegel = a > 2.05;
  const lang = riegel ? Math.min(.56, .19 * a) : a > 1 ? .4 : Math.min(.3, .46 * a);
  const hoch = riegel ? lang : lang / a, mitte = Math.max(oben + hoch / 2, (riegel || a < 1 ? .4 : .312) - hoch / 2);   // unten immer hinter der Vorderseite
  const mx = riegel || a < 1 ? x : Math.min(.53, Math.max(.41, x));   // breite Beutel ragen sonst seitlich heraus
  stk.style.cssText = `left:${mx * 100}%;top:${mitte * 100}%;width:${lang * 100}%;transform:translate(-50%,-50%) rotate(${neigung - (riegel ? 90 : 0)}deg)`;
  return neigung - (riegel ? 90 : 0);
}
/* Nach dem Einsetzen aufrufen: Tüte stellt sich hin, dann fällt ein Snack nach dem anderen hinein. */
export async function fuelle(ziel) {
  const el = ziel.querySelector(".beutel"), bt = el.firstElementChild, stk = [...el.querySelectorAll(".stk")], plaetze = PLAETZE[stk.length] ?? PLAETZE[3];
  // Erst zeigen, wenn alles da ist, bei schlechtem Netz spätestens nach 2,5 Sekunden
  await Promise.race([Promise.all([...el.querySelectorAll("img")].map(i => i.decode().catch(() => {}))), new Promise(ok => setTimeout(ok, 2500))]);
  if (!el.isConnected) return;
  el.classList.add("da");
  bewege(bt, [{ transform: "translateY(5%) scale(.94)", opacity: 0 }, { opacity: 1, offset: .5 }, { transform: "none", opacity: 1 }], 360);
  stk.forEach((s, i) => {
    s.firstElementChild.addEventListener("load", () => stelle(s, plaetze[i]), { once: true });   // kam das Bild erst später
    const grad = stelle(s, plaetze[i]), w = grad * Math.PI / 180, weg = h => `translate(${h * Math.sin(w)}px,${h * Math.cos(w)}px)`, h = el.offsetWidth * .55;   // senkrecht fallen, obwohl das Bild gedreht ist
    const lauf = bewege(s.firstElementChild, [
      { transform: weg(-h), opacity: 0, easing: "cubic-bezier(.5,0,.9,.6)" }, { opacity: 1, offset: .25 },
      { transform: weg(h * .05), offset: .62, easing: "ease-out" }, { transform: weg(-h * .035), offset: .8, easing: "ease-in-out" }, { transform: "none" }], 480);
    if (!lauf) return;
    lauf.effect.updateTiming({ delay: 180 + i * 110, fill: "backwards", easing: "linear" });
    // Die Tüte gibt bei jedem Snack kurz nach
    bt.animate([{ transform: "none" }, { transform: "scale(1.012,.98)" }, { transform: "none" }], { duration: 170, delay: 180 + i * 110 + 290, easing: "ease-out", composite: "add" });
  });
}

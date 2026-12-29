/* Kleine flüssige Rückmeldungen. Bewegt nur transform und opacity und überlässt die Bewegung dem Browser,
   damit nichts ruckelt, wenn der Laptop gerade rechnet. */
const ruhig = matchMedia("(prefers-reduced-motion:reduce)");
const FEDER = "cubic-bezier(.3,1.3,.5,1)";   // schwingt ganz leicht über
export const bewege = (el, bilder, duration = 260) => el && !ruhig.matches ? el.animate(bilder, { duration, easing: FEDER }) : null;

/* Zahl wechseln: nur die geänderten Ziffern rollen, nach oben bei mehr, nach unten bei weniger. Im Text steht sofort
   der neue Wert, die alte Ziffer kommt aus dem CSS. Ohne alten Wert (leer) erscheint die Zahl einfach. */
const wert = t => +t.replace(/\D/g, "");
export function rolle(el, neu, alt = el.textContent) {
  neu = String(neu); alt = String(alt);
  if (neu === el.textContent && neu === alt) return;
  el.textContent = neu;
  if (!alt || alt === neu || ruhig.matches || !el.animate) return;
  const mehr = wert(neu) > wert(alt), weg = neu.length - alt.length, teile = [];
  el.replaceChildren(...[...neu].map((z, i) => {
    const vorher = alt[i - weg] ?? "";
    if (z === vorher || !/\d/.test(z)) return z;
    const s = document.createElement("span"); s.className = mehr ? "zf" : "zf ab"; s.dataset.alt = /\d/.test(vorher) ? vorher : ""; s.textContent = z;
    teile.push(s); return s;
  }));
  el.classList.add("rollt");
  const lauf = teile.map((s, i) => s.animate([{ transform: `translateY(${mehr ? 100 : -100}%)` }, { transform: "none" }], { duration: 340, delay: i * 30, fill: "backwards", easing: "cubic-bezier(.2,.8,.3,1)" }));
  const fertig = () => { if (teile[0]?.parentNode === el) { el.textContent = neu; el.classList.remove("rollt"); } };
  lauf.length ? lauf.at(-1).onfinish = fertig : fertig();
}

const zuletzt = new WeakMap();
/* Vor dem Neuzeichnen aufrufen, danach .nach().
   Tropfen hinter dem gewählten Knopf einer Leiste. Er gleitet vom alten zum neuen Knopf, auch mitten aus der Bewegung. */
export function tropfen(leiste) {
  const alt = zuletzt.get(leiste), ziel = leiste.querySelector("[aria-pressed=true]");
  const lage = () => { const e = alt.el.getBoundingClientRect(), l = leiste.getBoundingClientRect(); return { x: e.left - l.left + leiste.scrollLeft, y: e.top - l.top + leiste.scrollTop, w: e.width, h: e.height }; };
  return {
    von: alt?.el.isConnected && ziel ? lage() : null,
    nach() {
      const z = leiste.querySelector("[aria-pressed=true]"); if (!z) return;
      const el = document.createElement("span"); el.className = "tropfen"; el.setAttribute("aria-hidden", "true");
      leiste.prepend(el); zuletzt.set(leiste, { el });
      const setze = () => { el.style.cssText = `left:${z.offsetLeft}px;top:${z.offsetTop}px;width:${z.offsetWidth}px;height:${z.offsetHeight}px`; };
      setze(); new ResizeObserver(() => el.isConnected && setze()).observe(z);
      const a = this.von, w = z.offsetWidth, h = z.offsetHeight; if (!a || !w || !a.w) return;
      const x = a.x - z.offsetLeft, y = a.y - z.offsetTop;
      if (Math.abs(x) + Math.abs(y) < 1) return;
      bewege(el, [{ transform: `translate(${x}px,${y}px) scale(${a.w / w},${a.h / h})` }, { transform: `translate(${x * .4}px,${y * .4}px) scale(${1 + Math.min(.4, Math.abs(x) / 500)},.8)`, offset: .4 }, { transform: "none" }], 420);
      bewege(z, [{ transform: "scale(.9)" }, { transform: "scale(1.05)", offset: .6 }, { transform: "none" }], 420);
    },
  };
}

const deko = (klasse, stil, in_) => { const el = document.createElement("span"); el.className = klasse; el.setAttribute("aria-hidden", "true"); el.style.cssText = stil; in_.append(el); return el; };
/* Welle ab dem Berührungspunkt, schon beim Drücken */
document.addEventListener("pointerdown", e => {
  const b = e.target.closest?.(".btn"); if (!b || b.disabled || ruhig.matches) return;
  const r = b.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, d = 2 * Math.hypot(Math.max(x, r.width - x), Math.max(y, r.height - y));
  const w = deko("welle", `left:${x - d / 2}px;top:${y - d / 2}px;width:${d}px;height:${d}px`, b);
  w.animate([{ transform: "scale(.1)", opacity: .32 }, { transform: "scale(1)", opacity: 0 }], { duration: 520, easing: "ease-out" }).onfinish = () => w.remove();
});
/* Das Bild des Artikels springt in den Warenkorb. Höchstens drei gleichzeitig, auch wenn jemand schnell tippt. */
export function fliege(bild, ziel) {
  if (!bild || ruhig.matches || document.querySelectorAll(".flug").length > 2) return;
  const v = bild.getBoundingClientRect(), z = ziel.getBoundingClientRect(), y = Math.min(z.top + 24, innerHeight - 50);
  const f = deko("flug", `left:${v.left}px;top:${v.top}px;width:${v.width}px;height:${v.height}px`, document.body), kopie = bild.cloneNode();
  kopie.loading = "eager"; f.append(kopie);
  const dx = z.left + 50 - v.left - v.width / 2, dy = y - v.top - v.height / 2;
  f.animate([{ transform: "none", easing: "ease-out" }, { transform: `translate(${dx * .35}px,${Math.min(dy * .2, 0) - 40}px) scale(.8) rotate(-8deg)`, offset: .4, easing: "ease-in" }, { transform: `translate(${dx}px,${dy}px) scale(.18) rotate(14deg)`, opacity: .6 }], { duration: 560 }).onfinish = () => { f.remove(); bewege(ziel, [{ transform: "scale(1.025,.95)" }, { transform: "none" }], 300); };
}
/* Konfetti nach einer Bestellung, einmal und kurz */
export function konfetti(um) {
  if (ruhig.matches) return;
  const k = deko("konf", "", um), farben = ["#E87722", "#1B2B4C", "#FFB37A", "#94A3B8"];
  let letztes;
  for (let i = 0; i < 22; i++) {
    const w = Math.PI * (1.1 + .8 * i / 21), weit = 110 + Math.random() * 90, x = Math.cos(w) * weit, y = Math.sin(w) * weit;
    letztes = deko("", `background:${farben[i % 4]}`, k).animate([{ transform: "scale(.3)", opacity: 1, easing: "cubic-bezier(.1,.8,.4,1)" }, { transform: `translate(${x}px,${y}px) rotate(${Math.random() * 360}deg)`, opacity: 1, offset: .4, easing: "ease-in" }, { transform: `translate(${x * 1.2}px,${y + 190}px) rotate(${Math.random() * 900}deg)`, opacity: 0 }], { duration: 1500, delay: 250, fill: "backwards" });
  }
  letztes.onfinish = () => k.remove();
}
/* Eine erledigte oder gelöschte Zeile klappt weg, die Zeilen darunter rücken nach. Danach neu zeichnen. */
export async function klappeWeg(zeile) {
  if (!zeile || ruhig.matches || document.hidden) return;
  const weit = zeile.nextElementSibling ? zeile.nextElementSibling.offsetTop - zeile.offsetTop : 0, art = { duration: 240, easing: "ease-out", fill: "forwards" };
  zeile.style.transformOrigin = "top";
  for (let z = zeile.nextElementSibling; z; z = z.nextElementSibling) z.animate([{ transform: "none" }, { transform: `translateY(${-weit}px)` }], art);
  await zeile.animate([{ transform: "none", opacity: 1 }, { opacity: 0, offset: .7 }, { transform: "scaleY(0)", opacity: 0 }], art).finished.catch(() => {});
}

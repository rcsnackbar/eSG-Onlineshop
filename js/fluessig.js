/* Kleine flüssige Rückmeldungen. Bewegt nur transform und opacity und überlässt die Bewegung dem Browser,
   damit nichts ruckelt, wenn der Laptop gerade rechnet. */
const ruhig = matchMedia("(prefers-reduced-motion:reduce)");
const FEDER = "cubic-bezier(.3,1.3,.5,1)";   // schwingt ganz leicht über
export const bewege = (el, bilder, duration = 260) => el && !ruhig.matches ? el.animate(bilder, { duration, easing: FEDER }) : null;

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
      bewege(el, [{ transform: `translate(${x}px,${y}px) scale(${a.w / w},${a.h / h})` }, { transform: `translate(${x * .4}px,${y * .4}px) scale(${1 + Math.min(.25, Math.abs(x) / 900)},.88)`, offset: .4 }, { transform: "none" }], 380);
    },
  };
}

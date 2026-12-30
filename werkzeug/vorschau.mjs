/* Baut bilder/vorschau.jpg, das Bild in der Link-Vorschau von WhatsApp und Co. (1200 × 630, wie in index.html angegeben).
   Repo mit einem Webserver auf Port 8123 ausliefern, dann: node werkzeug/vorschau.mjs   (braucht Playwright)
   Mittig aufgebaut, weil manche Apps das Bild quadratisch zuschneiden. */
import { createRequire } from "node:module";
const { chromium } = createRequire(import.meta.url)("playwright");
const b = await chromium.launch(), p = await b.newPage({ viewport: { width: 1200, height: 630 } });
await p.emulateMedia({ reducedMotion: "reduce" });
await p.goto("http://localhost:8123/impressum.html");
await p.evaluate(async () => {
  const { beutel, fuelle } = await import("./js/beutel.js"), bild = n => `bilder/${n}.webp`;
  // [Bild, Mitte x, Mitte y, Breite, Neigung]
  const rand = [["corny-erdbeer", 150, 170, 270, -24], ["mm-peanut", 262, 420, 190, -10], ["corny-dark-white", 1052, 176, 270, 22], ["skittles-original", 942, 424, 200, 12]];
  document.body.innerHTML = `<div class="hero" id="v">${rand.map(([n, x, y, w, g]) => `<img class="r" src="${bild(n)}" style="left:${x}px;top:${y}px;width:${w}px;transform:translate(-50%,-50%) rotate(${g}deg)">`).join("")}
    ${beutel(["corny-milch", "skittles-sour", "mm-peanut", "pickup-original", "corny-schoko-banane"].map(bild), "RC Snackbar", "eSG")}</div>
    <style>body{margin:0}#v{all:unset;position:fixed;inset:0;overflow:hidden;background:radial-gradient(circle at 50% 46%,#3A5588,#1B2B4C 62%)}
    #v::after{content:"";position:absolute;left:0;right:0;bottom:0;height:14px;background:#E87722}
    #v .r{position:absolute;max-width:none;filter:drop-shadow(0 16px 18px rgba(8,14,30,.45))}
    #v .beutel{--n:560;position:absolute;left:334px;bottom:-22px;z-index:1}</style>`;
  await fuelle(document.body);
  await Promise.all([...document.images].map(i => i.decode()));
});
await p.waitForTimeout(1200);
await p.screenshot({ path: "bilder/vorschau.jpg", type: "jpeg", quality: 86 });
await b.close();

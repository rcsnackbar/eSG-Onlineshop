import { CONFIG, TESTBETRIEB } from "./config.js";
import { jetztLokal, PAUSEN } from "./kalender.js";
import { KATEGORIEN } from "./sortiment.js";
import { ruf, sitzung } from "./daten.js";
import { $, abmelden, artikel, datumVoll, esc, eur, frage, gruppiere, kopf, meldung, mitKnopf, ohneDoppelte, tagName, zeitpunkt, zeitraum } from "./ui.js";
import { belegPdf } from "./beleg.js";

const STATUS = { neu: "Bestellt", gepackt: "Abholbereit", abgeholt: "Abgeholt", nicht_abgeholt: "Nicht abgeholt", storniert: "Storniert" };
const BILD_FEHLT = '<span class="ph">🍬</span>';
let produkte = [], fenster = { zeiten: [] }, frei = [], korb = {}, zeit = "", kategorie = "Alle", letzte = null;
let bestellId = null;   // bleibt bei erneutem Senden gleich, damit nichts doppelt ankommt

const zeige = id => { ["v-login", "v-shop", "v-co", "v-done"].forEach(v => $(v).classList.toggle("hidden", v !== id)); scrollTo(0, 0); };
const imKorb = () => produkte.filter(p => korb[p.id]);
const summe = () => imKorb().reduce((s, p) => s + p.cent * korb[p.id], 0);

/* ---------- Laden ---------- */
async function laden() {
  const s = await ruf("start");
  ({ produkte, fenster } = s); frei = s.schliessungen;
  for (const id in korb) if (!produkte.some(p => p.id === id && p.verfuegbar)) delete korb[id];
  if (!fenster.zeiten.some(z => `${z.datum}|${z.pause}` === zeit)) zeit = "";
  zeichneShop();
}
async function ladeMeine() {
  const liste = (await ruf("meine")).filter(b => b.stornierbar || b.datum >= jetztLokal().slice(0, 10) && b.status !== "storniert");
  $("meineBox").classList.toggle("hidden", !liste.length);
  $("meine").innerHTML = liste.map(b => `<div class="best"><span class="c">${esc(b.code)}</span>
    <div><b>${esc(tagName(b.datum))} · ${b.pause}. Pause (${PAUSEN[b.pause].von} Uhr)</b>
      <span class="st ${b.entfaellt ? "warn" : b.status}">${b.entfaellt ? "Fällt aus" : STATUS[b.status]}</span><br>${esc(artikel(b))} · ${eur(b.summe_cent)}
      ${b.entfaellt ? '<br>An diesem Termin ist keine Ausgabe. Frag bitte beim Team nach.' : ""}</div>
    ${b.stornierbar ? `<button class="link" data-storno="${b.id}">Stornieren</button>` : ""}</div>`).join("");
}
async function betreten() {
  kopf();
  try { await Promise.all([laden(), ladeMeine()]); zeige("v-shop"); }
  catch (e) {
    if (e.code === "P0401") { sitzung.setzen(null); kopf(); zeige("v-login"); }
    else { zeige("v-login"); $("e-login").textContent = e.code ? e.message : "Der Shop konnte nicht geladen werden."; if (!e.code) console.error(e); }
  }
}

/* ---------- Sortiment ---------- */
function karte(p) {
  const n = korb[p.id] || 0, d = document.createElement("div");
  d.className = `pc${n ? " in" : ""}${p.verfuegbar ? "" : " out"}`;
  d.dataset.p = p.id;
  d.innerHTML = `${!p.verfuegbar ? '<span class="bdg red">Ausverkauft</span>' : p.aktion ? '<span class="bdg">Aktion</span>' : ""}
    <div class="img">${p.bild ? `<img src="${esc(p.bild)}" alt="" loading="lazy" decoding="async">` : BILD_FEHLT}</div>
    <div class="nm">${esc(p.name)}</div><div class="pr">${eur(p.cent)}</div>
    <div class="qty"><button data-d="-1" aria-label="${esc(p.name)}: weniger" ${n ? "" : "disabled"}>−</button><b>${n}</b>
    <button data-d="1" aria-label="${esc(p.name)}: mehr" ${p.verfuegbar ? "" : "disabled"}>+</button></div>`;
  return d;
}
function zeichneShop() {
  const kats = [...new Set([...KATEGORIEN, ...produkte.map(p => p.kategorie)])].filter(k => produkte.some(p => p.kategorie === k));
  if (!kats.includes(kategorie)) kategorie = "Alle";
  $("chips").innerHTML = ["Alle", ...kats].map(k => `<button class="chip" data-k="${esc(k)}" aria-pressed="${k === kategorie}">${esc(k)}</button>`).join("");
  $("aktGrid").replaceChildren(...produkte.filter(p => p.aktion).map(karte));
  $("aktBox").classList.toggle("hidden", !produkte.some(p => p.aktion));
  // Unter "Alle" stehen Aktionsartikel nur oben, in ihrer Kategorie aber auch unten.
  $("grid").replaceChildren(...produkte.filter(p => kategorie === "Alle" ? !p.aktion : p.kategorie === kategorie).map(karte));

  const heute = jetztLokal().slice(0, 10), offen = fenster.zeiten.length > 0;
  $("schluss").textContent = offen ? `Bestellschluss: ${zeitpunkt(fenster.schluss)}` : "Zurzeit sind keine Abholzeiten eingetragen.";
  $("schluss2").textContent = offen ? `Bestellschluss für diese Abholzeiten ist ${zeitpunkt(fenster.schluss)}. Bis dahin kannst du kostenlos stornieren.` : "";
  // Nur Schließungen nennen, die die nächsten Abholzeiten betreffen
  const bald = offen ? ohneDoppelte(frei).filter(s => s.von <= fenster.zeiten.at(-1).datum && s.bis >= heute) : [];
  $("frei").classList.toggle("hidden", !bald.length);
  $("frei").innerHTML = bald.length ? `<b>Keine Ausgabe:</b> ${bald.map(s => `${esc(s.name)} (${zeitraum(s)}${s.pausen ? `, nur ${s.pausen.join(". und ")}. Pause` : ""})`).join(" · ")}<br><b>Nächste Abholung:</b> ${esc(tagName(fenster.zeiten[0].datum))}, ${fenster.zeiten[0].pause}. Pause` : "";
  zeichneSumme();
}
function zeichneSumme() {
  const s = summe(), n = Object.values(korb).reduce((a, b) => a + b, 0);
  $("tot").textContent = $("tot2").textContent = eur(s);
  const zuWenig = s < CONFIG.MIN_CENT, zuViel = s > CONFIG.MAX_CENT;
  $("hint").textContent = zuViel ? `Höchstens ${eur(CONFIG.MAX_CENT)} pro Bestellung`
    : zuWenig ? `Mindestbestellwert ${eur(CONFIG.MIN_CENT)}` : `${n} Artikel · bezahlt wird bei der Abholung`;
  $("zurKasse").disabled = zuWenig || zuViel || !fenster.zeiten.length;
}
$("v-shop").addEventListener("click", async e => {
  const t = e.target.closest("button"); if (!t) return;
  if (t.dataset.k) { kategorie = t.dataset.k; zeichneShop(); $("chips").querySelector("[aria-pressed=true]").focus(); }
  if (t.dataset.d) {
    const id = t.closest("[data-p]").dataset.p, n = Math.min(50, Math.max(0, (korb[id] || 0) + +t.dataset.d));
    n ? korb[id] = n : delete korb[id];
    bestellId = null;
    document.querySelectorAll(`[data-p="${CSS.escape(id)}"]`).forEach(k => {
      k.classList.toggle("in", n > 0); k.querySelector(".qty b").textContent = n; k.querySelector('[data-d="-1"]').disabled = !n;
    });
    if (!n) t.parentElement.querySelector('[data-d="1"]').focus();
    zeichneSumme();
  }
  if (t.dataset.storno && await frage("Diese Bestellung wirklich stornieren?", "Stornieren"))
    if (await mitKnopf(t, async () => { await ruf("stornieren", { p_id: t.dataset.storno }); await ladeMeine(); })) meldung("Bestellung storniert.");
});
document.addEventListener("error", e => { if (e.target.matches?.(".img img")) e.target.outerHTML = BILD_FEHLT; }, true);

/* ---------- Kasse ---------- */
function zeichneKasse() {
  $("sum").innerHTML = imKorb().map(p => `<div class="row"><span><b>${korb[p.id]}×</b> ${esc(p.name)}</span><span>${eur(korb[p.id] * p.cent)}</span></div>`).join("");
  $("zeiten").innerHTML = Object.entries(gruppiere(fenster.zeiten, z => z.datum)).map(([d, zs]) => `<div class="tag" role="group" aria-label="${esc(tagName(d))}"><h3>${esc(tagName(d))}</h3><div class="zeiten">${zs.map(z => {
    const w = `${z.datum}|${z.pause}`;
    return `<label class="zeit"><input type="radio" name="zeit" value="${w}" ${w === zeit ? "checked" : ""}><span>${z.pause}. Pause<small>${z.von}–${z.bis}</small></span></label>`;
  }).join("")}</div></div>`).join("");
}
$("zurKasse").onclick = e => mitKnopf(e.currentTarget, async () => {
  await laden(); $("e-best").textContent = ""; if (!imKorb().length) return; zeichneKasse(); zeige("v-co");
}).then(zeichneSumme);
$("zurueck").onclick = () => zeige("v-shop");
$("zeiten").addEventListener("change", e => { zeit = e.target.value; bestellId = null; $("e-best").textContent = ""; });

$("f-best").addEventListener("submit", async e => {
  e.preventDefault();
  const err = $("e-best"), go = $("go");
  if (!zeit) return err.textContent = "Bitte wähle eine Pause für die Abholung.";
  const [datum, pause] = zeit.split("|");
  err.textContent = ""; go.disabled = true; go.textContent = "Wird übermittelt …";
  try {
    bestellId ??= crypto.randomUUID();
    letzte = await ruf("bestellen", {
      p_id: bestellId, p_positionen: imKorb().map(p => ({ id: p.id, menge: korb[p.id] })),
      p_datum: datum, p_pause: +pause, p_summe: summe(),
    });
    benachrichtigen(letzte);
    korb = {}; zeit = ""; bestellId = null;
    ticket(letzte); zeige("v-done");
  } catch (x) {
    if (x.code === "P0401") { sitzung.setzen(null); kopf(); zeige("v-login"); $("e-login").textContent = x.message; }
    else {
      err.textContent = x.code ? x.message : "Die Bestellung konnte nicht übermittelt werden. Versuch es noch einmal.";
      if (!x.code) console.error(x);
      if (x.code?.startsWith("P0")) { await laden().catch(() => {}); zeichneKasse(); }
    }
  } finally { go.disabled = false; go.textContent = "Verbindlich bestellen"; }
});

/* Mail ans Team über Formspree. Ohne Namen und Klasse, die stehen nur im Teambereich. */
function benachrichtigen(b) {
  if (TESTBETRIEB || !CONFIG.FORMSPREE_ID) return;
  fetch(`https://formspree.io/f/${CONFIG.FORMSPREE_ID}`, {
    method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, keepalive: true,
    body: JSON.stringify({ _subject: `Neue Bestellung ${b.code}`, Abholung: `${datumVoll(b.datum)}, ${b.pause}. Pause`, Bestellung: artikel(b), Summe: eur(b.summe_cent) }),
  }).catch(() => {});
}

function ticket(b) {
  $("ticket").innerHTML = `<h3>RC SNACKBAR eSG</h3><div style="text-align:center;font-size:.8rem">Bestellbestätigung</div><hr>
    <div style="text-align:center;font-size:.8rem">Dein Abholcode</div><div class="code">${esc(b.code)}</div><hr>
    <div style="font-size:.85rem;line-height:1.5">${esc(b.name)} (${esc(b.klasse)})<br>Abholung im Bistro:<br><b>${esc(tagName(b.datum))}<br>${b.pause}. Pause, ${PAUSEN[b.pause].von} Uhr</b></div><hr>
    ${b.positionen.map(p => `<div class="row" style="font-size:.85rem"><span>${p.menge}x ${esc(p.name)}</span><span style="white-space:nowrap">${eur(p.menge * p.cent)}</span></div>`).join("")}<hr>
    <div class="row"><b>GESAMT</b><b>${eur(b.summe_cent)}</b></div><hr>
    <div style="font-size:.75rem;text-align:center">Bezahlung bei Abholung.<br>Nenn beim Abholen deinen Code.<br>Danke für deine Bestellung!</div>`;
}
$("pdf").onclick = e => mitKnopf(e.currentTarget, () => belegPdf(letzte));
$("nochmal").onclick = betreten;

/* ---------- Anmelden ---------- */
CONFIG.KLASSEN.forEach(k => $("kl").add(new Option(k, k)));
$("f-login").addEventListener("submit", async e => {
  e.preventDefault();
  const err = $("e-login"), a = { p_name: $("nm").value, p_klasse: $("kl").value };
  if (!a.p_name.trim() || !a.p_klasse) return err.textContent = "Bitte gib deinen Namen ein und wähle deine Klasse.";
  err.textContent = "";
  await mitKnopf(e.submitter, async () => {
    const r = await ruf("anmelden", a);
    if (r.fehler) return err.textContent = r.fehler;
    sitzung.setzen(r); $("f-login").reset();
    await betreten();
  });
});
$("logout").onclick = async () => {
  // Bestellungen hängen an dieser Anmeldung, nach dem Abmelden sind sie hier nicht mehr abrufbar
  if (!$("meine").children.length || await frage("Abmelden? Deine Bestellungen bleiben gültig, du siehst sie hier aber nicht mehr. Merk dir den Abholcode.", "Abmelden")) abmelden();
};
$("agbAuf").onclick = () => $("agb").showModal();
$("agbZu").onclick = () => $("agb").close();

sitzung.lesen() ? betreten() : (kopf(), zeige("v-login"));

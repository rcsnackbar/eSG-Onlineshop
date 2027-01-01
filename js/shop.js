import { CONFIG, TESTBETRIEB } from "./config.js";
import { jetztLokal, PAUSEN, plusTage } from "./kalender.js";
import { ALLERGENE, KATEGORIEN, PACKUNGSBILD } from "./sortiment.js";
import { merk, ruf, sitzung } from "./daten.js";
import { $, abmelden, artikel, da, datumKurz, datumVoll, esc, ersterBesuch, eur, frage, frei, gruppiere, klein, kopf, meldung, mitKnopf, nacheinander, ohneDoppelte, quelle, tagName, verknuepfe, zeitpunkt, zeitraum } from "./ui.js";
import { bewege, fliege, klappeWeg, konfetti, rolle, tropfen } from "./fluessig.js";
import { buehne, naechste, nurAnmeldung } from "./anmeldung.js";
import { beutel, fuelle } from "./beutel.js";
import { bilderWarten, PLATZ, wennsDauert } from "./laden.js";
import { allergenFenster, allergenKnopf } from "./allergene.js";

const STATUS = { neu: "Bestellt", gepackt: "Abholbereit", abgeholt: "Abgeholt", nicht_abgeholt: "Nicht abgeholt", storniert: "Storniert" };
const BILD_FEHLT = '<span class="ph">🍬</span>';
let produkte = [], fenster = { zeiten: [] }, schliessungen = [], tipp = null, pause = null, gesperrt = null, korb = {}, zeit = "", kategorie = "Alle", letzte = null;
const filter = { ohne: new Set(), vegan: false, halal: false };   // bleibt nur im Speicher, ist ja etwas Persönliches
let letzteBest = null;   // für „Nochmal bestellen“
let bestellId = null;   // bleibt bei erneutem Senden gleich, damit nichts doppelt ankommt

let suchwort = "", bestellungen = [];
const schlicht = s => s.toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss").replace(/[^a-z0-9]/g, "");
const trifft = p => schlicht([p.name, p.kategorie, ...(p.teile ?? []).map(t => t.name)].join(" ")).includes(schlicht(suchwort));

const zeige = id => { $("laedt").classList.add("hidden"); ["v-login", "v-shop", "v-co", "v-done"].forEach(v => $(v).classList.toggle("hidden", v !== id)); nurAnmeldung(id === "v-login"); if (id === "v-login") anmeldeseite(); scrollTo(0, 0); };
const imKorb = () => produkte.filter(p => korb[p.id]);
const voll = z => z.voll, allesVoll = () => fenster.zeiten.length > 0 && fenster.zeiten.every(voll);
const summe = () => imKorb().reduce((s, p) => s + p.cent * korb[p.id], 0);

/* ---------- Laden ---------- */
async function laden() {
  const s = await ruf("start"); merk.setzen("start", s);
  uebernimm(s);
}
/* Der gemerkte Stand gilt nur, solange sein Bestellschluss nicht vorbei ist. Vor der Kasse wird immer frisch geladen, und Preise prüft die Datenbank. */
const gemerkt = () => { const s = merk.lesen("start"); return s?.fenster?.schluss > jetztLokal() ? s : null; };
function uebernimm(s) {
  ({ produkte, fenster, tipp, pause, schliessungen } = s);
  verknuepfe(produkte);
  if (kuerzen()) { bestellId = null; meldung("Dein Warenkorb wurde angepasst, weil etwas nicht mehr da ist."); }
  if (!fenster.zeiten.some(z => !voll(z) && `${z.datum}|${z.pause}` === zeit)) zeit = "";
  zeichneShop();
}
/* Wie viele davon passen insgesamt in den Warenkorb? Tüten und einzelne Artikel teilen sich den Bestand. */
function hoechstens(p) {
  if (!da(p)) return 0;
  const teile = q => (q.teile ?? [q]).map(t => t.id);
  const rest = (p.teile ?? [p]).map(t => frei(t) - imKorb().reduce((s, q) => s + (q !== p && teile(q).includes(t.id) ? korb[q.id] : 0), 0));
  return Math.max(0, Math.min(50, ...rest));
}
/* Nimmt aus dem Warenkorb, was es nicht mehr gibt. true = etwas geändert */
function kuerzen() {
  let neu = false;
  for (const id in korb) {
    const p = produkte.find(x => x.id === id), n = p ? Math.min(korb[id], hoechstens(p)) : 0;
    if (n !== korb[id]) { neu = true; n ? korb[id] = n : delete korb[id]; }
  }
  return neu;
}
async function ladeMeine(antwort = ruf("meine")) {
  const a = await antwort; merk.setzen("meine", a); zeichneMeine(a);
}
function zeichneMeine({ bestellungen: alle, gesperrt_bis }) {
  bestellungen = alle;
  gesperrt = gesperrt_bis;
  $("gesperrt").classList.toggle("hidden", !gesperrt);
  $("gesperrt").innerHTML = gesperrt ? `<b>Du kannst bis zum ${datumVoll(gesperrt)} nichts bestellen,</b> weil unter deinem Namen mehrere Bestellungen nicht abgeholt wurden. Stimmt das nicht oder warst du krank? Dann sprich das Team an.` : "";
  letzteBest = bestellungen.find(b => b.status !== "storniert") ?? null;
  $("letzte").classList.toggle("hidden", !letzteBest || !!gesperrt || !!pause);
  $("letzte").innerHTML = letzteBest ? `<div class="lz" aria-hidden="true">${letzteBest.positionen.flatMap(x => x.inhalt ?? [x]).map(x => produkte.find(p => p.id === x.id)).filter(p => p?.bild).slice(0, 6).map(p => bild(p, true)).join("")}</div><div><b>Zuletzt bestellt</b><br><span class="klein-text">${esc(artikel(letzteBest))}</span></div><button class="btn" id="wieder">Nochmal bestellen</button>` : "";
  const liste = bestellungen.filter(b => b.stornierbar || b.datum >= jetztLokal().slice(0, 10) && b.status !== "storniert");
  $("meineBox").classList.toggle("hidden", !liste.length);
  $("meine").innerHTML = liste.map(b => `<div class="best">
    <div><b>${esc(tagName(b.datum))} · ${b.pause}. Pause (${PAUSEN[b.pause].von} Uhr)</b>
      <span class="st ${b.entfaellt ? "warn" : b.status}">${b.entfaellt ? "Fällt aus" : STATUS[b.status]}</span><br>${b.geschenk ? `🎁 Für ${esc(b.geschenk.fuer)}: ` : ""}${esc(artikel(b))} · ${eur(b.summe_cent)}
      ${b.entfaellt ? '<br>An diesem Termin ist keine Ausgabe. Frag bitte beim Team nach.' : ""}</div>
    <button class="btn klein ghost" data-konto="${b.id}" aria-label="Bestellung für ${esc(tagName(b.datum))} ansehen">Ansehen</button></div>`).join("");
  if ($("konto").open) zeichneKonto();
}
/* Alle Bestellungen dieser Anmeldung mit ihrem Stand. Auf anderen Geräten sieht man sie nicht, weil Namen nicht geprüft werden. */
const STUFEN = [["neu", "Bestellt"], ["gepackt", "Gepackt"], ["abgeholt", "Abgeholt"]];
let aufgeklappt = null;
function zeichneKonto() {
  $("kontoInfo").textContent = bestellungen.length ? "Hier stehen die Bestellungen, die du auf diesem Gerät aufgegeben hast." : "Hier erscheinen deine Bestellungen, sobald du etwas bestellt hast.";
  $("kontoListe").innerHTML = bestellungen.map(b => {
    const i = STUFEN.findIndex(([s]) => s === b.status), heute = b.datum === jetztLokal().slice(0, 10);
    const stand = b.entfaellt ? "An diesem Termin ist keine Ausgabe. Frag bitte beim Team nach." : { neu: "Deine Bestellung ist da. Das Team packt sie zum nächsten Packtermin.", gepackt: heute ? "Liegt bereit. Hol sie heute im Bistro ab." : `Ist gepackt und liegt am ${tagName(b.datum)} für dich bereit.`, abgeholt: "Abgeholt und bezahlt.", nicht_abgeholt: "Diese Bestellung wurde nicht abgeholt.", storniert: "Diese Bestellung wurde storniert." }[b.status];
    return `<details class="konto" data-b="${b.id}" ${b.id === aufgeklappt ? "open" : ""}><summary><span><b>${esc(tagName(b.datum))}</b><br><small>${b.pause}. Pause, ${PAUSEN[b.pause].von} Uhr · ${eur(b.summe_cent)}</small></span><span class="st ${b.entfaellt ? "warn" : b.status}">${b.entfaellt ? "Fällt aus" : STATUS[b.status]}</span></summary>
      ${i >= 0 && !b.entfaellt ? `<ol class="weg" aria-hidden="true">${STUFEN.map(([, t], j) => `<li class="${j <= i ? "ja" : ""}">${t}</li>`).join("")}</ol>` : ""}
      <p>${esc(stand)}</p>
      ${b.positionen.map(p => `<div class="row"><span>${p.menge}× ${esc(p.name)}</span><span>${eur(p.menge * p.cent)}</span></div>`).join("")}
      <div class="akt">${b.status !== "storniert" ? `<button class="btn klein ghost" data-kpdf="${b.id}">PDF</button>` : ""}${b.stornierbar ? `<button class="btn klein ghost" data-storno="${b.id}">Stornieren</button>` : ""}</div></details>`;
  }).join("");
}
function kontoAuf(id) {
  aufgeklappt = id ?? bestellungen[0]?.id; zeichneKonto(); $("konto").showModal(); $("kontoT").focus();
  ladeMeine().catch(wennAbgelaufen);   // Stand auffrischen
}
$("kontoAuf").onclick = () => kontoAuf();
$("kontoZu").onclick = () => $("konto").close();
$("kontoListe").addEventListener("toggle", e => { if (e.target.open) aufgeklappt = e.target.dataset.b; }, true);
$("kontoListe").addEventListener("click", async e => {
  const { storno, kpdf } = e.target.dataset, t = e.target;
  if (kpdf) mitKnopf(t, async () => (await import("./beleg.js")).belegPdf(bestellungen.find(b => b.id === kpdf)));
  if (storno && await frage("Diese Bestellung wirklich stornieren?", "Stornieren"))
    if (await mitKnopf(t, async () => { await ruf("stornieren", { p_id: storno }); await ladeMeine(); })) meldung("Bestellung storniert.");
});
/* Anmeldung abgelaufen: neu laden, damit von der vorigen Person nichts stehen bleibt */
const NEU_AN = "rc-snackbar-neu-an";
function abgelaufen() { sitzung.setzen(null); try { sessionStorage.setItem(NEU_AN, "1"); } catch { /* egal */ } location.reload(); }
const wennAbgelaufen = e => { if (e.code === "P0401") abgelaufen(); };
/* Zurück im Shop, zum Beispiel in der Pause: gleich den neuen Stand zeigen */
document.addEventListener("visibilitychange", () => { if (!document.hidden && !$("v-shop").classList.contains("hidden")) ladeMeine().catch(wennAbgelaufen); });
async function betreten() {
  kopf();
  let platz = false;   // graue Vorschau in der Form des Shops, nur wenn er auf sich warten lässt
  const halt = wennsDauert(() => {
    platz = true; ["v-login", "v-done"].forEach(v => $(v).classList.add("hidden")); nurAnmeldung(false);
    $("laedt").innerHTML = PLATZ.shop; $("laedt").classList.remove("hidden"); scrollTo(0, 0);
  }, 400);
  const zeigen = () => {
    halt();
    zeichneSumme(); zeige("v-shop"); tropfen($("chips")).nach();
    if (platz) bewege($("v-shop"), [{ opacity: .3 }, { opacity: 1 }], 220);
    if (ersterBesuch("shop")) $("erkl").showModal();
  };
  const alt = gemerkt();   // letzter Stand auf diesem Gerät: gleich zeigen, im Hintergrund auffrischen
  if (alt) { uebernimm(alt); const m = merk.lesen("meine"); if (m) zeichneMeine(m); zeigen(); }
  await auffrischen(alt ? null : zeigen); halt();
}
/* zeigen = null: Der Shop ist schon zu sehen */
async function auffrischen(zeigen, still = false) {
  const wer = sitzung.lesen()?.token, nochDa = () => sitzung.lesen()?.token === wer;   // hat sich inzwischen jemand anderes angemeldet?
  try {
    const meine = ruf("meine"); meine.catch(() => {});   // gleichzeitig anfragen, das spart bei schlechtem Netz einen Umlauf
    await laden(); await meine; if (!nochDa()) return;
    await ladeMeine(meine); zeigen ? zeigen() : zeichneSumme();
    ladeWuensche().catch(() => { $("wuensche").innerHTML = '<p class="klein-text">Die Vorschläge konnten gerade nicht geladen werden.</p>'; });
  }
  catch (e) {
    if (!nochDa()) return;
    if (e.code === "P0401") abgelaufen();
    else if (!zeigen) {
      if (!e.code) return console.error(e);
      if (!still) meldung("Keine Verbindung. Du siehst den letzten Stand.");
      setTimeout(() => { if (nochDa()) auffrischen(null, true); }, 10000);
    }
    else { zeige("v-login"); $("e-login").textContent = e.code ? e.message : "Der Shop konnte nicht geladen werden."; if (!e.code) console.error(e); }
  }
}

/* ---------- Sortiment ---------- */
const menge = (p, n) => `<div class="qty${n ? "" : " null"}"><button data-d="-1" aria-label="${esc(p.name)}: weniger" ${n ? "" : "disabled"}>−</button><b>${n}</b>
    <button data-d="1" aria-label="${esc(p.name)}: mehr" ${n < hoechstens(p) ? "" : "disabled"}><span>+</span><span class="rein">Hinzufügen</span></button></div>`;
const preis = p => `<div class="pr">${p.cent < p.normal ? `<s aria-label="statt ${eur(p.normal)}">${eur(p.normal)}</s> ` : ""}${eur(p.cent)}</div>`;
/* Was oben steht, wird zuerst geladen (vorn), der Rest erst beim Scrollen */
const bild = (p, vorn) => p.bild ? `<img ${quelle(p.bild)} alt="" ${vorn ? 'fetchpriority="high"' : 'loading="lazy"'} decoding="async">`
  : p.teile ? p.teile.map(t => t.bild ? `<img ${quelle(t.bild)} alt="" loading="lazy" decoding="async">` : BILD_FEHLT).join("") : BILD_FEHLT;
const einzeln = p => PACKUNGSBILD[p.bild] ? `<div class="einzeln">Einzeln: ${PACKUNGSBILD[p.bild]}</div>` : "";
const inhalt = p => p.teile ? `<div class="inh">${p.teile.map(t => esc(t.name)).join(" + ")}</div>` : "";
/* „Erhältlich ab“: schon bestellbar, aber erst ab diesem Tag abholbar. Eine Tüte richtet sich nach ihren Artikeln. */
const abWann = p => (p.teile ?? [p]).reduce((m, t) => t.ab > m ? t.ab : m, "");
const abMarke = p => abWann(p) > jetztLokal().slice(0, 10) ? `Ab ${datumKurz(abWann(p))}` : "";
const knapp = p => da(p) && frei(p) <= 3 ? `<div class="knapp">Nur noch wenige da</div>` : "";

/* Was nicht geprüft ist, passt zu keinem Filter */
const gefiltert = () => filter.vegan || filter.halal || filter.ohne.size > 0;
const passt = p => !gefiltert() || !!p.angaben && (!filter.vegan || p.angaben.vegan) && (!filter.halal || p.angaben.halal)
  && ![...p.angaben.allergene, ...p.angaben.spuren].some(a => filter.ohne.has(a));

function karte(p) {
  const n = korb[p.id] || 0, d = document.createElement("div");
  d.className = `pc${n ? " in" : ""}${da(p) ? "" : " out"}`;
  d.dataset.p = p.id;
  d.innerHTML = `${!da(p) ? '<span class="bdg red">Ausverkauft</span>' : p.cent < p.normal ? `<span class="bdg gruen">${eur(p.normal - p.cent)} günstiger</span>` : p.aktion || abMarke(p) ? `<span class="bdg">${p.aktion ? "Aktion" : ""}${p.aktion && abMarke(p) ? " · " : ""}${abMarke(p)}</span>` : ""}
    <div class="img${p.teile ? " tuete" : ""}">${bild(p)}</div>
    <div class="nm">${esc(p.name)}</div>${einzeln(p)}${inhalt(p)}${preis(p)}${knapp(p)}${allergenKnopf(p)}${menge(p, n)}`;
  return d;
}
/* Papiertüte mit den ersten drei Artikeln und dem eigenen Namen auf dem Schild */
const tueteMit = liste => beutel(liste.filter(p => p?.bild).slice(0, 3).map(p => p.bild), sitzung.lesen()?.name, sitzung.lesen()?.klasse);
let held = "";
function zeichneHeld() {
  const l = [tipp && produkte.find(p => p.id === tipp.produkt), ...produkte.filter(p => p.aktion), ...produkte].filter(p => p && da(p) && p.bild);
  const neu = tueteMit([...new Set(l)]);
  if (neu !== held) { $("heldTuete").innerHTML = held = neu; fuelle($("heldTuete")); }   // nur neu bauen, wenn sich etwas ändert, sonst liefe die Animation jedes Mal
}
function zeichneTipp() {
  const p = tipp && produkte.find(x => x.id === tipp.produkt), n = p ? korb[p.id] || 0 : 0;
  $("tipp").classList.toggle("hidden", !p || !da(p) || !passt(p));
  if (!p) return;
  $("tipp").dataset.p = p.id;
  $("tipp").innerHTML = `<div class="img${p.teile ? " tuete" : ""}">${bild(p)}</div>
    <div><h2>Snack der Woche</h2><div class="gross">${esc(p.name)}</div>${inhalt(p)}${tipp.text ? `<p>${esc(tipp.text)}</p>` : ""}${einzeln(p)}${allergenKnopf(p)}</div>
    <div class="kauf">${p.cent < p.normal ? `<span class="bdg gruen">${eur(p.normal - p.cent)} günstiger</span>` : ""}${preis(p)}${knapp(p)}${menge(p, n)}<small class="klein-text">bis ${datumKurz(tipp.bis)}</small></div>`;
}
function zeichneShop() {
  const kats = [...new Set([...KATEGORIEN, ...produkte.map(p => p.kategorie)])].filter(k => produkte.some(p => p.kategorie === k));
  if (!kats.includes(kategorie)) kategorie = "Alle";
  const leiste = tropfen($("chips"));
  $("chips").innerHTML = ["Alle", ...kats].map(k => `<button class="chip" data-k="${esc(k)}" aria-pressed="${k === kategorie}">${esc(k)}</button>`).join("");
  if (!$("v-shop").classList.contains("hidden")) leiste.nach();
  zeichneTipp(); zeichneHeld();
  const sicht = produkte.filter(passt), weg = produkte.length - sicht.length, offeneAngaben = produkte.filter(p => !p.angaben).length;
  $("filterN").textContent = gefiltert() ? " (aktiv)" : "";
  $("filterInfo").classList.toggle("hidden", !gefiltert());
  $("filterInfo").textContent = `${weg} von ${produkte.length} Artikeln ausgeblendet.${offeneAngaben ? ` Bei ${offeneAngaben} davon sind die Angaben noch nicht geprüft.` : ""}${filter.halal && !produkte.some(p => p.angaben?.halal) ? " Halal ist bisher bei keinem Artikel bestätigt." : ""}`;
  $("aktGrid").replaceChildren(...sicht.filter(p => p.aktion).map(karte));
  const pl = CONFIG.PLAKAT, plP = pl && sicht.find(p => p.id === pl.produkt && p.aktion && da(p) && p.cent === pl.cent && p.ab === pl.ab);
  $("plakat").classList.toggle("hidden", !plP);
  if (plP && !$("plakat").firstChild) $("plakat").innerHTML = `<img src="${pl.bild}" srcset="${klein(pl.bild)} 720w, ${pl.bild} 1100w" sizes="(max-width: 760px) calc(100vw - 34px), 698px" alt="${esc(pl.text)}" width="1100" height="578" loading="lazy" decoding="async">`;
  $("aktBox").classList.toggle("hidden", !sicht.some(p => p.aktion));
  $("tueten").replaceChildren(...sicht.filter(p => p.teile).map(karte));
  $("tuetenBox").classList.toggle("hidden", !sicht.some(p => p.teile));
  // Unter "Alle" stehen Tüten und Aktionsartikel nur oben, in ihrer Kategorie aber auch unten.
  const treffer = suchwort ? produkte.filter(trifft) : [];
  $("v-shop").classList.toggle("sucht", !!suchwort);
  $("sortT").textContent = !suchwort ? "Sortiment" : treffer.length ? `${treffer.length} Treffer` : "Nichts gefunden";
  if (suchwort && !treffer.some(passt)) $("grid").innerHTML = `<p class="leerung">${treffer.length ? "Dein Allergen-Filter blendet die Treffer aus." : "Schreib es anders oder schlag es unten fürs Sortiment vor."}</p>`;
  else $("grid").replaceChildren(...sicht.filter(p => suchwort ? trifft(p) : kategorie === "Alle" ? !p.aktion && !p.teile : p.kategorie === kategorie).map(karte));

  $("pause").classList.toggle("hidden", !pause);
  if (pause) $("pause").innerHTML = `<h2>Die eSG hat gerade geschlossen</h2><p>${esc(pause.text) || "Zurzeit kannst du nichts bestellen."}${pause.bis ? ` Ab ${esc(tagName(plusTage(pause.bis, 1)))} geht es weiter.` : ""}</p><p class="klein-text">Schon aufgegebene Bestellungen findest du unter „Meine Bestellungen“.</p>`;
  const heute = jetztLokal().slice(0, 10), offen = fenster.zeiten.length > 0 && !pause;
  $("schluss").textContent = offen && allesVoll() ? `Alle Pausen sind voll. Bestellen geht wieder: ${zeitpunkt(fenster.schluss)}` : offen ? `Bestellschluss: ${zeitpunkt(fenster.schluss)}` : pause ? "" : "Zurzeit sind keine Abholzeiten eingetragen.";
  $("schluss2").textContent = offen ? `Bestellschluss für diese Abholzeiten ist ${zeitpunkt(fenster.schluss)}. Bis dahin kannst du kostenlos stornieren.` : "";
  // Nur Schließungen nennen, die die nächsten Abholzeiten betreffen
  const bald = offen ? ohneDoppelte(schliessungen).filter(s => s.von <= fenster.zeiten.at(-1).datum && s.bis >= heute) : [];
  $("frei").classList.toggle("hidden", !bald.length);
  $("frei").innerHTML = bald.length ? `<b>Keine Ausgabe:</b> ${bald.map(s => `${esc(s.name)} (${zeitraum(s)}${s.pausen ? `, nur ${s.pausen.join(". und ")}. Pause` : ""})`).join(" · ")}<br><b>Nächste Abholung:</b> ${esc(tagName(fenster.zeiten[0].datum))}, ${fenster.zeiten[0].pause}. Pause` : "";
  zeichneSumme(); bilderWarten($("v-shop"));
}
function zeichneSumme() {
  const s = summe(), n = Object.values(korb).reduce((a, b) => a + b, 0);
  rolle($("tot"), eur(s)); rolle($("tot2"), eur(s)); $("totText").textContent = eur(s);
  $("bar").classList.toggle("leer", !n);
  const zuWenig = s < CONFIG.MIN_CENT, zuViel = s > CONFIG.MAX_CENT;
  $("hint").textContent = pause ? "Bestellen geht gerade nicht" : allesVoll() ? `Alle Pausen voll. Wieder offen: ${zeitpunkt(fenster.schluss)}` : zuViel ? `Höchstens ${eur(CONFIG.MAX_CENT)} pro Bestellung`
    : zuWenig ? `Mindestbestellwert ${eur(CONFIG.MIN_CENT)}` : `${n} Artikel · bezahlt wird bei der Abholung`;
  $("zurKasse").disabled = !!gesperrt || !!pause || zuWenig || zuViel || !fenster.zeiten.length || allesVoll();
}
$("plakat").onclick = () => allergenFenster(produkte.find(p => p.id === CONFIG.PLAKAT.produkt));
$("suche").addEventListener("input", e => { suchwort = schlicht(e.target.value) && e.target.value; zeichneShop(); });
$("v-shop").addEventListener("click", async e => {
  const k = e.target.closest("[data-info], .img, .nm, .gross")?.closest("[data-p]");
  if (k) return allergenFenster(produkte.find(p => p.id === k.dataset.p));
  const t = e.target.closest("button"); if (!t) return;
  if (t.dataset.k) { kategorie = t.dataset.k; zeichneShop(); $("chips").querySelector("[aria-pressed=true]").focus(); }
  if (t.dataset.d) {
    const id = t.closest("[data-p]").dataset.p, p = produkte.find(x => x.id === id), max = hoechstens(p);
    const n = Math.min(max, Math.max(0, (korb[id] || 0) + +t.dataset.d));
    n ? korb[id] = n : delete korb[id];
    bestellId = null;
    // Alle Karten, denn eine Tüte kann einem anderen Artikel das letzte Stück wegnehmen
    document.querySelectorAll("[data-p]").forEach(k => {
      const q = produkte.find(x => x.id === k.dataset.p), m = korb[q.id] || 0;
      k.classList.toggle("in", m > 0); rolle(k.querySelector(".qty b"), m);
      const q0 = k.querySelector(".qty"), war = q0.classList.contains("null");
      q0.classList.toggle("null", !m);
      if (war && m) {   // ein Knopf teilt sich in zwei
        const x = q0.offsetWidth / 2 - 20;
        bewege(q0.firstElementChild, [{ transform: `translateX(${x}px) scale(.5)` }, { transform: "none" }], 380);
        bewege(q0.lastElementChild, [{ transform: `translateX(${-x}px) scale(.5)` }, { transform: "none" }], 380);
      } else if (!war && !m) bewege(q0.lastElementChild, [{ transform: "scaleX(.4)" }, { transform: "none" }], 320);
      k.querySelector('[data-d="-1"]').disabled = !m; k.querySelector('[data-d="1"]').disabled = m >= hoechstens(q);
    });
    if (t.disabled) t.parentElement.querySelector(n ? '[data-d="-1"]' : '[data-d="1"]').focus();
    zeichneSumme();
    if (+t.dataset.d > 0) fliege(t.closest("[data-p]").querySelector(".img img"), $("bar"));
  }
  if (t.id === "wieder") nochmal(t);
  if (t.dataset.w) stimme(t.dataset.w);
  if (t.dataset.konto) kontoAuf(t.dataset.konto);
});
document.addEventListener("error", e => { if (e.target.matches?.(".img img")) e.target.outerHTML = BILD_FEHLT; }, true);

/* Legt die letzte Bestellung in den Warenkorb und geht zur Kasse, bestellt wird erst dort */
async function nochmal(knopf) {
  if (Object.keys(korb).length && !await frage("Deinen Warenkorb durch die letzte Bestellung ersetzen?", "Ersetzen")) return;
  await mitKnopf(knopf, async () => {
    korb = {}; bestellId = null; await laden();
    for (const x of letzteBest.positionen) korb[x.id] = x.menge;
    const fehlt = kuerzen(); zeichneShop();
    if (fehlt) return meldung(imKorb().length ? "Nicht alles ist noch da. Der Rest liegt im Warenkorb." : "Davon ist gerade leider nichts da.");
    if ($("zurKasse").disabled) return meldung($("hint").textContent);
    $("e-best").textContent = ""; zeichneKasse(); zeige("v-co");
  });
}

/* ---------- Allergenfilter ---------- */
$("filterE").innerHTML = [["vegan", "Nur vegan"], ["halal", "Nur halal"]].map(([k, t]) => `<label><input type="checkbox" role="switch" data-e="${k}"> ${t}</label>`).join("");
$("filterA").innerHTML = ALLERGENE.map(a => `<label><input type="checkbox" value="${a}"> ${a}</label>`).join("");
$("filter").addEventListener("change", e => {
  const t = e.target;
  if (t.dataset.e) filter[t.dataset.e] = t.checked;
  else t.checked ? filter.ohne.add(t.value) : filter.ohne.delete(t.value);
  zeichneShop();
});

/* ---------- Wünsche ---------- */
const HERZ = '<svg class="herz" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20.5C5 15.6 2.8 12.3 2.8 8.7 2.8 5.9 4.9 4 7.3 4 9.3 4 11 5.1 12 7c1-1.9 2.7-3 4.7-3 2.400 0 4.500 1.9 4.500 4.7 0 3.600-2.200 6.9-9.200 11.8z"/><path class="voll" d="M12 20.5C5 15.6 2.8 12.3 2.8 8.7 2.8 5.9 4.9 4 7.3 4 9.3 4 11 5.1 12 7c1-1.9 2.7-3 4.7-3 2.400 0 4.500 1.9 4.500 4.7 0 3.600-2.200 6.9-9.200 11.8z"/></svg>';
let wunschListe = [];
async function ladeWuensche() { wunschListe = await ruf("wuensche"); zeichneWuensche(); }
/* Das Herz füllt sich sofort. Klappt das Speichern nicht, springt es auf den letzten gespeicherten Stand zurück. */
function stimme(id) {
  const w = wunschListe.find(x => x.id === id), an = !w.meine;
  w.sicher ??= { meine: w.meine, stimmen: w.stimmen };
  Object.assign(w, { meine: an, stimmen: w.stimmen + (an ? 1 : -1) });
  const neu = { meine: w.meine, stimmen: w.stimmen };
  zeichneWuensche();
  const k = $("wuensche").querySelector(`[data-w="${id}"]`); k.focus();
  rolle(k.querySelector("span:last-child"), w.stimmen, w.stimmen + (an ? -1 : 1));
  if (an) bewege(k.querySelector(".voll"), [{ transform: "scale(0)" }, { transform: "scale(1.25)", offset: .6 }, { transform: "none" }], 320);
  nacheinander(id, () => ruf("stimme", { p_id: id, p_an: an })).then(() => { w.sicher = neu; }, () => {
    Object.assign(w, w.sicher); zeichneWuensche(); meldung("Deine Stimme wurde nicht gespeichert. Versuch es noch einmal.");
  });
}
function zeichneWuensche() {
  $("wuensche").innerHTML = wunschListe.map(w => `<div class="best"><div><b>${esc(w.text)}</b>${w.frei ? "" : '<br><span class="klein-text">Wartet auf das Team, nur du siehst das.</span>'}</div>
    ${w.frei ? `<button class="chip" data-w="${w.id}" aria-pressed="${w.meine}" aria-label="${esc(w.text)}: ${w.meine ? "Stimme zurücknehmen" : "dafür stimmen"}, ${w.stimmen} Stimmen">${HERZ}Will ich auch · <span>${w.stimmen}</span></button>` : ""}</div>`).join("")
    || '<p class="klein-text">Noch keine Vorschläge. Mach den ersten!</p>';
}
$("f-wunsch").addEventListener("submit", async e => {
  e.preventDefault();
  const p_text = $("wu").value.trim();
  $("e-wunsch").textContent = p_text.length < 2 ? "Schreib kurz auf, was du dir wünschst." : "";
  if (p_text.length < 2) return;
  if (await mitKnopf(e.submitter, async () => { await ruf("wunsch", { p_text }); await ladeWuensche(); })) { $("wu").value = ""; meldung("Danke! Das Team schaut sich deinen Vorschlag an."); }
});

/* ---------- Kasse ---------- */
function zeichneKasse() {
  $("sum").innerHTML = imKorb().map(p => `<div class="row kz2"><span><b>${korb[p.id]}×</b> ${esc(p.name)}${p.teile ? `<br><small class="klein-text">${p.teile.map(t => esc(t.name)).join(", ")}</small>` : ""}</span><span>${eur(korb[p.id] * p.cent)}</span><button class="raus" data-raus="${p.id}" aria-label="${esc(p.name)} entfernen">×</button></div>`).join("");
  const spaet = imKorb().reduce((m, p) => abWann(p) > abWann(m) ? p : m, imKorb()[0]), zeiten = fenster.zeiten.filter(z => z.datum >= abWann(spaet));
  if (!zeiten.some(z => !voll(z) && `${z.datum}|${z.pause}` === zeit)) zeit = "";
  $("zeiten").innerHTML = (zeiten.length < fenster.zeiten.length ? `<p class="hinweis">${esc(spaet.name)} gibt es erst ab dem ${datumKurz(abWann(spaet))} ${zeiten.length ? "Deshalb fehlen frühere Pausen." : "Bis dahin gibt es noch keine wählbare Pause. Nimm den Artikel heraus oder bestell später."}</p>` : "") + (zeiten.length && zeiten.every(voll) ? `<p class="hinweis">Diese Pausen sind alle voll. Neue Abholzeiten gibt es wieder: ${zeitpunkt(fenster.schluss)}</p>` : "") + Object.entries(gruppiere(zeiten, z => z.datum)).map(([d, zs]) => `<div class="tag" role="group" aria-label="${esc(tagName(d))}"><h3>${esc(tagName(d))}</h3><div class="zeiten">${zs.map(z => {
    const w = `${z.datum}|${z.pause}`;
    return `<label class="zeit"><input type="radio" name="zeit" value="${w}" ${w === zeit ? "checked" : ""} ${voll(z) ? "disabled" : ""}><span>${z.pause}. Pause<small>${z.von}–${z.bis}</small>${voll(z) ? "<small>Voll</small>" : ""}</span></label>`;
  }).join("")}</div></div>`).join("");
}
$("zurKasse").onclick = e => mitKnopf(e.currentTarget, async () => {
  await laden(); $("e-best").textContent = ""; if (!imKorb().length) return; zeichneKasse(); zeige("v-co");
}).then(zeichneSumme);
$("g-box").classList.toggle("hidden", !CONFIG.VERSCHENKEN);
document.querySelectorAll(".nur-geschenk").forEach(x => x.classList.toggle("hidden", !CONFIG.VERSCHENKEN));
$("mailBox").classList.toggle("hidden", !TESTBETRIEB);   // erst zeigen, wenn wirklich Mails verschickt werden
$("g-an").onchange = e => { $("geschenk").classList.toggle("hidden", !e.target.checked); if (e.target.checked) $("g-fuer").focus(); };
["g-an", "g-fuer", "g-text"].forEach(id => $(id).addEventListener("change", () => { bestellId = null; }));
$("zurueck").onclick = () => zeige("v-shop");
$("sum").addEventListener("click", async e => {
  const id = e.target.dataset.raus; if (!id || !korb[id]) return;
  delete korb[id]; bestellId = null; $("e-best").textContent = "";
  await klappeWeg(e.target.closest(".row"));
  zeichneShop();
  if (!imKorb().length) { zeige("v-shop"); return meldung("Dein Warenkorb ist leer."); }
  zeichneKasse(); $("sum").querySelector("button").focus();
});
$("zeiten").addEventListener("change", e => { zeit = e.target.value; bestellId = null; $("e-best").textContent = ""; });

$("f-best").addEventListener("submit", async e => {
  e.preventDefault();
  const err = $("e-best"), go = $("go");
  const p_geschenk = $("g-an").checked ? { fuer: $("g-fuer").value.trim(), nachricht: $("g-text").value.trim() } : null;
  if (p_geschenk && !p_geschenk.fuer) return err.textContent = "Bitte schreib auf, für wen das Geschenk ist.";
  const mail = $("mail").value.trim();
  if (mail && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) return err.textContent = "Die E-Mail-Adresse ist unvollständig. Du kannst das Feld auch leer lassen.";
  if (summe() < CONFIG.MIN_CENT) return err.textContent = `Der Mindestbestellwert ist ${eur(CONFIG.MIN_CENT)}. Leg im Sortiment noch etwas dazu.`;
  if (!zeit) return err.textContent = "Bitte wähle eine Pause für die Abholung.";
  const [datum, pause] = zeit.split("|");
  err.textContent = ""; go.disabled = true;
  const halt = [wennsDauert(() => { go.textContent = "Wird reserviert …"; go.setAttribute("aria-busy", "true"); }),
    wennsDauert(() => meldung("Die Verbindung ist gerade langsam. Lass die Seite offen, deine Bestellung kommt nicht doppelt an."), 5000)];
  try {
    bestellId ??= crypto.randomUUID();
    letzte = await ruf("bestellen", {
      p_id: bestellId, p_positionen: imKorb().map(p => ({ id: p.id, menge: korb[p.id] })),
      p_datum: datum, p_pause: +pause, p_summe: summe(), p_geschenk,
    });
    benachrichtigen(letzte);
    merk.setzen("meine", { bestellungen: [letzte, ...bestellungen], gesperrt_bis: gesperrt });
    korb = {}; zeit = ""; bestellId = null; suchwort = $("suche").value = "";
    $("g-an").checked = false; $("g-fuer").value = $("g-text").value = ""; $("geschenk").classList.add("hidden");
    ticket(letzte); mailVorschau(letzte, mail); zeige("v-done");
  } catch (x) {
    if (x.code === "P0401") abgelaufen();
    else {
      err.textContent = x.code ? x.message : "Die Bestellung konnte nicht übermittelt werden. Versuch es noch einmal.";
      if (!x.code) console.error(x);
      if (x.code?.startsWith("P0")) { await laden().catch(() => {}); zeichneKasse(); }
    }
  } finally { halt.forEach(h => h()); go.disabled = false; go.removeAttribute("aria-busy"); go.textContent = "Jetzt reservieren"; }
});

/* Mail ans Team über Formspree. Ohne Namen und Klasse, die stehen nur im Teambereich. */
function benachrichtigen(b) {
  if (TESTBETRIEB || !CONFIG.FORMSPREE_ID) return;
  fetch(`https://formspree.io/f/${CONFIG.FORMSPREE_ID}`, {
    method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, keepalive: true,
    body: JSON.stringify({ _subject: "Neue Bestellung", Abholung: `${datumVoll(b.datum)}, ${b.pause}. Pause`, Bestellung: artikel(b), Summe: eur(b.summe_cent) }),
  }).catch(() => {});
}

function ticket(b) {
  const drin = b.positionen.flatMap(x => x.inhalt ?? [x]).map(x => produkte.find(p => p.id === x.id));
  $("fertig").innerHTML = `${tueteMit([...new Set(drin)])}<h2>Reserviert!</h2><div class="bring">Bring <b>${eur(b.summe_cent)}</b> mit</div><p>Kartenzahlung geht auch. Nenn beim Abholen deinen Namen und deine Klasse.</p>`;
  fuelle($("fertig")); konfetti($("fertig"));
  $("ticket").innerHTML = `<h3>RC SNACKBAR eSG</h3><div style="text-align:center;font-size:.8rem">Reservierung</div><hr>
    <div style="font-size:.85rem;line-height:1.5"><b>${esc(b.name)} (${esc(b.klasse)})</b><br>Abholung im Bistro:<br><b>${esc(tagName(b.datum))}<br>${b.pause}. Pause, ${PAUSEN[b.pause].von} Uhr</b>${b.geschenk ? `<br>Geschenk für: <b>${esc(b.geschenk.fuer)}</b>` : ""}</div><hr>
    ${b.positionen.map(p => `<div class="row" style="font-size:.85rem"><span>${p.menge}x ${esc(p.name)}</span><span style="white-space:nowrap">${eur(p.menge * p.cent)}</span></div>`).join("")}<hr>
    <div class="row"><b>GESAMT</b><b>${eur(b.summe_cent)}</b></div><hr>
    <div style="font-size:.75rem;text-align:center">Bezahlung bei Abholung.<br>Danke für deine Bestellung!</div>`;
}
/* So sähe die Bestätigung aus. Es wird nichts verschickt und die Adresse nicht gespeichert. */
function mailVorschau(b, an) {
  $("mailVor").classList.toggle("hidden", !an);
  $("mailVor").innerHTML = an ? `<h2>So sähe deine Mail aus</h2><p class="hinweis"><b>Das ist nur eine Vorschau.</b> Es wurde keine Mail verschickt, und deine Adresse wurde nicht gespeichert.</p>
    <div class="mail"><div class="mk"><b>RC Snackbar eSG</b><br>An: ${esc(an)}<br>Betreff: Deine Vorbestellung für ${esc(datumKurz(b.datum))}, ${b.pause}. Pause</div>
      <div class="mt"><p>Hallo ${esc(b.name.split(" ")[0])},</p><p>deine Bestellung ist angekommen. Du kannst sie am <b>${esc(datumVoll(b.datum))} in der ${b.pause}. Pause (${PAUSEN[b.pause].von} Uhr)</b> im Bistro abholen.</p>
        ${b.positionen.map(p => `<div class="row"><span>${p.menge}× ${esc(p.name)}</span><span>${eur(p.menge * p.cent)}</span></div>`).join("")}
        <div class="row"><b>Gesamt</b><b>${eur(b.summe_cent)}</b></div>
        <p>Nenn beim Abholen deinen Namen und deine Klasse. Bezahlt wird vor Ort. Bis zum Bestellschluss kannst du im Shop kostenlos stornieren.</p><p>Bis bald im Bistro<br>dein Snackbar-Team</p></div></div>` : "";
}
$("pdf").onclick = e => mitKnopf(e.currentTarget, async () => (await import("./beleg.js")).belegPdf(letzte));
$("nochmal").onclick = betreten;

/* ---------- Anmelden ---------- */
async function anmeldeseite() {
  if ($("buehne").children.length) return;
  buehne($("buehne"), { name: $("nm"), klasse: $("kl") }, { name: "Dein Name", klasse: "Klasse" });
  $("wann").classList.add("laedt");
  try { const s = await ruf("start"); merk.setzen("start", s); $("wann").textContent = naechste(s.fenster, s.pause); } catch { /* geht auch ohne */ }
  $("wann").classList.remove("laedt");
}
CONFIG.KLASSEN.forEach(k => $("kl").add(new Option(k, k)));
$("f-login").addEventListener("submit", async e => {
  e.preventDefault();
  const err = $("e-login"), a = { p_name: $("nm").value, p_klasse: $("kl").value };
  if (!a.p_name.trim() || !a.p_klasse) return err.textContent = "Bitte gib deinen Namen ein und wähle deine Klasse.";
  err.textContent = "";
  await mitKnopf(e.submitter, async () => {
    const r = await ruf("anmelden", a);
    if (r.fehler) return err.textContent = r.fehler;
    sitzung.setzen({ ...r, merken: !$("fremd").checked }); $("f-login").reset();
    await betreten();
  });
});
$("logout").onclick = async () => {
  // Bestellungen hängen an dieser Anmeldung, nach dem Abmelden sind sie hier nicht mehr abrufbar
  if (!$("meine").children.length || await frage("Abmelden? Deine Bestellungen bleiben gültig, du siehst sie hier aber nicht mehr. Merk dir den Abholtermin.", "Abmelden")) abmelden();
};
/* ---------- Als App auf den Startbildschirm ---------- */
let installieren = null;
addEventListener("beforeinstallprompt", e => { e.preventDefault(); installieren = e; });
if (matchMedia("(display-mode: standalone)").matches || navigator.standalone) $("appAuf").classList.add("hidden");
$("appAuf").onclick = async () => {
  if (!installieren) return $("app").showModal();
  installieren.prompt(); await installieren.userChoice; installieren = null;
};
$("erklAuf").onclick = () => $("erkl").showModal();
$("erklZu").onclick = () => $("erkl").close();
$("appZu").onclick = () => $("app").close();
$("agbAuf").onclick = () => $("agb").showModal();
$("agbZu").onclick = () => $("agb").close();

navigator.serviceWorker?.register("sw.js").catch(() => {});   // nur fürs schnellere Laden, der Shop geht auch ohne
sitzung.lesen() ? betreten() : (kopf(), zeige("v-login"));
try { if (sessionStorage.getItem(NEU_AN)) { sessionStorage.removeItem(NEU_AN); if (!sitzung.lesen()) $("e-login").textContent = "Bitte melde dich neu an."; } } catch { /* egal */ }

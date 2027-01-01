import { bewege, klappeWeg, rolle, tropfen } from "./fluessig.js";
import { buehne, nurAnmeldung } from "./anmeldung.js";
import { CONFIG, TESTBETRIEB } from "./config.js";
import { jetztLokal, KALENDER_BIS, PAUSEN, plusTage } from "./kalender.js";
import { ALLERGENE, KATEGORIEN, stuecke } from "./sortiment.js";
import { alsCsv, auswertungHtml, beginn, beispielZeilen, ende, ZEITRAEUME } from "./auswertung.js";
import { merk, ruf, sitzung } from "./daten.js";
import { bilderWarten, PLATZ, wennsDauert } from "./laden.js";
import { $, abmelden, artikel, ersterBesuch, da, datumKurz, datumVoll, esc, eur, frage, frei, gruppiere, klein, kopf, meldung, mitKnopf, nacheinander, ohneDoppelte, tagName, verknuepfe, zeitpunkt, zeitraum } from "./ui.js";

const ich = sitzung.lesen(), admin = ich?.rolle === "admin";
const alles = admin || ich?.rolle === "vorstand";   // der Vorstand sieht alles, freie Tage und Zugänge ändern nur Admins
const ROLLEN = [["team", "Team"], ["vorstand", "Vorstand"], ["admin", "Admin"]];
const REITER = [["packen", "Packen"], ["ausgabe", "Ausgabe"], ["sortiment", "Artikel"], ["bestand", "Bestand"], ["wuensche", "Wünsche"], ["kalender", "Öffnung"], ...(alles ? [["auswertung", "Auswertung"], ["personen", "Team"]] : [])];
const OFFEN = ["neu", "gepackt"], TEXT = { neu: "Neu", gepackt: "Gepackt", abgeholt: "Abgeholt", nicht_abgeholt: "Nicht abgeholt" };
let reiter = REITER.some(([k]) => k === location.hash.slice(1)) ? location.hash.slice(1) : "packen";
let best = [], start = null, personen = [], bekannt = null, neueCodes = [];
let nichtDa = [], wuensche = [], zeilen = null, zeitraumWahl = "30", beispiel = false, teil = "artikel", gesucht = "", verlauf = [], uebersicht = false;
let pause = null;   // laufende Ausgabe {k, beendet}, übersteht ein Neuladen
try { pause = JSON.parse(localStorage.getItem("rc-snackbar-pause")); } catch { /* egal */ }
const merkePause = p => { pause = p; try { p ? localStorage.setItem("rc-snackbar-pause", JSON.stringify(p)) : localStorage.removeItem("rc-snackbar-pause"); } catch { /* egal */ } };

/* Beim Packen abgehakte Artikel, je Bestellung. Bleibt auf diesem Gerät, bis die Bestellung gepackt ist. */
let gehakt = {};
try { gehakt = JSON.parse(localStorage.getItem("rc-snackbar-gehakt")) ?? {}; } catch { /* egal */ }
const merkeHaken = () => { try { localStorage.setItem("rc-snackbar-gehakt", JSON.stringify(gehakt)); } catch { /* egal */ } };
const ungehakt = b => { const l = zaehle([b], true); return l.length > 1 ? l.filter(p => !gehakt[b.id]?.includes(p.name)) : []; };

const AKTIV = "rc-snackbar-aktiv", aktiv = () => { const t = Date.now(); try { sessionStorage.setItem(AKTIV, t); } catch { /* privater Modus */ } return t; };
const schluessel = b => `${b.datum}|${b.pause}`;
const titel = k => { const [d, p] = k.split("|"); return `${tagName(d)} · ${p}. Pause (${PAUSEN[p].von} Uhr)`; };
/* einzeln: Snack-Tüten in ihre Artikel zerlegen */
function zaehle(liste, einzeln = false) {
  const z = Object.create(null);
  for (const b of liste) for (const p of einzeln ? stuecke(b.positionen) : b.positionen) { const e = z[p.id] ??= { name: p.name, menge: 0, cent: 0 }; e.menge += p.menge; e.cent += p.menge * p.cent; }
  return Object.values(z).sort((a, b) => a.name.localeCompare(b.name, "de"));
}

/* ---------- Laden ---------- */
let lauf = 0, neuester = 0;
/* kurz: nur Bestellungen, das reicht beim regelmäßigen Nachsehen. Sortiment und Wünsche ändern sich selten. */
async function laden(kurz = false) {
  const n = ++lauf;
  const [b, nd, ...rest] = await Promise.all([ruf("team"), ruf("nicht_abgeholt"), ...(kurz ? [] : [ruf("team_start"), ruf("team_wuensche"), alles ? ruf("personen") : []])]);
  if (n > neuester) {   // eine ältere Antwort, die später ankommt, überschreibt nichts
    neuester = n; best = b; nichtDa = nd;
    for (const x of best) if (unterwegs.has(x.id)) { x.sicher = x.status; x.status = unterwegs.get(x.id); }
  }
  if (!kurz) { [start, wuensche, personen] = rest; verknuepfe(start.produkte); }
  if (alles && reiter === "auswertung") await ladeZeilen();
  if (reiter === "sortiment" && teil === "verlauf") verlauf = await ruf("verlauf");
  for (const id in gehakt) if (!best.some(b => b.id === id && b.status === "neu")) delete gehakt[id];
  merkeHaken();
  // In der Pause gleich zeigen, was jetzt abgeholt wird: ab 10 Minuten vorher, bis 15 Minuten danach
  if (!pause && !uebersicht) {
    const heute = jetztLokal(), min = t => +t.slice(0, 2) * 60 + +t.slice(3, 5), jetzt = min(heute.slice(11));
    const b = best.find(b => b.datum === heute.slice(0, 10) && OFFEN.includes(b.status) && !b.entfaellt && jetzt >= min(PAUSEN[b.pause].von) - 10 && jetzt <= min(PAUSEN[b.pause].bis) + 15);
    if (b) { merkePause({ k: schluessel(b), beendet: false }); if (!location.hash && !bekannt) reiter = "ausgabe"; }
  }
  const neu = best.filter(b => bekannt && !bekannt.has(b.id));
  bekannt = new Set(best.map(b => b.id));
  if (neu.length) meldung(neu.length === 1 ? `Neue Bestellung von ${neu[0].name} (${neu[0].klasse})` : `${neu.length} neue Bestellungen`);
  zeigeStand();
}
/* ---------- Status sofort zeigen, im Hintergrund speichern ---------- */
const unterwegs = new Map();   // Bestellung → Status, den die Datenbank noch nicht bestätigt hat
const zeigeStand = () => { $("stand").textContent = unterwegs.size ? "Wird gespeichert …" : `Stand ${jetztLokal().slice(11)} Uhr`; };
const warte = ms => new Promise(ok => setTimeout(ok, ms));
/* Bei schlechtem WLAN noch zweimal versuchen. Derselbe Status zweimal schadet nicht. */
async function sendeStatus(id, status) {
  for (const pause of [2000, 5000, 0]) {
    try { return await ruf("status", { p_id: id, p_status: status }); }
    catch (e) { if (e.code !== "netz" || !pause) throw e; await warte(pause); }
  }
}
async function setzeStatus(liste, status, text = "") {
  for (const b of liste) { b.sicher ??= b.status; b.status = status; unterwegs.set(b.id, status); }
  zeigeStand();
  const erg = await Promise.allSettled(liste.map(async b => {
    try { await nacheinander(b.id, () => sendeStatus(b.id, status)); const x = best.find(y => y.id === b.id); if (x) x.sicher = status; }
    catch (e) { const x = best.find(y => y.id === b.id); if (x && unterwegs.get(b.id) === status) x.status = x.sicher; throw e; }
    finally { if (unterwegs.get(b.id) === status) unterwegs.delete(b.id); }
  }));
  const weg = liste.filter((_, i) => erg[i].status === "rejected"), grund = erg.find(r => r.reason)?.reason;
  zeigeStand();
  if (weg.length) { meldung(`Nicht gespeichert: ${weg.map(b => b.name).join(", ")}. ${grund.code ? grund.message : "Lade die Seite neu."}`); if (!grund.code) console.error(grund); nurListen(); }
  else if (text) meldung(text);
  if (!unterwegs.size) { try { await laden(true); nurListen(); } catch { /* kommt beim nächsten Nachsehen */ } }
}
/* Neu zeichnen, aber niemandem das Formular unter den Fingern weg */
const nurListen = () => { if (["packen", "ausgabe"].includes(reiter)) zeichne(); };
addEventListener("beforeunload", e => { if (unterwegs.size) e.preventDefault(); });
const ladeZeilen = async () => { const h = jetztLokal().slice(0, 10), bis = ende(zeitraumWahl, h); zeilen = (await ruf("auswertung", { p_von: beginn(zeitraumWahl, h) })).filter(z => z.datum <= bis); };
async function aktion(knopf, f, text) {
  const ok = await mitKnopf(knopf, async () => { await f(); await laden(); });
  if (ok) {
    if (["wweg", "szu", "erl", "pweg"].some(k => k in knopf.dataset)) await klappeWeg(knopf.closest(".best, .pz"));   // die Zeile verschwindet aus dieser Liste
    zeichne(); if (text) meldung(text);
  }
  return ok;
}

/* ---------- Ansichten ---------- */
function bestellung(b, knoepfe) {
  return `<div class="best"><div><b>${esc(b.name)}</b> (${esc(b.klasse)}) <span class="st ${b.status}">${TEXT[b.status]}</span>
    ${b.entfaellt ? '<span class="st warn">Ausgabe fällt aus</span>' : ""}<br>${esc(artikel(b))}${b.geschenk ? `<div class="gesch">🎁 Geschenk, auf die Tüte schreiben: <b>Für ${esc(b.geschenk.fuer)}</b>${b.geschenk.nachricht ? ` „${esc(b.geschenk.nachricht)}“` : ""}</div>` : ""}</div><span class="sum">${eur(b.summe_cent)}</span><div class="akt">${knoepfe}</div></div>`;
}
/* Zum Packen: jeden Artikel einzeln abhaken, Tüten schon in ihre Artikel zerlegt */
function packen(b) {
  const l = zaehle([b], true), da = gehakt[b.id] ?? [], tueten = b.positionen.filter(p => p.inhalt).map(p => `${p.menge}× ${p.name}`), fertig = l.length > 1 && !ungehakt(b).length;
  return `<div class="best"><div><b>${esc(b.name)}</b> (${esc(b.klasse)}) ${b.entfaellt ? '<span class="st warn">Ausgabe fällt aus</span>' : ""}${tueten.length ? `<br><span class="klein-text">Enthält Snack-Tüte: ${esc(tueten.join(", "))}</span>` : ""}
    <div class="haken">${l.map(p => `<label><input type="checkbox" data-hak="${b.id}" value="${esc(p.name)}" ${da.includes(p.name) ? "checked" : ""}><span><b>${p.menge}×</b> ${esc(p.name)}</span></label>`).join("")}</div>
    ${b.geschenk ? `<div class="gesch">🎁 Geschenk, auf die Tüte schreiben: <b>Für ${esc(b.geschenk.fuer)}</b>${b.geschenk.nachricht ? ` „${esc(b.geschenk.nachricht)}“` : ""}</div>` : ""}</div>
    <div class="akt">${st(b, "gepackt", "Gepackt", fertig || l.length < 2 ? "" : "ghost")}</div></div>`;
}
const st = (b, s, text, art = "ghost") => `<button class="btn klein ${art}" data-st="${s}" data-id="${b.id}">${text}</button>`;

const ANSICHT = {
  packen() {
    const jetzt = jetztLokal(), neu = best.filter(b => b.status === "neu");
    const termine = gruppiere(neu, b => b.schluss);
    const verpasst = best.filter(b => OFFEN.includes(b.status) && b.datum < jetzt.slice(0, 10));
    return (neu.length ? '<p class="klein-text einl kein-druck">Pack jede Bestellung in eine eigene Tüte, hak jeden Artikel ab, schreib Name und Klasse drauf und tippe dann auf „Gepackt“.</p>' : "") + (verpasst.length ? `<div class="hinweis">${verpasst.length === 1 ? "Eine Bestellung wurde" : `${verpasst.length} Bestellungen wurden`} nicht abgeholt. Trag das unter „Ausgabe“ ein.</div>` : "") +
      (Object.keys(termine).sort().map(t => {
        const l = termine[t], faellig = t <= jetzt;
        return `<div class="card"><h2>Packen: ${esc(zeitpunkt(t))}</h2>
          <p class="klein-text" style="margin-bottom:12px">${l.length} ${l.length === 1 ? "Bestellung" : "Bestellungen"}. ${faellig ? "Bestellschluss ist vorbei, die Liste ist vollständig." : "Bis dahin können noch Bestellungen dazukommen."}</p>
          <ul class="liste">${zaehle(l, true).map(p => `<li><span>${esc(p.name)}</span><b>${p.menge}×</b></li>`).join("")}</ul></div>` +
          Object.entries(gruppiere(l, schluessel)).map(([k, x]) => `<div class="card pause"><div class="ph2"><span>${esc(titel(k))}</span></div>${x.map(packen).join("")}</div>`).join("");
      }).join("") || `<div class="card"><h2>Nichts zu packen</h2><p class="klein-text">Neue Bestellungen erscheinen hier automatisch.${start.fenster.schluss ? ` Nächster Packtermin: ${esc(zeitpunkt(start.fenster.schluss))}.` : ""}</p></div>`) +
      `<button class="btn ghost kein-druck" id="drucken">Packliste drucken</button>`;
  },
  ausgabe() {
    if (pause) return pause.beendet ? abrechnung() : laufend();
    const g = gruppiere(best, schluessel), heute = jetztLokal().slice(0, 10);
    const offen = Object.keys(g).filter(k => g[k].some(b => OFFEN.includes(b.status))).sort();
    const fertig = Object.keys(g).filter(k => !offen.includes(k)).sort().reverse();
    const box = (k, zu) => `<div class="card pause"><div class="ph2"><span>${esc(titel(k))}</span><span class="akt"><button class="btn klein" data-ab="${k}">${zu ? "Abrechnung ansehen" : k.split("|")[0] > heute ? "Ansehen" : "Ausgabe starten"}</button></span></div>
      ${zu ? "" : g[k].map(b => bestellung(b, (b.status === "neu" ? st(b, "gepackt", "Gepackt", "") : b.status === "gepackt" ? st(b, "neu", "Doch nicht gepackt") : "") + (OFFEN.includes(b.status) ? `<button class="btn klein ghost" data-storno="${b.id}">Stornieren</button>` : ""))).join("")}</div>`;
    return `<p class="klein-text einl">Zur Pause öffnet sich hier von selbst, was gerade abgeholt wird. Hak jede Abholung ab. Am Ende siehst du, was du in SumUp eintragen musst.</p>` +
      (offen.map(k => box(k)).join("") || `<div class="card"><h2>Keine offenen Bestellungen</h2><p class="klein-text">Sobald etwas bestellt ist, steht es hier nach Pausen sortiert.</p></div>`) +
      (fertig.length ? `<h2 style="font-size:1.1rem;color:var(--navy)">Erledigt</h2>${fertig.map(k => box(k, true)).join("")}` : "") +
      (nichtDa.length ? `<div class="card" style="margin-top:20px"><h2>Nicht abgeholt</h2><p class="klein-text" style="margin-bottom:12px">Ab ${CONFIG.SPERRE.ab} nicht abgeholten Bestellungen in ${CONFIG.SPERRE.zeitraum} Tagen ist der Name ${CONFIG.SPERRE.tage} Tage gesperrt. Namen werden nicht geprüft: Frag nach, bevor du jemandem etwas vorwirfst.</p>
        ${nichtDa.map((p, i) => `<div class="best"><div><b>${esc(p.name)}</b> (${esc(p.klasse)}) ${p.bis ? `<span class="st warn">Gesperrt bis ${datumKurz(p.bis)}</span>` : ""}<br>${p.anzahl}× nicht abgeholt</div><div class="akt"><button class="btn klein ghost" data-erl="${i}">${p.bis ? "Sperre aufheben" : "Entschuldigt"}</button></div></div>`).join("")}</div>` : "");
  },
  sortiment() {
    const einzeln = start.produkte.filter(p => !p.inhalt), tueten = start.produkte.filter(p => p.inhalt), aktionen = einzeln.filter(p => p.aktion), t = start.tipp, tp = t && start.produkte.find(p => p.id === t.produkt);
    const pruefen = einzeln.filter(p => !p.angaben || p.angaben.quelle).length;
    const preis = p => `${p.cent < p.normal ? `<s>${eur(p.normal)}</s> ` : ""}<b>${eur(p.cent)}</b>`;
    const kn = (was, id, text, art = "ghost") => `<button class="btn klein ${art}" data-${was}="${esc(id)}">${text}</button>`;
    const zeile = (p, info, knoepfe) => `<div class="pz ${da(p) ? "" : "aus"}" data-name="${esc(p.name.toLowerCase())}">${p.bild ? `<img src="${esc(klein(p.bild))}" alt="" loading="lazy">` : `<span class="ph klein">${p.inhalt ? "🛍️" : "🍬"}</span>`}
        <div><b>${esc(p.name)}</b><br><span class="klein-text">${info}</span></div><div class="akt">${knoepfe}</div></div>`;
    /* Schalter: an = im Shop bestellbar. Eine Tüte ist auch dann aus, wenn ein Artikel darin fehlt. */
    const an = p => p.inhalt ? p.verfuegbar : da(p);
    const schalter = p => `<label class="vorrat"><input type="checkbox" role="switch" data-verf="${esc(p.id)}" aria-label="${esc(p.name)} vorrätig" ${an(p) ? "checked" : ""}><span>${an(p) ? "Vorrätig" : "Ausverkauft"}</span></label>`;
    const kopfzeile = (titel, id, text) => `<div class="kz"><h2>${titel}</h2><button class="btn klein" id="${id}">${text}</button></div>`;
    const fehlt = p => p.verfuegbar && !da(p) ? `<br><span class="st warn">Nicht bestellbar: ${esc(p.teile.filter(x => !da(x)).map(x => x.name).join(", "))} ausverkauft</span>` : "";
    const TEILE = {
      artikel: () => `<p class="klein-text einl">Tippe auf „Bearbeiten“, um Name, Preis, Foto, Aktion oder Allergene zu ändern. Ist etwas leer, schalte es mit dem Schalter aus. Alles gilt sofort im Shop.</p>
        <div class="card">${kopfzeile("Alle Artikel", "p-auf", "+ Neuer Artikel")}<input id="suche" type="search" placeholder="Artikel suchen" aria-label="Artikel suchen" value="${esc(gesucht)}">
        <div id="alle">${einzeln.map(p => zeile(p, `${preis(p)} · ${esc(p.kategorie)}${p.aktion ? ' <span class="st">Aktion</span>' : ""}${p.ab > jetztLokal().slice(0, 10) ? ` <span class="st">Ab ${datumKurz(p.ab)}</span>` : ""}${p.angaben ? "" : ' <span class="st warn">Allergene fehlen</span>'}`, schalter(p) + kn("bearb", p.id, "Bearbeiten"))).join("")}</div></div>
        ${pruefen ? `<p class="klein-text">Bei ${pruefen} von ${einzeln.length} Artikeln hat noch niemand die Allergene mit der Packung verglichen. Das geht unter „Bearbeiten“.</p>` : ""}`,
      tueten: () => `<p class="klein-text einl">Eine Snack-Tüte besteht aus mehreren Artikeln zum festen Preis. Wie viel man spart, rechnet der Shop selbst aus.</p>
        <div class="card">${kopfzeile("Snack-Tüten", "u-auf", "+ Neue Tüte")}
        ${tueten.map(p => zeile(p, `${preis(p)}<br>${p.teile.map(x => esc(x.name)).join(" + ")}${fehlt(p)}`, schalter(p) + kn("bearb", p.id, "Bearbeiten"))).join("") || '<p class="klein-text">Noch keine Tüten.</p>'}</div>`,
      aktionen: () => `<p class="klein-text einl">Beides steht im Shop weit oben. Der Snack der Woche endet von selbst, eine Aktion beendet ihr hier.</p>
        <div class="card">${kopfzeile("Snack der Woche", "t-auf", t ? "Ändern" : "Auswählen")}
        ${tp ? zeile(tp, `${preis(tp)} · bis ${datumVoll(t.bis)}${t.text ? `<br>${esc(t.text)}` : ""}`, '<button class="btn klein ghost" id="t-weg">Beenden</button>') : '<p class="klein-text">Gerade ist keiner ausgewählt.</p>'}</div>
        <div class="card">${kopfzeile("Aktionen", "a-auf", "+ Aktion starten")}
        ${aktionen.map(p => zeile(p, preis(p), kn("aktion", p.id, "Preis ändern") + kn("aktionweg", p.id, "Beenden"))).join("") || '<p class="klein-text">Gerade läuft keine Aktion.</p>'}</div>`,
      verlauf: () => `<p class="klein-text einl">Hier steht 90 Tage lang, wer welchen Artikel geändert hat. Bestand und „ausverkauft“ sind nicht dabei.</p>
        <div class="card"><h2>Änderungen</h2>${verlauf.map(v => `<div class="best"><div><b>${esc(v.name)}</b><br>${aenderung(v)}<br><span class="klein-text">${esc(v.wer)}, ${esc(zeitpunkt(v.wann))}</span></div>${v.art === "neu" ? "" : `<button class="btn klein ghost" data-zurueck="${v.id}">Rückgängig</button>`}</div>`).join("") || '<p class="klein-text">Noch nichts geändert.</p>'}</div>`,
    };
    return `<div class="chips" role="group" aria-label="Was möchtest du bearbeiten?">${[["artikel", "Alle Artikel"], ["tueten", "Snack-Tüten"], ["aktionen", "Aktionen"], ["verlauf", "Verlauf"]].map(([k, x]) => `<button class="chip" data-teil="${k}" aria-pressed="${k === teil}">${x}</button>`).join("")}</div>${TEILE[teil]()}`;
  },
  bestand() {
    const l = start.produkte.filter(p => !p.inhalt);
    return `<div class="card"><h2>Bestand</h2><p class="klein-text" style="margin-bottom:14px">Trag ein, wie viel im Regal liegt, wann immer du Zeit hast. Bei 0 steht der Artikel im Shop als ausverkauft. Die Zahl ändert sich nur, wenn ihr sie hier ändert. Leer heißt: keine Angabe.</p>
      <form id="f-bestand" novalidate>${l.map(p => `<div class="pz">${p.bild ? `<img src="${esc(klein(p.bild))}" alt="" loading="lazy">` : '<span class="ph klein">🍬</span>'}<div><label for="b-${esc(p.id)}" style="margin:0;font-size:.92rem">${esc(p.name)}</label>
        ${frei(p) === 0 ? '<span class="st warn">Leer</span>' : frei(p) <= CONFIG.KNAPP_AB ? '<span class="st warn">Knapp</span>' : ""}</div>
        <input class="zahl" id="b-${esc(p.id)}" data-best="${esc(p.id)}" type="number" inputmode="numeric" min="0" max="9999" step="1" value="${p.bestand ?? ""}"></div>`).join("")}
      <div class="sticky"><button class="btn voll">Bestand speichern</button></div><p class="fehler" id="e-bestand" role="alert"></p></form></div>`;
  },
  wuensche() {
    const neu = wuensche.filter(w => !w.frei), offen = wuensche.filter(w => w.frei);
    return `<div class="card"><h2>Neue Vorschläge</h2><p class="klein-text" style="margin-bottom:14px">Erst nach dem Freigeben sehen alle den Vorschlag und können abstimmen. Den Text kannst du vorher ändern.</p>
        ${neu.map(w => `<form class="zeile" data-wf="${w.id}" novalidate><input maxlength="60" value="${esc(w.text)}" aria-label="Vorschlag"><button class="btn klein">Freigeben</button><button type="button" class="btn klein ghost" data-wweg="${w.id}">Löschen</button></form>`).join("") || '<p class="klein-text">Gerade nichts Neues.</p>'}</div>
      <div class="card"><h2>Abstimmung</h2>${offen.map(w => `<div class="best"><div><b>${esc(w.text)}</b><br>${w.stimmen} ${w.stimmen === 1 ? "Stimme" : "Stimmen"}</div><button class="link" data-wweg="${w.id}">Entfernen</button></div>`).join("") || '<p class="klein-text">Noch keine freigegebenen Vorschläge.</p>'}
        <form class="zeile" data-wf="" style="margin-top:16px" novalidate><input maxlength="60" placeholder="Selbst etwas zur Wahl stellen" aria-label="Eigener Vorschlag"><button class="btn klein">Hinzufügen</button></form></div>`;
  },
  auswertung() {
    const heute = jetztLokal().slice(0, 10), z = beispiel ? beispielZeilen(beginn(zeitraumWahl, heute), ende(zeitraumWahl, heute)) : zeilen ?? [];
    return `<div class="chips kein-druck" role="group" aria-label="Zeitraum">${ZEITRAEUME.map(([k, t]) => `<button class="chip" data-zr="${k}" aria-pressed="${k === zeitraumWahl}">${t}</button>`).join("")}</div>
      ${!z.length && !beispiel ? `<div class="hinweis">In diesem Zeitraum wurde noch nichts abgeholt. <button class="link" id="a-bsp">Mit Beispieldaten ansehen</button></div>` : ""}
      ${auswertungHtml(z, zeitraumWahl, heute, beispiel)}
      <div class="hinweis kein-druck"><b>Einmal im Monat sichern:</b> Bestellungen werden nach 60 Tagen gelöscht. Wählt Anfang des Monats „Letzter Monat“, ladet die Datei herunter und legt sie bei euch ab. Namen stehen nicht darin.</div>
      <div class="akt kein-druck"><button class="btn" id="drucken">Drucken oder als PDF sichern</button>${beispiel ? "" : '<button class="btn ghost" id="a-csv">Als CSV für Excel laden</button>'}</div>`;
  },
  kalender() {
    const eigen = start.schliessungen.filter(s => s.art === "eigen"), fest = ohneDoppelte(start.schliessungen).filter(s => s.art !== "eigen");
    const zeile = s => `<div class="best"><div><b>${esc(s.name)}</b><br>${zeitraum(s)}${s.pausen ? `, nur ${s.pausen.join(". und ")}. Pause` : ""}</div>${admin && s.art === "eigen" ? `<button class="link" data-szu="${s.id}">Entfernen</button>` : ""}</div>`;
    const knapp = plusTage(jetztLokal().slice(0, 10), 180) > KALENDER_BIS;
    const offen = best.filter(b => OFFEN.includes(b.status)).length;
    const schliessen = start.pause ? "" : `<div class="card"><h2>Shop pausieren</h2><p class="klein-text" style="margin-bottom:14px">Zum Beispiel wenn ihr krank seid oder auf Klassenfahrt. Alle sehen dann, dass die eSG geschlossen hat, und können nichts bestellen.${offen ? ` ${offen === 1 ? "Eine Bestellung ist" : `${offen} Bestellungen sind`} noch offen und ${offen === 1 ? "bleibt" : "bleiben"} bestehen.` : ""}</p>
      <form id="f-pause" novalidate><div class="felder"><div><label for="z-t">Hinweis (optional)</label><input id="z-t" maxlength="200" placeholder="z. B. Wir sind auf Klassenfahrt."></div>
        <div><label for="z-b">Geschlossen bis einschließlich (optional)</label><input type="date" id="z-b" min="${jetztLokal().slice(0, 10)}"></div></div>
        <button class="btn">Shop schließen</button><p class="fehler" id="e-pause" role="alert"></p></form></div>`;
    const plaetze = `<div class="card"><h2>Bestellungen pro Pause</h2><p class="klein-text" style="margin-bottom:14px">So viele Bestellungen können in einer Pause abgeholt werden. Ist eine Pause voll, kann man sie im Shop nicht mehr wählen. Leer lassen heißt: keine Grenze.</p>
      <form id="f-grenze" novalidate><div class="zeile"><input class="zahl" id="gr" aria-label="Höchstens so viele Bestellungen pro Pause" type="number" inputmode="numeric" min="1" max="999" step="1" value="${start.max_pause ?? ""}"><button class="btn">Speichern</button></div><p class="fehler" id="e-grenze" role="alert"></p></form></div>`;
    if (!alles) return plaetze + schliessen;
    return `${plaetze}${schliessen}${knapp ? `<div class="hinweis">Der Ferienkalender reicht nur bis ${datumVoll(KALENDER_BIS)}. Danach sind keine Bestellungen möglich, bis neue Ferientermine eingetragen sind (siehe README).</div>` : ""}
      ${admin ? `<div class="card"><h2>Freien Tag eintragen</h2><p class="klein-text" style="margin-bottom:14px">Für bewegliche Ferientage, Studientage, Ausflüge oder wenn das Bistro zu hat. An diesen Terminen kann niemand etwas abholen. Entfällt die Pause, in der ihr sonst packt, verschiebt sich auch der Bestellschluss.</p>
      <form id="f-frei" novalidate><div class="felder"><div><label for="s-n">Bezeichnung</label><input id="s-n" maxlength="60" placeholder="z. B. Studientag"></div>
        <div><label for="s-v">Von</label><input type="date" id="s-v" min="${jetztLokal().slice(0, 10)}"></div><div><label for="s-b">Bis (optional)</label><input type="date" id="s-b"></div></div>
        <div class="wahl" role="group" aria-label="Welche Pausen fallen aus?"><span>Fällt aus:</span>${Object.keys(PAUSEN).map(p => `<label><input type="checkbox" name="s-p" value="${p}" checked> ${p}. Pause</label>`).join("")}</div>
        <button class="btn">Eintragen</button><p class="fehler" id="e-frei" role="alert"></p></form></div>` : ""}
      <div class="card"><h2>Eigene freie Tage</h2>${eigen.map(zeile).join("") || `<p class="klein-text">Noch keine eingetragen.${admin ? " Trag am besten gleich die beweglichen Ferientage der Schule ein." : ""}</p>`}</div>
      <div class="card"><h2>Ferien und Feiertage in Rheinland-Pfalz</h2><p class="klein-text" style="margin-bottom:12px">Automatisch berücksichtigt, die nächsten 12 Monate.</p>${fest.map(zeile).join("")}</div>`;
  },
  personen() {
    if (!admin) return `<div class="card"><h2>Team</h2><p class="klein-text" style="margin-bottom:14px">Zugänge und Codes ändert ein Admin.</p>${personen.map(p => `<div class="best"><div><b>${esc(p.name)}</b>${p.ich ? ' <span class="st">Du</span>' : ""}</div><span>${ROLLEN.find(([r]) => r === p.rolle)[1]}</span></div>`).join("")}</div>`;
    return (neueCodes.length ? `<div class="hinweis"><b>Neue Codes. Sie sind nur jetzt sichtbar.</b> Kopiere sie und gib sie weiter.
        ${neueCodes.map(c => `<div class="row" style="margin:6px 0 0"><span>${esc(c.name)}</span><b style="letter-spacing:.1em">${esc(c.code)}</b></div>`).join("")}
        <div class="akt" style="margin-top:12px"><button class="btn klein" id="c-kop">Liste kopieren</button><button class="btn klein ghost" id="c-weg">Erledigt, ausblenden</button></div></div>` : "") +
      `<div class="card"><h2>Teammitglied hinzufügen</h2><p class="klein-text" style="margin-bottom:14px">Nur wer hier steht, kommt mit Name und Code in den Teambereich. Schüler brauchen kein Konto.</p>
        <form id="f-pers" novalidate><label for="pn">Name</label><input id="pn" maxlength="60" autocomplete="off"><button class="btn">Hinzufügen und Code erzeugen</button><p class="fehler" id="e-pers" role="alert"></p></form></div>
      <div class="card"><h2>Team</h2>${personen.map(p => `<div class="pz" style="grid-template-columns:minmax(0,1fr) auto"><div><b>${esc(p.name)}</b>${p.ich ? ' <span class="st">Du</span>' : ""}</div>
        ${p.ich ? "<span>Admin</span>" : `<div class="akt"><select data-rolle="${p.id}" aria-label="Rolle von ${esc(p.name)}">${ROLLEN.map(([r, t]) => `<option value="${r}" ${r === p.rolle ? "selected" : ""}>${t}</option>`).join("")}</select>
          <button class="btn klein ghost" data-neu="${p.id}">Neuer Code</button><button class="btn klein ghost" data-pweg="${p.id}">Entfernen</button></div>`}</div>`).join("")}</div>
      <div class="card"><h2>Sicherung</h2><p class="klein-text" style="margin-bottom:14px">Falls die Datenbank einmal kaputtgeht: Artikel, Preise, freie Tage und Verkäufe als Datei. Ohne Namen und Klassen, offene Bestellungen sind nicht dabei. Am besten einmal im Monat herunterladen und schulintern ablegen.</p>
        <p style="margin-bottom:14px">Zuletzt gesichert: <b>${start.gesichert_am ? datumVoll(start.gesichert_am) : "noch nie"}</b></p>
        <button class="btn" id="si-lad">Sicherung herunterladen</button></div>`;
  },
};
const alsDatei = (inhalt, type, name) => {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([inhalt], { type })); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
/* Eine Änderung in Worten */
function aenderung(v) {
  if (v.art !== "geaendert") return v.art === "neu" ? "Neu angelegt" : "Gelöscht";
  const { vorher: a, nachher: n } = v, name = id => start.produkte.find(p => p.id === id)?.name ?? id, geld = c => c ? eur(c) : "keiner";
  const auf = (was, x, y) => `${was}: ${esc(x)} → <b>${esc(y)}</b>`;
  return [
    "cent" in n && auf("Preis", eur(a.cent), eur(n.cent)), "name" in n && auf("Name", a.name, n.name), "kategorie" in n && auf("Kategorie", a.kategorie, n.kategorie),
    "aktion" in n && (n.aktion ? "Aktion gestartet" : "Aktion beendet"), "aktion_cent" in n && auf("Aktionspreis", geld(a.aktion_cent), geld(n.aktion_cent)),
    "ab" in n && auf("Erhältlich ab", a.ab ? datumVoll(a.ab) : "sofort", n.ab ? datumVoll(n.ab) : "sofort"), "bild" in a && "Foto geändert", "inhalt" in n && auf("Inhalt", (a.inhalt ?? []).map(name).join(", "), (n.inhalt ?? []).map(name).join(", ")), "angaben" in n && "Allergene geändert",
  ].filter(Boolean).join("<br>");
}
function laufend() {
  const l = best.filter(b => schluessel(b) === pause.k), weg = l.filter(b => b.status === "abgeholt").length;
  return `<div class="card pause"><div class="ph2"><span>${esc(titel(pause.k))}</span><span>${weg} von ${l.length} abgeholt</span></div>
    ${[...l].sort((a, b) => (a.status === "abgeholt") - (b.status === "abgeholt") || a.name.localeCompare(b.name, "de")).map(b => bestellung(b, b.status === "abgeholt" ? st(b, "gepackt", "Zurücknehmen") : st(b, "abgeholt", "Abgeholt und bezahlt", ""))).join("")}</div>
    <div class="akt"><button class="btn" id="ende">Ausgabe beenden</button><button class="btn ghost" id="zu">Zurück zur Übersicht</button></div>`;
}
function abrechnung() {
  const l = best.filter(b => schluessel(b) === pause.k), da = l.filter(b => b.status === "abgeholt"), offen = l.filter(b => OFFEN.includes(b.status));
  return `<div class="card"><h2>In SumUp eintragen</h2><p class="klein-text" style="margin-bottom:12px">${esc(titel(pause.k))}, ${da.length} ${da.length === 1 ? "Bestellung" : "Bestellungen"} abgeholt</p>
    ${zaehle(da).map(p => `<div class="row"><span><b>${p.menge}×</b> ${esc(p.name)}</span><span>${eur(p.cent)}</span></div>`).join("") || '<p class="klein-text">In dieser Pause wurde nichts abgeholt.</p>'}
    <div class="row" style="border-top:1px dashed var(--bd);padding-top:12px;font-weight:800;color:var(--navy)"><span>Summe</span><span style="color:var(--or)">${eur(da.reduce((s, b) => s + b.summe_cent, 0))}</span></div>
    <div class="akt" style="margin-top:14px"><button class="btn" id="zu">Eingetragen, fertig</button><button class="btn ghost" id="kopieren">Liste kopieren</button><button class="btn ghost" id="weiter">Zurück zur Ausgabe</button></div></div>
    ${offen.length ? `<div class="card pause"><div class="ph2"><span>Noch nicht abgeholt</span></div>${offen.map(b => bestellung(b, st(b, "nicht_abgeholt", "Als nicht abgeholt eintragen"))).join("")}</div>${offen.length > 1 ? '<button class="btn ghost" id="alle-weg">Alle als nicht abgeholt eintragen</button>' : ""}` : ""}`;
}

function zeichne() {
  const vorher = scrollY;
  const leiste = tropfen($("reiter"));
  const kacheln = () => [...document.querySelectorAll(".kachel b")], alt = kacheln().map(b => b.textContent);
  $("reiter").innerHTML = REITER.map(([k, t]) => { const n = k === "packen" ? best.filter(b => b.status === "neu").length : k === "wuensche" ? wuensche.filter(w => !w.frei).length : 0; return `<button class="chip" data-r="${k}" aria-pressed="${k === reiter}">${t}${n ? ` (${n})` : ""}</button>`; }).join("");
  leiste.nach();
  const p = start.pause;
  $("reiter").querySelector("[aria-pressed=true]")?.scrollIntoView({ block: "nearest", inline: "center" });
  $("main").innerHTML = (p ? `<div class="hinweis kz"><span><b>Der Shop ist geschlossen${p.bis ? ` bis ${datumVoll(p.bis)}` : ""}.</b> Niemand kann bestellen.</span><button class="btn klein" data-oeffnen>Wieder öffnen</button></div>` : "") + ANSICHT[reiter]();
  if ($("suche")) suche();
  kacheln().forEach((b, i) => rolle(b, b.textContent, alt[i] ?? b.textContent.replace(/\d/g, "0")));   // Auswertung: die Zahlen rollen auf den neuen Stand
  const c = $("main").querySelector(".chips"); if (c) tropfen(c).nach();   // ohne ihn stünde der gewählte Knopf weiß auf weiß
  scrollTo(0, vorher);   // nach dem Speichern an derselben Stelle weitermachen
}
function suche() {
  gesucht = $("suche").value;
  const s = gesucht.trim().toLowerCase();
  for (const z of $("alle").children) z.classList.toggle("hidden", !z.dataset.name.includes(s));
}

const cent = text => { const e = text.trim().replace(",", "."); return /^\d{1,2}(\.\d{1,2})?$/.test(e) ? Math.round(e * 100) : 0; };
const kennung = name => `${name.toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "artikel"}-${Date.now().toString(36)}`;

/* ---------- Dialoge zum Bearbeiten ---------- */
const euro = c => c ? (c / 100).toFixed(2).replace(".", ",") : "";
const auswahl = (l, id) => `<option value="">Bitte wählen …</option>${l.map(p => `<option value="${esc(p.id)}" ${p.id === id ? "selected" : ""}>${esc(p.name)} (${eur(p.basis)})</option>`).join("")}`;
const speichere = (p, neu) => ruf("produkt_speichern", { p_produkt: { id: p.id, name: p.name, cent: p.basis, kategorie: p.kategorie, bild: p.bild, aktion: p.aktion, aktion_cent: p.aktion_cent, ab: p.ab ?? null, inhalt: p.inhalt, ...neu } });
/* pruefe(d) gibt einen Fehlertext zurück oder die Funktion, die speichert */
function dialog(titel, felder, pruefe, text, mehr = "", danach) {
  const d = document.createElement("dialog");
  d.innerHTML = `<h2>${esc(titel)}</h2><form novalidate style="margin-top:14px">${felder}<p class="fehler" role="alert"></p>
    <div class="akt"><button class="btn">Speichern</button><button type="button" class="btn ghost" data-zu>Abbrechen</button>${mehr}</div></form>`;
  d.addEventListener("click", e => { if (e.target.dataset.zu !== undefined) d.close(); });
  d.addEventListener("submit", async e => {
    e.preventDefault();
    const f = pruefe(d);
    d.querySelector(".fehler").textContent = typeof f === "string" ? f : "";
    if (typeof f !== "string" && await aktion(e.submitter, f, text)) { d.close(); danach?.(); }
  });
  d.addEventListener("close", () => d.remove());
  document.body.append(d); d.showModal();
  return d;
}
const weg = p => p ? `<button type="button" class="link" data-weg="${esc(p.id)}">Löschen</button>` : "";

const allergenText = ({ angaben: a }) => !a ? "Noch nicht geprüft" : `${esc(a.allergene.join(", ")) || "Keine"}${a.spuren.length ? `. Spuren: ${esc(a.spuren.join(", "))}` : ""}<br>${a.quelle ? "Online nachgeschlagen, noch nicht mit der Packung verglichen" : `Mit der Packung verglichen am ${datumVoll(a.am)}`}`;

function artikelDialog(p) {
  const kats = [...new Set([...KATEGORIEN, ...start.produkte.map(x => x.kategorie)])].filter(k => k !== "Snack-Tüten");
  let bild = p?.bild ?? "";
  let neueId = null;   // bleibt gleich, falls das Speichern beim ersten Mal nicht ganz klappt
  const aktuell = () => start.produkte.find(x => x.id === p.id) ?? p;
  const d = dialog(p ? p.name : "Neuer Artikel", `
    <label for="p-n">Name</label><input id="p-n" maxlength="60" value="${esc(p?.name)}">
    <div class="felder"><div><label for="p-c">Preis in Euro</label><input id="p-c" inputmode="decimal" placeholder="1,50" value="${euro(p?.basis)}"></div>
    <div><label for="p-k">Kategorie</label><select id="p-k">${kats.map(k => `<option ${k === p?.kategorie ? "selected" : ""}>${esc(k)}</option>`).join("")}</select></div></div>
    <label for="p-b">Foto (optional)</label><div class="foto"><span id="p-v">${bild ? `<img src="${esc(bild)}" alt="">` : "🍬"}</span><input id="p-b" type="file" accept="image/*"></div>
    <div class="felder"><div><label for="p-s">Stück im Regal (optional)</label><input id="p-s" type="number" inputmode="numeric" min="0" max="9999" step="1" placeholder="keine Angabe" value="${p?.bestand ?? ""}"></div>
    <div><label for="p-ab">Erhältlich ab (optional)</label><input id="p-ab" type="date" value="${p?.ab ?? ""}"></div></div>
    <div class="wahl" style="margin-bottom:8px"><label><input type="checkbox" role="switch" id="p-a" ${p?.aktion ? "checked" : ""}> Aktion: oben im Shop zeigen</label></div>
    <div id="p-af" class="${p?.aktion ? "" : "hidden"}"><label for="p-ac">Aktionspreis in Euro (optional)</label><input id="p-ac" inputmode="decimal" placeholder="leer = normaler Preis" value="${euro(p?.aktion_cent)}"></div>
    ${p ? `<div class="kz algz"><div><b>Allergene</b><br><span class="klein-text" id="p-al">${allergenText(p)}</span></div><button type="button" class="btn klein ghost" id="p-alb">Allergene bearbeiten</button></div>` : '<p class="klein-text" style="margin:8px 0">Die Allergene trägst du direkt nach dem Speichern ein.</p>'}`,
  d => {
    const name = $("p-n").value.trim(), preis = cent($("p-c").value);
    if (!name || !preis) return "Bitte Name und Preis eintragen, zum Beispiel 1,50.";
    const aktion = $("p-a").checked, at = aktion ? $("p-ac").value.trim() : "", ac = cent(at);
    if (at && !(ac && ac < preis)) return `Der Aktionspreis muss unter dem normalen Preis (${eur(preis)}) liegen.`;
    if (!$("p-s").checkValidity()) return "Bei „Stück im Regal“ bitte eine ganze Zahl von 0 bis 9999 eintragen oder leer lassen.";
    const bestand = $("p-s").value === "" ? null : +$("p-s").value;
    neueId ??= p?.id ?? kennung(name);
    return async () => {
      await speichere(p ? aktuell() : { id: neueId, inhalt: null }, { name, cent: preis, kategorie: $("p-k").value, bild, aktion, aktion_cent: ac || null, ab: $("p-ab").value || null });
      if (bestand !== (p?.bestand ?? null)) await ruf("bestand", { p_werte: [{ id: neueId, bestand }] });
    };
  }, "Gespeichert.", weg(p), () => p || allergenDialog(start.produkte.find(x => x.id === neueId)));
  if (p) { const h = d.querySelector("h2"); h.tabIndex = -1; h.focus(); }   // sonst klappt am Handy sofort die Tastatur auf
  d.querySelector("#p-a").onchange = e => { d.querySelector("#p-af").classList.toggle("hidden", !e.target.checked); };
  if (p) d.querySelector("#p-alb").onclick = () => allergenDialog(aktuell(), () => { d.querySelector("#p-al").innerHTML = allergenText(aktuell()); });
  d.querySelector("#p-b").onchange = async e => {
    const datei = e.target.files[0]; if (!datei) return;
    try { bild = await verkleinere(datei); $("p-v").innerHTML = `<img src="${bild}" alt="">`; }
    catch { d.querySelector(".fehler").textContent = "Dieses Foto lässt sich nicht öffnen. Nimm ein JPG oder PNG."; }
  };
}
/* Foto auf höchstens 400 Pixel verkleinern, weißer Grund */
async function verkleinere(datei) {
  const i = await createImageBitmap(datei);   // braucht im Gegensatz zu einer blob-Adresse keine Ausnahme in der CSP
  const f = Math.min(1, 400 / Math.max(i.width, i.height)), c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(i.width * f)); c.height = Math.max(1, Math.round(i.height * f));
  const x = c.getContext("2d"); x.fillStyle = "#fff"; x.fillRect(0, 0, c.width, c.height); x.drawImage(i, 0, 0, c.width, c.height);
  const w = c.toDataURL("image/webp", .82);   // Safari kann das nicht und liefert PNG, dann eben JPG
  return w.startsWith("data:image/webp") ? w : c.toDataURL("image/jpeg", .8);
}

function tuetenDialog(p) {
  const einzeln = start.produkte.filter(x => !x.inhalt);
  const d = dialog(p ? p.name : "Neue Snack-Tüte", `<label for="u-n">Name</label><input id="u-n" maxlength="60" placeholder="z. B. Filmabend" value="${esc(p?.name)}">
    ${Array.from({ length: Math.max(4, p?.inhalt.length ?? 0) }, (_, i) => `<label for="u-${i}">Artikel ${i + 1}${i > 1 ? " (optional)" : ""}</label><select id="u-${i}" data-teil>${auswahl(einzeln, p?.inhalt[i])}</select>`).join("")}
    <label for="u-c">Preis der Tüte in Euro</label><input id="u-c" inputmode="decimal" placeholder="3,00" value="${euro(p?.basis)}"><p class="klein-text" id="u-s" role="status"></p>`,
  () => {
    const name = $("u-n").value.trim(), preis = cent($("u-c").value), inhalt = teile();
    if (!name || !preis) return "Bitte Name und Preis eintragen, zum Beispiel 3,00.";
    if (inhalt.length < 2) return "Eine Tüte braucht mindestens zwei verschiedene Artikel.";
    return () => speichere(p ?? { id: kennung(name), bild: "", aktion: false, aktion_cent: null }, { name, cent: preis, kategorie: "Snack-Tüten", inhalt });
  }, "Gespeichert.", weg(p));
  const teile = () => [...new Set([...d.querySelectorAll("[data-teil]")].map(x => x.value).filter(Boolean))];
  const rechne = () => {
    const l = teile(), s = l.reduce((x, id) => x + einzeln.find(p => p.id === id).cent, 0), c = cent($("u-c").value);
    $("u-s").textContent = !l.length ? "" : `Einzeln zusammen ${eur(s)}. ${!c ? "" : c < s ? `Ersparnis: ${eur(s - c)}. Das steht so auch im Shop.` : "Achtung: Die Tüte ist nicht günstiger."}`;
  };
  d.addEventListener("input", rechne); rechne();
}

function aktionDialog(p) {
  dialog(p ? `Aktion: ${p.name}` : "Aktion starten", `${p ? "" : `<label for="a-p">Artikel</label><select id="a-p">${auswahl(start.produkte.filter(x => !x.inhalt && !x.aktion))}</select>`}
    <label for="a-c">Aktionspreis in Euro (optional)</label><input id="a-c" inputmode="decimal" placeholder="leer = normaler Preis" value="${euro(p?.aktion_cent)}">
    <p class="klein-text">${p ? `Normaler Preis: ${eur(p.basis)}. ` : ""}Der alte Preis steht im Shop durchgestrichen daneben. Die Aktion läuft, bis ihr sie beendet.</p>`,
  () => {
    const q = p ?? start.produkte.find(x => x.id === $("a-p").value), text = $("a-c").value.trim(), c = cent(text);
    if (!q) return "Bitte wähl einen Artikel aus.";
    if (text && !(c && c < q.basis)) return `Der Aktionspreis muss unter dem normalen Preis (${eur(q.basis)}) liegen.`;
    return () => speichere(q, { aktion: true, aktion_cent: c || null });
  }, "Aktion läuft.");
}

function tippDialog() {
  const t = start.tipp, heute = jetztLokal().slice(0, 10);
  dialog("Snack der Woche", `<label for="t-p">Artikel oder Tüte</label><select id="t-p">${auswahl(start.produkte, t?.produkt)}</select>
    <label for="t-c">Angebotspreis in Euro (optional)</label><input id="t-c" inputmode="decimal" placeholder="leer = normaler Preis" value="${euro(t?.cent)}">
    <label for="t-b">Bis einschließlich</label><input type="date" id="t-b" min="${heute}" value="${t?.bis ?? plusTage(heute, 7)}">
    <label for="t-t">Kurzer Text (optional)</label><input id="t-t" maxlength="120" placeholder="z. B. Neu im Sortiment!" value="${esc(t?.text)}">`,
  () => {
    const p = start.produkte.find(x => x.id === $("t-p").value), text = $("t-c").value.trim(), c = cent(text), bis = $("t-b").value;
    if (!p) return "Bitte wähl einen Artikel aus.";
    if (text && !(c && c < p.basis)) return `Der Angebotspreis muss unter dem normalen Preis (${eur(p.basis)}) liegen.`;
    if (!(bis >= heute)) return "Bitte wähl ein Datum ab heute.";
    return () => ruf("tipp", { p_produkt: p.id, p_cent: c || null, p_text: $("t-t").value, p_bis: bis });
  }, "Steht jetzt auf der Startseite.");
}

/* Allergene von der Packung eintragen */
function allergenDialog(p, danach) {
  const d = document.createElement("dialog"), a = p.angaben;
  d.innerHTML = `<h2>${esc(p.name)}</h2><p>Übertrag, was auf der Packung steht. „Enthält“ ist in der Zutatenliste meist fett gedruckt, „Spuren“ steht darunter („Kann Spuren von … enthalten“).</p>
    <form novalidate><div class="allerg">${ALLERGENE.map((x, i) => `<label for="al-${i}">${x}</label><select id="al-${i}" data-al="${x}">${[["", "nein"], ["allergene", "enthält"], ["spuren", "Spuren"]].map(([k, t]) => `<option value="${k}" ${k && a?.[k].includes(x) ? "selected" : ""}>${t}</option>`).join("")}</select>`).join("")}</div>
    <div class="wahl"><label><input type="checkbox" id="al-v" ${a?.vegan ? "checked" : ""}> Vegan (steht auf der Packung)</label><label><input type="checkbox" id="al-h" ${a?.halal ? "checked" : ""}> Halal (steht auf der Packung)</label></div>
    <div class="wahl"><label><input type="checkbox" id="al-ok"> Ich habe alles mit der Packung verglichen.</label></div>${a ? '<button type="button" class="link" data-x="reset">Unsicher? Auf „nicht geprüft“ setzen</button>' : ""}<p class="fehler" role="alert"></p>
    <div class="akt"><button class="btn">Speichern</button><button type="button" class="btn ghost" data-x="zu">Abbrechen</button></div></form>`;
  const speichern = async (knopf, p_angaben) => { if (await aktion(knopf, () => ruf("angaben", { p_id: p.id, p_angaben }), "Gespeichert.")) { d.close(); danach?.(); } };
  d.addEventListener("click", e => { const x = e.target.dataset.x; if (x === "zu") d.close(); if (x === "reset") speichern(e.target, null); });
  d.addEventListener("submit", e => {
    e.preventDefault();
    const von = k => [...d.querySelectorAll("[data-al]")].filter(s => s.value === k).map(s => s.dataset.al);
    if (!d.querySelector("#al-ok").checked) return d.querySelector(".fehler").textContent = "Bitte vergleich alles mit der Packung und setz dann das Häkchen.";
    speichern(e.submitter, { allergene: von("allergene"), spuren: von("spuren"), vegan: d.querySelector("#al-v").checked, halal: d.querySelector("#al-h").checked });
  });
  d.addEventListener("close", () => d.remove());
  document.body.append(d); d.showModal();
}

/* ---------- Bedienung ---------- */
$("reiter").addEventListener("click", async e => {
  const r = e.target.closest("[data-r]")?.dataset.r; if (!r) return;
  reiter = r; teil = "artikel"; gesucht = ""; history.replaceState(null, "", `#${r}`); 
  if (r === "auswertung") {
    const leiste = $("reiter"), alt = leiste.querySelector(".tropfen");
    for (const b of leiste.querySelectorAll("[data-r]")) b.setAttribute("aria-pressed", b.dataset.r === r);
    const t = tropfen(leiste); alt?.remove(); t.nach();   // der Reiter wechselt sofort, auch wenn die Zahlen noch laden
    const halt = wennsDauert(() => { if (reiter === r) $("main").innerHTML = PLATZ.auswertung; });
    await mitKnopf(null, ladeZeilen); halt();
    if (reiter !== r) return;   // inzwischen woanders hingetippt
  }
  zeichne(); scrollTo(0, 0);
});
const kopiere = text => navigator.clipboard.writeText(text).then(() => meldung("Kopiert."), () => meldung("Kopieren geht hier nicht."));
$("main").addEventListener("click", async e => {
  const t = e.target.closest("button"); if (!t) return;
  const d = t.dataset, person = id => personen.find(p => p.id === id), produkt = id => start.produkte.find(p => p.id === id);
  if (d.st === "gepackt") {
    const b = best.find(x => x.id === d.id), fehlt = b.status === "neu" && reiter === "packen" ? ungehakt(b) : [];
    if (fehlt.length && !await frage(`Noch nicht abgehakt: ${fehlt.map(p => `${p.menge}× ${p.name}`).join(", ")}. Trotzdem als gepackt eintragen?`, "Ja, ist gepackt")) return;
  }
  if (d.st) {
    const b = best.find(x => x.id === d.id); if (b.status === d.st) return;
    setzeStatus([b], d.st); await klappeWeg(t.closest(".best")); nurListen();
  }
  else if (d.storno) { const b = best.find(x => x.id === d.storno); if (await frage(`Bestellung von ${b.name} (${b.klasse}) stornieren? Das geht nicht rückgängig. Der Platz in der Pause wird wieder frei.`, "Stornieren")) aktion(t, () => ruf("status", { p_id: b.id, p_status: "storniert" }), "Storniert."); }
  else if (d.ab) { merkePause({ k: d.ab, beendet: !best.some(b => schluessel(b) === d.ab && OFFEN.includes(b.status)) }); zeichne(); scrollTo(0, 0); }
  else if (t.id === "ende") { merkePause({ ...pause, beendet: true }); zeichne(); scrollTo(0, 0); }
  else if (t.id === "weiter") { merkePause({ ...pause, beendet: false }); zeichne(); }
  else if (t.id === "zu") { merkePause(null); uebersicht = true; zeichne(); scrollTo(0, 0); }
  else if (t.id === "kopieren") { const da = best.filter(b => schluessel(b) === pause.k && b.status === "abgeholt"); kopiere([titel(pause.k), ...zaehle(da).map(p => `${p.menge}× ${p.name}: ${eur(p.cent)}`), `Summe: ${eur(da.reduce((s, b) => s + b.summe_cent, 0))}`].join("\n")); }
  else if (t.id === "drucken") print();
  else if (d.teil) {
    if (d.teil === "verlauf" && !await mitKnopf(t, async () => { verlauf = await ruf("verlauf"); })) return;
    teil = d.teil; zeichne();
  }
  else if (d.zurueck) aktion(t, () => ruf("zurueck", { p_id: +d.zurueck }), "Rückgängig gemacht.");
  else if (d.bearb) { const p = produkt(d.bearb); p.inhalt ? tuetenDialog(p) : artikelDialog(p); }
  else if (t.id === "p-auf") artikelDialog();
  else if (t.id === "u-auf") tuetenDialog();
  else if (t.id === "a-auf") aktionDialog();
  else if (t.id === "t-auf") tippDialog();
  else if (d.aktion) aktionDialog(produkt(d.aktion));
  else if (d.aktionweg) aktion(t, () => speichere(produkt(d.aktionweg), { aktion: false, aktion_cent: null }), "Aktion beendet.");
  else if (d.oeffnen !== undefined) aktion(t, () => ruf("pause", { p_an: false, p_text: "", p_bis: null }), "Der Shop ist wieder offen.");
  else if (d.erl) { const p = nichtDa[d.erl]; aktion(t, () => ruf("erlassen", { p_name: p.name, p_klasse: p.klasse }), p.bis ? "Sperre aufgehoben." : "Zählt nicht mehr."); }
  else if (t.id === "alle-weg") { setzeStatus(best.filter(b => schluessel(b) === pause.k && OFFEN.includes(b.status)), "nicht_abgeholt", "Eingetragen."); zeichne(); }
  else if (t.id === "t-weg") aktion(t, () => ruf("tipp", { p_produkt: null, p_cent: null, p_text: "", p_bis: null }), "Beendet.");
  else if (d.wweg) { if (await frage(`„${wuensche.find(w => w.id === d.wweg).text}“ löschen?`, "Löschen")) aktion(t, () => ruf("wunsch_loeschen", { p_id: d.wweg }), "Gelöscht."); }
  else if (d.zr) { zeitraumWahl = d.zr; if (await mitKnopf(t, ladeZeilen)) zeichne(); }
  else if (t.id === "a-bsp") { beispiel = true; zeichne(); }
  else if (t.id === "a-echt") { beispiel = false; zeichne(); }
  else if (t.id === "a-csv") {
    alsDatei("\ufeff" + alsCsv(zeilen), "text/csv", `Auswertung-${zeitraumWahl === "monat" ? beginn("monat", jetztLokal().slice(0, 10)).slice(0, 7) : jetztLokal().slice(0, 10)}.csv`);
  }
  else if (t.id === "si-lad") aktion(t, async () => alsDatei(JSON.stringify(await ruf("sicherung")), "application/json", `Snackbar-Sicherung-${jetztLokal().slice(0, 10)}.json`), "Heruntergeladen.");
  else if (d.szu) aktion(t, () => ruf("schliessung_loeschen", { p_id: d.szu }), "Entfernt.");
  else if (d.neu) { const p = person(d.neu); if (await frage(`Neuen Code für ${p.name} erzeugen? Der alte gilt dann nicht mehr.`, "Neuen Code erzeugen")) aktion(t, async () => { neueCodes = [{ ...p, code: await ruf("code_neu", { p_id: p.id }) }, ...neueCodes]; }).then(() => scrollTo(0, 0)); }
  else if (d.pweg) { if (await frage(`${person(d.pweg).name} entfernen?`, "Entfernen")) aktion(t, () => ruf("person_loeschen", { p_id: d.pweg }), "Entfernt."); }
  else if (t.id === "c-weg") { neueCodes = []; zeichne(); }
  else if (t.id === "c-kop") kopiere(neueCodes.map(c => `${c.name}: ${c.code}`).join("\n"));
});
$("main").addEventListener("change", async e => {
  const hak = e.target.dataset.hak;
  if (hak) {
    const b = best.find(x => x.id === hak), l = new Set(gehakt[hak]);
    e.target.checked ? l.add(e.target.value) : l.delete(e.target.value);
    gehakt[hak] = [...l]; merkeHaken();
    const k = e.target.closest(".best").querySelector("[data-st]");
    if (zaehle([b], true).length > 1) { k.classList.toggle("ghost", ungehakt(b).length > 0); if (!ungehakt(b).length) bewege(k, [{ transform: "scale(.9)" }, { transform: "scale(1.06)", offset: .6 }, { transform: "none" }], 360); }
    return;
  }
  const v = e.target.dataset.verf;
  if (v) {
    const p = start.produkte.find(x => x.id === v), an = e.target.checked;
    const leer = an && p.bestand === 0;   // sonst bliebe er wegen 0 Stück ausverkauft
    p.sicher ??= { verfuegbar: p.verfuegbar, bestand: p.bestand };
    p.verfuegbar = an; if (leer) p.bestand = null;
    const neu = { verfuegbar: p.verfuegbar, bestand: p.bestand };
    zeichne();   // der Schalter gilt sofort, gespeichert wird dahinter
    nacheinander(v, () => Promise.all([ruf("verfuegbar", { p_id: v, p_verfuegbar: an }), leer && ruf("bestand", { p_werte: [{ id: v, bestand: null }] })]))
      .then(() => { p.sicher = neu; meldung(`${p.name}: ${an ? "wieder bestellbar" : "im Shop ausverkauft"}.`); },
        x => { Object.assign(p, p.sicher); if (reiter === "sortiment") zeichne(); meldung(`Nicht gespeichert: ${p.name}. ${x.code ? x.message : "Lade die Seite neu."}`); });
    $("main").querySelector(`[data-verf="${CSS.escape(v)}"]`)?.focus({ preventScroll: true });
    return;
  }
  const id = e.target.dataset.rolle; if (!id) return;
  const name = personen.find(p => p.id === id).name, rolle = e.target.value;
  if (rolle === "admin" && !await frage(`${name} zum Admin machen? Admins können alles ändern.`, "Zum Admin machen")) return zeichne();
  aktion(e.target, () => ruf("rolle", { p_id: id, p_rolle: rolle }), `Rolle von ${name} geändert.`).then(ok => ok || zeichne());
});
$("main").addEventListener("submit", e => {
  e.preventDefault();
  const v = id => $(id).value.trim(), fehler = (id, t) => { $(id).textContent = t; };
  if (e.target.id === "f-pause") {
    const bis = v("z-b") || null;
    if (bis && bis < jetztLokal().slice(0, 10)) return fehler("e-pause", "Das Datum liegt in der Vergangenheit.");
    aktion(e.submitter, () => ruf("pause", { p_an: true, p_text: v("z-t"), p_bis: bis }), "Der Shop ist jetzt geschlossen.");
  }
  if (e.target.id === "f-grenze") {
    if (!$("gr").checkValidity()) return fehler("e-grenze", "Bitte eine ganze Zahl von 1 bis 999 eintragen.");
    aktion(e.submitter, () => ruf("grenze", { p_max: v("gr") ? +v("gr") : null }), v("gr") ? `Gespeichert: höchstens ${+v("gr")} pro Pause.` : "Gespeichert: keine Grenze.");
  }
  if (e.target.id === "f-bestand") {
    const felder = [...e.target.querySelectorAll("[data-best]")];
    if (felder.some(f => !f.checkValidity())) return fehler("e-bestand", "Bitte nur ganze Zahlen von 0 bis 9999 eintragen.");
    // Nur Geändertes senden, sonst überschreibt man, was inzwischen gepackt wurde
    const p_werte = felder.filter(f => f.value !== f.defaultValue).map(f => ({ id: f.dataset.best, bestand: f.value === "" ? null : +f.value }));
    if (!p_werte.length) return meldung("Nichts geändert.");
    aktion(e.submitter, () => ruf("bestand", { p_werte }), "Bestand gespeichert.");
  }
  if (e.target.dataset.wf !== undefined) {
    const p_text = e.target.querySelector("input").value.trim();
    if (p_text.length < 2) return meldung("Bitte schreib etwas hinein.");
    aktion(e.submitter, () => ruf("wunsch_frei", { p_id: e.target.dataset.wf || null, p_text }), "Alle können jetzt abstimmen.");
  }
  if (e.target.id === "f-frei") {
    const von = v("s-v"), bis = v("s-b") || von, p = [...document.querySelectorAll("[name=s-p]:checked")].map(x => +x.value);
    if (!v("s-n") || !von) return fehler("e-frei", "Bitte Bezeichnung und Datum eintragen.");
    if (bis < von) return fehler("e-frei", "Das Ende liegt vor dem Anfang.");
    if (!p.length) return fehler("e-frei", "Bitte wähl mindestens eine Pause aus, die ausfällt.");
    let n = 0;
    aktion(e.submitter, async () => { n = await ruf("schliessung_anlegen", { p_von: von, p_bis: bis, p_name: v("s-n"), p_pausen: p.length === Object.keys(PAUSEN).length ? null : p }); })
      .then(ok => ok && meldung(n ? `Eingetragen. Achtung: ${n} offene Bestellung${n > 1 ? "en fallen" : " fällt"} auf diesen Termin.` : "Eingetragen."));
  }
  if (e.target.id === "f-pers") {
    const name = v("pn");
    if (!name) return fehler("e-pers", "Bitte einen Namen eintragen.");
    aktion(e.submitter, async () => { neueCodes = [{ name, code: await ruf("person_anlegen", { p_name: name }) }, ...neueCodes]; }, "Hinzugefügt.").then(ok => ok && scrollTo(0, 0));
  }
  if (e.target.id === "f-login") {
    if (!v("tn") || !v("tc")) return fehler("e-login", "Bitte gib Name und Code ein.");
    fehler("e-login", "");
    mitKnopf(e.submitter, async () => {
      const wer = v("tn").toLowerCase().replace(/\s+/g, " "), geraet = merk.lesen("geraet") ?? {};
      const { geraet: neu, ...r } = await ruf("team_anmelden", { p_name: v("tn"), p_code: v("tc"), p_merken: $("tm").checked, ...(geraet[wer] ? { p_geraet: geraet[wer] } : {}) });
      if (r.fehler) return fehler("e-login", r.fehler);
      if (neu) merk.setzen("geraet", { ...geraet, [wer]: neu });   // eigenes Gerät: hier greift die Grenze für Fehlversuche nicht
      sitzung.setzen(r); aktiv(); location.reload();
    });
  }
});
$("main").addEventListener("input", e => {
  if (e.target.id === "suche") suche();
});
document.addEventListener("click", async e => {   // Löschen steht in den Dialogen
  const id = e.target.dataset?.weg; if (!id) return;
  if (await frage(`„${start.produkte.find(p => p.id === id).name}“ aus dem Sortiment löschen?`, "Löschen")
    && await aktion(e.target, () => ruf("produkt_loeschen", { p_id: id }), "Gelöscht.")) e.target.closest("dialog").close();
});
$("logout").onclick = abmelden;
$("hilfeAuf").onclick = () => $("hilfe").showModal();
$("hilfeZu").onclick = () => $("hilfe").close();

/* ---------- Start ---------- */
kopf();
// Fremdes Gerät: nach 30 Minuten ohne Tippen oder Klicken abmelden, auch wenn der Laptop dazwischen zugeklappt war
// Die Uhrzeit liegt im Tab, damit Neuladen oder „Tab wieder öffnen“ eine abgelaufene Anmeldung nicht verlängert
let zuletzt = 0;
try { zuletzt = +sessionStorage.getItem(AKTIV); } catch { /* privater Modus */ }
const abgelaufen = () => ich?.merken === false && Date.now() - zuletzt > 18e5;
if (ich?.merken === false && !abgelaufen()) {
  const wach = () => { if (abgelaufen()) abmelden(); };
  for (const x of ["pointerdown", "keydown", "wheel"]) addEventListener(x, () => { if (abgelaufen()) return abmelden(); zuletzt = aktiv(); }, { passive: true, capture: true });
  document.addEventListener("visibilitychange", wach); setInterval(wach, 30000);
}
function login(text = "") {
  $("reiter").innerHTML = "";
  $("main").innerHTML = `<section class="anmeldung"><div class="innen">
    <div class="spruch"><h2>Hallo Team, ran an die Tüten</h2><p id="wann" class="laedt" role="status"></p></div>
    <div class="buehne" id="buehne"></div>
    <form id="f-login" class="card" novalidate>
      <div class="feld"><label for="tn">Name</label><input id="tn" autocomplete="username"></div>
      <div class="feld"><label for="tc">Code</label><input id="tc" class="geheim" maxlength="40" autocomplete="off" autocapitalize="none" autocorrect="off" spellcheck="false"></div>
      <label class="merken"><input type="checkbox" id="tm"><span>7 Tage angemeldet bleiben<small>Nur auf deinem eigenen Gerät ankreuzen</small></span></label>
      <button class="btn voll">Anmelden</button><p class="fehler" id="e-login" role="alert">${esc(text)}</p>
      ${TESTBETRIEB ? '<p class="klein-text"><b>Testkonto:</b> „Verwaltung“ mit Code 2000. Für „Admin“ brauchst du das Passwort.</p>' : ""}
      <p class="schloss"><svg viewBox="0 0 24 24" aria-hidden="true"><path fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" d="M8 11V7.5a4 4 0 0 1 8 0V11"/><rect x="5" y="11" width="14" height="10" rx="2.5" fill="currentColor"/></svg>Verschlüsselt</p>
      <p class="klein-text"><a href="index.html">Zurück zum Shop</a></p>
    </form></div></section>`;
  nurAnmeldung(true);
  buehne($("buehne"), { name: $("tn") }, { name: "Dein Name", klasse: "Team" });
  ruf("start").then(s => { if (s.fenster.schluss && !s.pause) $("wann").textContent = `Nächster Packtermin: ${zeitpunkt(s.fenster.schluss)}`; }).catch(() => {}).finally(() => $("wann")?.classList.remove("laedt"));
}
async function los() {
  if (!ich) return login();
  const halt = wennsDauert(() => { $("main").innerHTML = PLATZ.team; });
  try {
    await laden(); halt(); zeichne();
    $("hilfeAuf").classList.remove("hidden");
    if (ersterBesuch("team")) $("hilfe").showModal();
  }
  catch (e) {
    halt(); if (!e.code) console.error(e);
    if (e.code === "P0401" || e.code === "P0403") { sitzung.setzen(null); kopf(); return login("Bitte melde dich neu an."); }
    return login(e.code ? e.message : "Der Teambereich konnte nicht geladen werden.");
  }
  // Alle 20 Sekunden nachsehen, aber niemandem das Formular unter den Fingern neu zeichnen
  let mal = 0;
  setInterval(async () => {
    if (document.hidden || !["packen", "ausgabe"].includes(reiter)) return;
    try { await laden(++mal % 6 > 0); nurListen(); } catch { $("stand").textContent = "Keine Verbindung, versuche es weiter …"; }
  }, 20000);
}
abgelaufen() ? abmelden() : los();

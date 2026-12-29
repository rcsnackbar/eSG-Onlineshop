import { tropfen } from "./fluessig.js";
import { CONFIG, TESTBETRIEB } from "./config.js";
import { jetztLokal, KALENDER_BIS, PAUSEN, plusTage } from "./kalender.js";
import { ALLERGENE, KATEGORIEN, stuecke } from "./sortiment.js";
import { alsCsv, auswertungHtml, beginn, beispielZeilen, ZEITRAEUME } from "./auswertung.js";
import { ruf, sitzung } from "./daten.js";
import { $, abmelden, artikel, datumKurz, datumVoll, esc, eur, frage, frei, gruppiere, kopf, meldung, mitKnopf, ohneDoppelte, tagName, verknuepfe, zeitpunkt, zeitraum } from "./ui.js";

const ich = sitzung.lesen(), admin = ich?.rolle === "admin";
const REITER = [["packen", "Packen"], ["ausgabe", "Ausgabe"], ["sortiment", "Sortiment"], ["bestand", "Bestand"], ["wuensche", "Wünsche"], ["kalender", "Öffnung"], ...(admin ? [["auswertung", "Auswertung"], ["personen", "Team"]] : [])];
const OFFEN = ["neu", "gepackt"], TEXT = { neu: "Neu", gepackt: "Gepackt", abgeholt: "Abgeholt", nicht_abgeholt: "Nicht abgeholt" };
let reiter = REITER.some(([k]) => k === location.hash.slice(1)) ? location.hash.slice(1) : "packen";
let best = [], start = null, personen = [], bekannt = null, neueCodes = [];
let nichtDa = [], wuensche = [], zeilen = null, zeitraumWahl = "90", beispiel = false;
let pause = null;   // laufende Ausgabe {k, beendet}, übersteht ein Neuladen
try { pause = JSON.parse(localStorage.getItem("rc-snackbar-pause")); } catch { /* egal */ }
const merkePause = p => { pause = p; try { p ? localStorage.setItem("rc-snackbar-pause", JSON.stringify(p)) : localStorage.removeItem("rc-snackbar-pause"); } catch { /* egal */ } };

const schluessel = b => `${b.datum}|${b.pause}`;
const titel = k => { const [d, p] = k.split("|"); return `${tagName(d)} · ${p}. Pause (${PAUSEN[p].von} Uhr)`; };
/* einzeln: Snack-Tüten in ihre Artikel zerlegen */
function zaehle(liste, einzeln = false) {
  const z = {};
  for (const b of liste) for (const p of einzeln ? stuecke(b.positionen) : b.positionen) { const e = z[p.id] ??= { name: p.name, menge: 0, cent: 0 }; e.menge += p.menge; e.cent += p.menge * p.cent; }
  return Object.values(z).sort((a, b) => a.name.localeCompare(b.name, "de"));
}

/* ---------- Laden ---------- */
async function laden() {
  [best, start, nichtDa, wuensche] = await Promise.all([ruf("team"), ruf("start"), ruf("nicht_abgeholt"), ruf("team_wuensche")]);
  verknuepfe(start.produkte);
  if (admin && reiter === "auswertung") await ladeZeilen();
  if (admin) personen = await ruf("personen");
  const neu = best.filter(b => bekannt && !bekannt.has(b.id));
  bekannt = new Set(best.map(b => b.id));
  if (neu.length) meldung(neu.length === 1 ? `Neue Bestellung von ${neu[0].name} (${neu[0].klasse})` : `${neu.length} neue Bestellungen`);
  $("stand").textContent = `Stand ${jetztLokal().slice(11)} Uhr`;
}
const ladeZeilen = async () => { zeilen = await ruf("auswertung", { p_von: beginn(zeitraumWahl, jetztLokal().slice(0, 10)) }); };
async function aktion(knopf, f, text) {
  const ok = await mitKnopf(knopf, async () => { await f(); await laden(); });
  if (ok) { zeichne(); if (text) meldung(text); }
  return ok;
}

/* ---------- Ansichten ---------- */
function bestellung(b, knoepfe) {
  return `<div class="best"><div><b>${esc(b.name)}</b> (${esc(b.klasse)}) <span class="st ${b.status}">${TEXT[b.status]}</span>
    ${b.entfaellt ? '<span class="st warn">Ausgabe fällt aus</span>' : ""}<br>${esc(artikel(b))}${b.geschenk ? `<div class="gesch">🎁 Geschenk, auf die Tüte schreiben: <b>Für ${esc(b.geschenk.fuer)}</b>${b.geschenk.nachricht ? ` „${esc(b.geschenk.nachricht)}“` : ""}</div>` : ""}</div><span class="sum">${eur(b.summe_cent)}</span><div class="akt">${knoepfe}</div></div>`;
}
const st = (b, s, text, art = "ghost") => `<button class="btn klein ${art}" data-st="${s}" data-id="${b.id}">${text}</button>`;

const ANSICHT = {
  packen() {
    const jetzt = jetztLokal(), neu = best.filter(b => b.status === "neu");
    const termine = gruppiere(neu, b => b.schluss);
    const verpasst = best.filter(b => OFFEN.includes(b.status) && b.datum < jetzt.slice(0, 10));
    return (verpasst.length ? `<div class="hinweis">${verpasst.length === 1 ? "Eine Bestellung wurde" : `${verpasst.length} Bestellungen wurden`} nicht abgeholt. Trag das unter „Ausgabe“ ein.</div>` : "") +
      (Object.keys(termine).sort().map(t => {
        const l = termine[t], faellig = t <= jetzt;
        return `<div class="card"><h2>Packen: ${esc(zeitpunkt(t))}</h2>
          <p class="klein-text" style="margin-bottom:12px">${l.length} ${l.length === 1 ? "Bestellung" : "Bestellungen"}. ${faellig ? "Bestellschluss ist vorbei, die Liste ist vollständig." : "Bis dahin können noch Bestellungen dazukommen."}</p>
          <ul class="liste">${zaehle(l, true).map(p => `<li><span>${esc(p.name)}</span><b>${p.menge}×</b></li>`).join("")}</ul></div>` +
          Object.entries(gruppiere(l, schluessel)).map(([k, x]) => `<div class="card pause"><div class="ph2"><span>${esc(titel(k))}</span></div>${x.map(b => bestellung(b, st(b, "gepackt", "Gepackt", ""))).join("")}</div>`).join("");
      }).join("") || `<div class="card"><h2>Nichts zu packen</h2><p class="klein-text">Neue Bestellungen erscheinen hier automatisch.${start.fenster.schluss ? ` Nächster Packtermin: ${esc(zeitpunkt(start.fenster.schluss))}.` : ""}</p></div>`) +
      `<button class="btn ghost kein-druck" id="drucken">Packliste drucken</button>`;
  },
  ausgabe() {
    if (pause) return pause.beendet ? abrechnung() : laufend();
    const g = gruppiere(best, schluessel), heute = jetztLokal().slice(0, 10);
    const offen = Object.keys(g).filter(k => g[k].some(b => OFFEN.includes(b.status))).sort();
    const fertig = Object.keys(g).filter(k => !offen.includes(k)).sort().reverse();
    const box = (k, zu) => `<div class="card pause"><div class="ph2"><span>${esc(titel(k))}</span><span class="akt"><button class="btn klein" data-ab="${k}">${zu ? "Abrechnung ansehen" : k.split("|")[0] > heute ? "Ansehen" : "Ausgabe starten"}</button></span></div>
      ${zu ? "" : g[k].map(b => bestellung(b, b.status === "neu" ? st(b, "gepackt", "Gepackt", "") : b.status === "gepackt" ? st(b, "neu", "Doch nicht gepackt") : "")).join("")}</div>`;
    return `<p class="klein-text" style="margin-bottom:14px">Starte die Ausgabe zu Beginn der Pause und hak jede Abholung ab. Am Ende siehst du, was du in SumUp eintragen musst.</p>` +
      (offen.map(k => box(k)).join("") || `<div class="card"><h2>Keine offenen Bestellungen</h2><p class="klein-text">Sobald etwas bestellt ist, steht es hier nach Pausen sortiert.</p></div>`) +
      (fertig.length ? `<h2 style="font-size:1.1rem;color:var(--navy)">Erledigt</h2>${fertig.map(k => box(k, true)).join("")}` : "") +
      (nichtDa.length ? `<div class="card" style="margin-top:20px"><h2>Nicht abgeholt</h2><p class="klein-text" style="margin-bottom:12px">Ab ${CONFIG.SPERRE.ab} nicht abgeholten Bestellungen in ${CONFIG.SPERRE.zeitraum} Tagen ist der Name ${CONFIG.SPERRE.tage} Tage gesperrt. Namen werden nicht geprüft: Frag nach, bevor du jemandem etwas vorwirfst.</p>
        ${nichtDa.map((p, i) => `<div class="best"><div><b>${esc(p.name)}</b> (${esc(p.klasse)}) ${p.bis ? `<span class="st warn">Gesperrt bis ${datumKurz(p.bis)}</span>` : ""}<br>${p.anzahl}× nicht abgeholt</div><div class="akt"><button class="btn klein ghost" data-erl="${i}">${p.bis ? "Sperre aufheben" : "Entschuldigt"}</button></div></div>`).join("")}</div>` : "");
  },
  sortiment() {
    const einzeln = start.produkte.filter(p => !p.inhalt), tueten = start.produkte.filter(p => p.inhalt), aktionen = einzeln.filter(p => p.aktion);
    const offen = einzeln.filter(p => !p.angaben).length, online = einzeln.filter(p => p.angaben?.quelle).length, t = start.tipp, tp = t && start.produkte.find(p => p.id === t.produkt);
    const preis = p => `${p.cent < p.normal ? `<s>${eur(p.normal)}</s> ` : ""}<b>${eur(p.cent)}</b>`;
    const zeile = (p, info, knoepfe) => `<div class="pz ${p.verfuegbar ? "" : "aus"}" data-name="${esc(p.name.toLowerCase())}">${p.bild ? `<img src="${esc(p.bild)}" alt="" loading="lazy">` : `<span class="ph klein">${p.inhalt ? "🛍️" : "🍬"}</span>`}
        <div><b>${esc(p.name)}</b> ${p.verfuegbar ? "" : '<span class="st warn">Ausverkauft</span>'}<br><span class="klein-text">${info}</span></div><div class="akt">${knoepfe}</div></div>`;
    const kn = (was, id, text, art = "ghost") => `<button class="btn klein ${art}" data-${was}="${esc(id)}">${text}</button>`;
    const verf = p => kn("verf", p.id, p.verfuegbar ? "Ausverkauft" : "Wieder da");
    const kopfzeile = (titel, id, text) => `<div class="kz"><h2>${titel}</h2><button class="btn klein" id="${id}">${text}</button></div>`;
    return `<div class="card">${kopfzeile("Snack der Woche", "t-auf", t ? "Ändern" : "Auswählen")}
        ${tp ? zeile(tp, `${preis(tp)} · bis ${datumVoll(t.bis)}${t.text ? `<br>${esc(t.text)}` : ""}`, '<button class="btn klein ghost" id="t-weg">Beenden</button>') : '<p class="klein-text">Steht groß auf der Startseite. Gerade ist keiner ausgewählt.</p>'}</div>
      <div class="card">${kopfzeile("Aktionen", "a-auf", "+ Aktion starten")}
        ${aktionen.map(p => zeile(p, preis(p), kn("aktion", p.id, "Preis ändern") + kn("aktionweg", p.id, "Beenden"))).join("") || '<p class="klein-text">Gerade läuft keine Aktion.</p>'}</div>
      <div class="card">${kopfzeile("Snack-Tüten", "u-auf", "+ Neue Tüte")}
        ${tueten.map(p => zeile(p, `${preis(p)}<br>${p.teile.map(x => esc(x.name)).join(" + ")}`, kn("bearb", p.id, "Bearbeiten") + verf(p))).join("") || '<p class="klein-text">Noch keine Tüten.</p>'}</div>
      ${offen || online ? `<div class="hinweis">${offen ? `<b>Bei ${offen} von ${einzeln.length} Artikeln fehlen die Allergene.</b> Im Shop steht dort „noch nicht geprüft“. ` : ""}${online ? `<b>${online} sind nur online nachgeschlagen.</b> ` : ""}Nimm bei Gelegenheit die Packung zur Hand, tippe beim Artikel auf „Allergene“ und vergleich.</div>` : ""}
      <div class="card">${kopfzeile("Alle Artikel", "p-auf", "+ Neuer Artikel")}<input id="suche" type="search" placeholder="Artikel suchen" aria-label="Artikel suchen">
        <div id="alle">${einzeln.map(p => zeile(p, `${preis(p)} · ${esc(p.kategorie)}<br>${p.angaben ? `${p.angaben.quelle ? "Online nachgeschlagen" : "Mit Packung verglichen"} am ${datumVoll(p.angaben.am)}: ${esc(p.angaben.allergene.join(", ")) || "keine Allergene"}` : "Allergene noch nicht geprüft"}`,
          kn("bearb", p.id, "Bearbeiten") + kn("ang", p.id, "Allergene") + verf(p))).join("")}</div></div>`;
  },
  bestand() {
    const l = start.produkte.filter(p => !p.inhalt);
    return `<div class="card"><h2>Bestand</h2><p class="klein-text" style="margin-bottom:14px">Trag ein, wie viel im Regal liegt, wann immer du Zeit hast. Bei 0 steht der Artikel im Shop als ausverkauft. Die Zahl ändert sich nur, wenn ihr sie hier ändert. Leer heißt: keine Angabe.</p>
      <form id="f-bestand" novalidate>${l.map(p => `<div class="pz">${p.bild ? `<img src="${esc(p.bild)}" alt="" loading="lazy">` : '<span class="ph klein">🍬</span>'}<div><label for="b-${esc(p.id)}" style="margin:0;font-size:.92rem">${esc(p.name)}</label>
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
    const heute = jetztLokal().slice(0, 10), z = beispiel ? beispielZeilen(beginn(zeitraumWahl, heute), heute) : zeilen ?? [];
    return `<div class="chips kein-druck" role="group" aria-label="Zeitraum">${ZEITRAEUME.map(([k, t]) => `<button class="chip" data-zr="${k}" aria-pressed="${k === zeitraumWahl}">${t}</button>`).join("")}</div>
      ${!z.length && !beispiel ? `<div class="hinweis">In diesem Zeitraum wurde noch nichts abgeholt. <button class="link" id="a-bsp">Mit Beispieldaten ansehen</button></div>` : ""}
      ${auswertungHtml(z, zeitraumWahl, heute, beispiel)}
      <div class="akt kein-druck"><button class="btn" id="drucken">Drucken oder als PDF sichern</button>${beispiel ? "" : '<button class="btn ghost" id="a-csv">Als CSV für Excel laden</button>'}</div>`;
  },
  kalender() {
    const eigen = start.schliessungen.filter(s => s.art === "eigen"), fest = ohneDoppelte(start.schliessungen).filter(s => s.art !== "eigen");
    const zeile = s => `<div class="best"><div><b>${esc(s.name)}</b><br>${zeitraum(s)}${s.pausen ? `, nur ${s.pausen.join(". und ")}. Pause` : ""}</div>${s.art === "eigen" ? `<button class="link" data-szu="${s.id}">Entfernen</button>` : ""}</div>`;
    const knapp = plusTage(jetztLokal().slice(0, 10), 180) > KALENDER_BIS;
    const offen = best.filter(b => OFFEN.includes(b.status)).length;
    const schliessen = start.pause ? "" : `<div class="card"><h2>Shop pausieren</h2><p class="klein-text" style="margin-bottom:14px">Zum Beispiel wenn ihr krank seid oder auf Klassenfahrt. Alle sehen dann, dass die eSG geschlossen hat, und können nichts bestellen.${offen ? ` ${offen === 1 ? "Eine Bestellung ist" : `${offen} Bestellungen sind`} noch offen und ${offen === 1 ? "bleibt" : "bleiben"} bestehen.` : ""}</p>
      <form id="f-pause" novalidate><div class="felder"><div><label for="z-t">Hinweis (optional)</label><input id="z-t" maxlength="200" placeholder="z. B. Wir sind auf Klassenfahrt."></div>
        <div><label for="z-b">Geschlossen bis einschließlich (optional)</label><input type="date" id="z-b" min="${jetztLokal().slice(0, 10)}"></div></div>
        <button class="btn">Shop schließen</button><p class="fehler" id="e-pause" role="alert"></p></form></div>`;
    if (!admin) return schliessen || '<p class="klein-text">Freie Tage trägt ein Admin ein.</p>';
    return `${schliessen}${knapp ? `<div class="hinweis">Der Ferienkalender reicht nur bis ${datumVoll(KALENDER_BIS)}. Danach sind keine Bestellungen möglich, bis neue Ferientermine eingetragen sind (siehe README).</div>` : ""}
      <div class="card"><h2>Freien Tag eintragen</h2><p class="klein-text" style="margin-bottom:14px">Für bewegliche Ferientage, Studientage, Ausflüge oder wenn das Bistro zu hat. An diesen Terminen kann niemand etwas abholen. Entfällt die Pause, in der ihr sonst packt, verschiebt sich auch der Bestellschluss.</p>
      <form id="f-frei" novalidate><div class="felder"><div><label for="s-n">Bezeichnung</label><input id="s-n" maxlength="60" placeholder="z. B. Studientag"></div>
        <div><label for="s-v">Von</label><input type="date" id="s-v" min="${jetztLokal().slice(0, 10)}"></div><div><label for="s-b">Bis (optional)</label><input type="date" id="s-b"></div></div>
        <div class="wahl" role="group" aria-label="Welche Pausen fallen aus?"><span>Fällt aus:</span>${Object.keys(PAUSEN).map(p => `<label><input type="checkbox" name="s-p" value="${p}" checked> ${p}. Pause</label>`).join("")}</div>
        <button class="btn">Eintragen</button><p class="fehler" id="e-frei" role="alert"></p></form></div>
      <div class="card"><h2>Eigene freie Tage</h2>${eigen.map(zeile).join("") || '<p class="klein-text">Noch keine eingetragen. Trag am besten gleich die beweglichen Ferientage der Schule ein.</p>'}</div>
      <div class="card"><h2>Ferien und Feiertage in Rheinland-Pfalz</h2><p class="klein-text" style="margin-bottom:12px">Automatisch berücksichtigt, die nächsten 12 Monate.</p>${fest.map(zeile).join("")}</div>`;
  },
  personen() {
    return (neueCodes.length ? `<div class="hinweis"><b>Neue Codes. Sie sind nur jetzt sichtbar.</b> Kopiere sie und gib sie weiter.
        ${neueCodes.map(c => `<div class="row" style="margin:6px 0 0"><span>${esc(c.name)}</span><b style="letter-spacing:.1em">${esc(c.code)}</b></div>`).join("")}
        <div class="akt" style="margin-top:12px"><button class="btn klein" id="c-kop">Liste kopieren</button><button class="btn klein ghost" id="c-weg">Erledigt, ausblenden</button></div></div>` : "") +
      `<div class="card"><h2>Teammitglied hinzufügen</h2><p class="klein-text" style="margin-bottom:14px">Nur wer hier steht, kommt mit Name und Code in den Teambereich. Schüler brauchen kein Konto.</p>
        <form id="f-pers" novalidate><label for="pn">Name</label><input id="pn" maxlength="60" autocomplete="off"><button class="btn">Hinzufügen und Code erzeugen</button><p class="fehler" id="e-pers" role="alert"></p></form></div>
      <div class="card"><h2>Team</h2>${personen.map(p => `<div class="pz" style="grid-template-columns:minmax(0,1fr) auto"><div><b>${esc(p.name)}</b>${p.ich ? ' <span class="st">Du</span>' : ""}</div>
        ${p.ich ? "<span>Admin</span>" : `<div class="akt"><select data-rolle="${p.id}" aria-label="Rolle von ${esc(p.name)}">${[["team", "Team"], ["admin", "Admin"]].map(([r, t]) => `<option value="${r}" ${r === p.rolle ? "selected" : ""}>${t}</option>`).join("")}</select>
          <button class="btn klein ghost" data-neu="${p.id}">Neuer Code</button><button class="btn klein ghost" data-pweg="${p.id}">Entfernen</button></div>`}</div>`).join("")}</div>`;
  },
};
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
  const leiste = tropfen($("reiter"));
  $("reiter").innerHTML = REITER.map(([k, t]) => { const n = k === "packen" ? best.filter(b => b.status === "neu").length : k === "wuensche" ? wuensche.filter(w => !w.frei).length : 0; return `<button class="chip" data-r="${k}" aria-pressed="${k === reiter}">${t}${n ? ` (${n})` : ""}</button>`; }).join("");
  leiste.nach();
  const p = start.pause;
  $("reiter").querySelector("[aria-pressed=true]")?.scrollIntoView({ block: "nearest", inline: "center" });
  $("main").innerHTML = (p ? `<div class="hinweis kz"><span><b>Der Shop ist geschlossen${p.bis ? ` bis ${datumVoll(p.bis)}` : ""}.</b> Niemand kann bestellen.</span><button class="btn klein" data-oeffnen>Wieder öffnen</button></div>` : "") + ANSICHT[reiter]();
}

const cent = text => { const e = text.trim().replace(",", "."); return /^\d{1,2}(\.\d{1,2})?$/.test(e) ? Math.round(e * 100) : 0; };
const kennung = name => `${name.toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "artikel"}-${Date.now().toString(36)}`;

/* ---------- Dialoge zum Bearbeiten ---------- */
const euro = c => c ? (c / 100).toFixed(2).replace(".", ",") : "";
const auswahl = (l, id) => `<option value="">Bitte wählen …</option>${l.map(p => `<option value="${esc(p.id)}" ${p.id === id ? "selected" : ""}>${esc(p.name)} (${eur(p.basis)})</option>`).join("")}`;
const speichere = (p, neu) => ruf("produkt_speichern", { p_produkt: { id: p.id, name: p.name, cent: p.basis, kategorie: p.kategorie, bild: p.bild, aktion: p.aktion, aktion_cent: p.aktion_cent, inhalt: p.inhalt, ...neu } });
/* pruefe(d) gibt einen Fehlertext zurück oder die Funktion, die speichert */
function dialog(titel, felder, pruefe, text, mehr = "") {
  const d = document.createElement("dialog");
  d.innerHTML = `<h2>${esc(titel)}</h2><form novalidate style="margin-top:14px">${felder}<p class="fehler" role="alert"></p>
    <div class="akt"><button class="btn">Speichern</button><button type="button" class="btn ghost" data-zu>Abbrechen</button>${mehr}</div></form>`;
  d.addEventListener("click", e => { if (e.target.dataset.zu !== undefined) d.close(); });
  d.addEventListener("submit", async e => {
    e.preventDefault();
    const f = pruefe(d);
    d.querySelector(".fehler").textContent = typeof f === "string" ? f : "";
    if (typeof f !== "string" && await aktion(e.submitter, f, text)) d.close();
  });
  d.addEventListener("close", () => d.remove());
  document.body.append(d); d.showModal();
  return d;
}
const weg = p => p ? `<button type="button" class="link" data-weg="${esc(p.id)}">Löschen</button>` : "";

function artikelDialog(p) {
  const kats = [...new Set([...KATEGORIEN, ...start.produkte.map(x => x.kategorie)])].filter(k => k !== "Snack-Tüten");
  let bild = p?.bild ?? "";
  const d = dialog(p ? p.name : "Neuer Artikel", `
    <label for="p-n">Name</label><input id="p-n" maxlength="60" value="${esc(p?.name)}">
    <div class="felder"><div><label for="p-c">Preis in Euro</label><input id="p-c" inputmode="decimal" placeholder="1,50" value="${euro(p?.basis)}"></div>
    <div><label for="p-k">Kategorie</label><select id="p-k">${kats.map(k => `<option ${k === p?.kategorie ? "selected" : ""}>${esc(k)}</option>`).join("")}</select></div></div>
    <label for="p-b">Foto (optional)</label><div class="foto"><span id="p-v">${bild ? `<img src="${esc(bild)}" alt="">` : "🍬"}</span><input id="p-b" type="file" accept="image/*"></div>`,
  d => {
    const name = $("p-n").value.trim(), preis = cent($("p-c").value);
    if (!name || !preis) return "Bitte Name und Preis eintragen, zum Beispiel 1,50.";
    if (p?.aktion_cent >= preis) return `Der Preis muss über dem Aktionspreis (${eur(p.aktion_cent)}) liegen.`;
    return () => speichere(p ?? { id: kennung(name), aktion: false, aktion_cent: null, inhalt: null }, { name, cent: preis, kategorie: $("p-k").value, bild });
  }, "Gespeichert.", weg(p));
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
  return c.toDataURL("image/jpeg", .8);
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
function allergenDialog(p) {
  const d = document.createElement("dialog"), a = p.angaben;
  d.innerHTML = `<h2>${esc(p.name)}</h2><p>Übertrag, was auf der Packung steht. „Enthält“ ist in der Zutatenliste meist fett gedruckt, „Spuren“ steht darunter („Kann Spuren von … enthalten“).</p>
    <form novalidate><div class="allerg">${ALLERGENE.map((x, i) => `<label for="al-${i}">${x}</label><select id="al-${i}" data-al="${x}">${[["", "nein"], ["allergene", "enthält"], ["spuren", "Spuren"]].map(([k, t]) => `<option value="${k}" ${k && a?.[k].includes(x) ? "selected" : ""}>${t}</option>`).join("")}</select>`).join("")}</div>
    <div class="wahl"><label><input type="checkbox" id="al-v" ${a?.vegan ? "checked" : ""}> Vegan (steht auf der Packung)</label><label><input type="checkbox" id="al-h" ${a?.halal ? "checked" : ""}> Halal (steht auf der Packung)</label></div>
    <div class="wahl"><label><input type="checkbox" id="al-ok"> Ich habe alles mit der Packung verglichen.</label></div><p class="fehler" role="alert"></p>
    <div class="akt"><button class="btn">Speichern</button>${a ? '<button type="button" class="btn ghost" data-x="reset">Auf „nicht geprüft“ setzen</button>' : ""}<button type="button" class="btn ghost" data-x="zu">Abbrechen</button></div></form>`;
  const speichern = async (knopf, p_angaben) => { if (await aktion(knopf, () => ruf("angaben", { p_id: p.id, p_angaben }), "Gespeichert.")) d.close(); };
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
  reiter = r; history.replaceState(null, "", `#${r}`); 
  if (r === "auswertung") await mitKnopf(null, ladeZeilen);
  zeichne(); scrollTo(0, 0);
});
const kopiere = text => navigator.clipboard.writeText(text).then(() => meldung("Kopiert."), () => meldung("Kopieren geht hier nicht."));
$("main").addEventListener("click", async e => {
  const t = e.target.closest("button"); if (!t) return;
  const d = t.dataset, person = id => personen.find(p => p.id === id), produkt = id => start.produkte.find(p => p.id === id);
  if (d.st) aktion(t, () => ruf("status", { p_id: d.id, p_status: d.st }));
  else if (d.ab) { merkePause({ k: d.ab, beendet: !best.some(b => schluessel(b) === d.ab && OFFEN.includes(b.status)) }); zeichne(); scrollTo(0, 0); }
  else if (t.id === "ende") { merkePause({ ...pause, beendet: true }); zeichne(); scrollTo(0, 0); }
  else if (t.id === "weiter") { merkePause({ ...pause, beendet: false }); zeichne(); }
  else if (t.id === "zu") { merkePause(null); zeichne(); scrollTo(0, 0); }
  else if (t.id === "kopieren") { const da = best.filter(b => schluessel(b) === pause.k && b.status === "abgeholt"); kopiere([titel(pause.k), ...zaehle(da).map(p => `${p.menge}× ${p.name}: ${eur(p.cent)}`), `Summe: ${eur(da.reduce((s, b) => s + b.summe_cent, 0))}`].join("\n")); }
  else if (t.id === "drucken") print();
  else if (d.verf) aktion(t, () => ruf("verfuegbar", { p_id: d.verf, p_verfuegbar: !produkt(d.verf).verfuegbar }));
  else if (d.bearb) { const p = produkt(d.bearb); p.inhalt ? tuetenDialog(p) : artikelDialog(p); }
  else if (t.id === "p-auf") artikelDialog();
  else if (t.id === "u-auf") tuetenDialog();
  else if (t.id === "a-auf") aktionDialog();
  else if (t.id === "t-auf") tippDialog();
  else if (d.aktion) aktionDialog(produkt(d.aktion));
  else if (d.aktionweg) aktion(t, () => speichere(produkt(d.aktionweg), { aktion: false, aktion_cent: null }), "Aktion beendet.");
  else if (d.oeffnen !== undefined) aktion(t, () => ruf("pause", { p_an: false, p_text: "", p_bis: null }), "Der Shop ist wieder offen.");
  else if (d.ang) allergenDialog(produkt(d.ang));
  else if (d.erl) { const p = nichtDa[d.erl]; aktion(t, () => ruf("erlassen", { p_name: p.name, p_klasse: p.klasse }), p.bis ? "Sperre aufgehoben." : "Zählt nicht mehr."); }
  else if (t.id === "alle-weg") aktion(t, async () => { for (const b of best.filter(b => schluessel(b) === pause.k && OFFEN.includes(b.status))) await ruf("status", { p_id: b.id, p_status: "nicht_abgeholt" }); }, "Eingetragen.");
  else if (t.id === "t-weg") aktion(t, () => ruf("tipp", { p_produkt: null, p_cent: null, p_text: "", p_bis: null }), "Beendet.");
  else if (d.wweg) { if (await frage(`„${wuensche.find(w => w.id === d.wweg).text}“ löschen?`, "Löschen")) aktion(t, () => ruf("wunsch_loeschen", { p_id: d.wweg }), "Gelöscht."); }
  else if (d.zr) { zeitraumWahl = d.zr; if (await mitKnopf(t, ladeZeilen)) zeichne(); }
  else if (t.id === "a-bsp") { beispiel = true; zeichne(); }
  else if (t.id === "a-echt") { beispiel = false; zeichne(); }
  else if (t.id === "a-csv") {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["\ufeff" + alsCsv(zeilen)], { type: "text/csv" })); a.download = `Auswertung-${jetztLokal().slice(0, 10)}.csv`; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }
  else if (d.szu) aktion(t, () => ruf("schliessung_loeschen", { p_id: d.szu }), "Entfernt.");
  else if (d.neu) { const p = person(d.neu); if (await frage(`Neuen Code für ${p.name} erzeugen? Der alte gilt dann nicht mehr.`, "Neuen Code erzeugen")) aktion(t, async () => { neueCodes = [{ ...p, code: await ruf("code_neu", { p_id: p.id }) }, ...neueCodes]; }).then(() => scrollTo(0, 0)); }
  else if (d.pweg) { if (await frage(`${person(d.pweg).name} entfernen?`, "Entfernen")) aktion(t, () => ruf("person_loeschen", { p_id: d.pweg }), "Entfernt."); }
  else if (t.id === "c-weg") { neueCodes = []; zeichne(); }
  else if (t.id === "c-kop") kopiere(neueCodes.map(c => `${c.name}: ${c.code}`).join("\n"));
});
$("main").addEventListener("change", async e => {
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
      const r = await ruf("team_anmelden", { p_name: v("tn"), p_code: v("tc") });
      if (r.fehler) return fehler("e-login", r.fehler);
      sitzung.setzen(r); location.reload();
    });
  }
});
$("main").addEventListener("input", e => {
  if (e.target.id !== "suche") return;
  const s = e.target.value.trim().toLowerCase();
  for (const z of $("alle").children) z.classList.toggle("hidden", !z.dataset.name.includes(s));
});
document.addEventListener("click", async e => {   // Löschen steht in den Dialogen
  const id = e.target.dataset?.weg; if (!id) return;
  if (await frage(`„${start.produkte.find(p => p.id === id).name}“ aus dem Sortiment löschen?`, "Löschen")
    && await aktion(e.target, () => ruf("produkt_loeschen", { p_id: id }), "Gelöscht.")) e.target.closest("dialog").close();
});
$("logout").onclick = abmelden;

/* ---------- Start ---------- */
kopf();
function login(text = "") {
  $("reiter").innerHTML = "";
  $("main").innerHTML = `<div class="login"><div class="card"><h2 style="text-align:center">Anmelden fürs Team</h2><form id="f-login" novalidate>
    <label for="tn">Name</label><input id="tn" autocomplete="username"><label for="tc">Code</label><input id="tc" type="password" inputmode="numeric" maxlength="5" autocomplete="current-password">
    <button class="btn voll">Anmelden</button><p class="fehler" id="e-login" role="alert">${esc(text)}</p>
    <p class="klein-text"><a href="index.html">Zurück zum Shop</a></p>
    ${TESTBETRIEB ? '<p class="klein-text" style="margin-top:12px"><b>Testkonten:</b> „Verwaltung“ mit Code 2000 (Team) und „Admin“ mit Code 1000 (Admin).</p>' : ""}</form></div></div>`;
}
async function los() {
  if (!ich) return login();
  try { await laden(); zeichne(); }
  catch (e) {
    if (!e.code) console.error(e);
    if (e.code === "P0401" || e.code === "P0403") { sitzung.setzen(null); kopf(); return login("Bitte melde dich neu an."); }
    return login(e.code ? e.message : "Der Teambereich konnte nicht geladen werden.");
  }
  // Alle 20 Sekunden nachsehen, aber niemandem das Formular unter den Fingern neu zeichnen
  setInterval(async () => {
    if (document.hidden || !["packen", "ausgabe"].includes(reiter)) return;
    try { await laden(); zeichne(); } catch { $("stand").textContent = "Keine Verbindung, versuche es weiter …"; }
  }, 20000);
}
los();

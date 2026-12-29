import { CONFIG } from "./config.js";
import { jetztLokal, KALENDER_BIS, PAUSEN, plusTage } from "./kalender.js";
import { KATEGORIEN } from "./sortiment.js";
import { ruf, sitzung } from "./daten.js";
import { $, abmelden, artikel, datumVoll, esc, eur, frage, gruppiere, kopf, meldung, mitKnopf, ohneDoppelte, tagName, zeitpunkt, zeitraum } from "./ui.js";

const ich = sitzung.lesen(), admin = ich?.rolle === "admin";
const REITER = [["packen", "Packen"], ["ausgabe", "Ausgabe"], ["sortiment", "Sortiment"], ...(admin ? [["kalender", "Freie Tage"], ["personen", "Personen"]] : [])];
const OFFEN = ["neu", "gepackt"], TEXT = { neu: "Neu", gepackt: "Gepackt", abgeholt: "Abgeholt", nicht_abgeholt: "Nicht abgeholt" };
let reiter = REITER.some(([k]) => k === location.hash.slice(1)) ? location.hash.slice(1) : "packen";
let best = [], start = null, personen = [], bekannt = null, suche = "", neueCodes = [], bearbeiten = null;
let pause = null;   // laufende Ausgabe {k, beendet}, übersteht ein Neuladen
try { pause = JSON.parse(localStorage.getItem("rc-snackbar-pause")); } catch { /* egal */ }
const merkePause = p => { pause = p; try { p ? localStorage.setItem("rc-snackbar-pause", JSON.stringify(p)) : localStorage.removeItem("rc-snackbar-pause"); } catch { /* egal */ } };

const schluessel = b => `${b.datum}|${b.pause}`;
const titel = k => { const [d, p] = k.split("|"); return `${tagName(d)} · ${p}. Pause (${PAUSEN[p].von} Uhr)`; };
function zaehle(liste) {
  const z = {};
  for (const b of liste) for (const p of b.positionen) { const e = z[p.id] ??= { name: p.name, menge: 0, cent: 0 }; e.menge += p.menge; e.cent += p.menge * p.cent; }
  return Object.values(z).sort((a, b) => a.name.localeCompare(b.name, "de"));
}

/* ---------- Laden ---------- */
async function laden() {
  [best, start] = await Promise.all([ruf("team"), ruf("start")]);
  if (admin) personen = await ruf("personen");
  const neu = best.filter(b => bekannt && !bekannt.has(b.id));
  bekannt = new Set(best.map(b => b.id));
  if (neu.length) meldung(neu.length === 1 ? `Neue Bestellung ${neu[0].code} von ${neu[0].name}` : `${neu.length} neue Bestellungen`);
  $("stand").textContent = `Stand ${jetztLokal().slice(11)} Uhr`;
}
async function aktion(knopf, f, text) {
  const ok = await mitKnopf(knopf, async () => { await f(); await laden(); });
  if (ok) { zeichne(); if (text) meldung(text); }
  return ok;
}

/* ---------- Ansichten ---------- */
function bestellung(b, knoepfe) {
  return `<div class="best"><span class="c">${esc(b.code)}</span><div><b>${esc(b.name)}</b> (${esc(b.klasse)}) <span class="st ${b.status}">${TEXT[b.status]}</span>
    ${b.entfaellt ? '<span class="st warn">Ausgabe fällt aus</span>' : ""}<br>${esc(artikel(b))}</div><span class="sum">${eur(b.summe_cent)}</span><div class="akt">${knoepfe}</div></div>`;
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
          <ul class="liste">${zaehle(l).map(p => `<li><span>${esc(p.name)}</span><b>${p.menge}×</b></li>`).join("")}</ul></div>` +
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
      (fertig.length ? `<h2 style="font-size:1.1rem;color:var(--navy)">Erledigt</h2>${fertig.map(k => box(k, true)).join("")}` : "");
  },
  sortiment() {
    const kats = [...new Set([...KATEGORIEN, ...start.produkte.map(p => p.kategorie)])];
    const b = bearbeiten;
    return (admin ? `<div class="card"><h2>${b ? `${esc(b.name)} bearbeiten` : "Artikel hinzufügen"}</h2><form id="f-produkt" novalidate><div class="felder">
        <div><label for="p-n">Name</label><input id="p-n" maxlength="60" value="${esc(b?.name)}"></div>
        <div><label for="p-c">Preis in Euro</label><input id="p-c" inputmode="decimal" placeholder="1,50" value="${b ? (b.cent / 100).toFixed(2).replace(".", ",") : ""}"></div>
        <div><label for="p-k">Kategorie</label><select id="p-k">${kats.map(k => `<option ${k === b?.kategorie ? "selected" : ""}>${esc(k)}</option>`).join("")}</select></div>
        <div><label for="p-b">Bilddatei im Ordner „bilder“</label><input id="p-b" placeholder="optional, z. B. keks.webp" value="${esc(b?.bild?.replace("bilder/", ""))}"></div></div>
        <div class="wahl"><label><input type="checkbox" id="p-a" ${b?.aktion ? "checked" : ""}> Unter „Aktionen“ zeigen</label></div>
        <div class="akt"><button class="btn">Speichern</button>${b ? '<button type="button" class="btn ghost" id="p-ab">Abbrechen</button>' : ""}</div><p class="fehler" id="e-produkt" role="alert"></p></form></div>` : "") +
      `<div class="card"><h2>Sortiment</h2>${start.produkte.map(p => `<div class="pz ${p.verfuegbar ? "" : "aus"}">${p.bild ? `<img src="${esc(p.bild)}" alt="" loading="lazy">` : "<span></span>"}
        <div><b>${esc(p.name)}</b> ${p.aktion ? '<span class="st">Aktion</span>' : ""} ${p.verfuegbar ? "" : '<span class="st warn">Ausverkauft</span>'}<br><span class="klein-text">${esc(p.kategorie)} · ${eur(p.cent)}</span></div>
        <div class="akt"><button class="btn klein ghost" data-verf="${esc(p.id)}">${p.verfuegbar ? "Ausverkauft" : "Wieder da"}</button>${admin ? `<button class="btn klein ghost" data-bearb="${esc(p.id)}">Bearbeiten</button><button class="btn klein ghost" data-weg="${esc(p.id)}">Löschen</button>` : ""}</div></div>`).join("")}</div>`;
  },
  kalender() {
    const eigen = start.schliessungen.filter(s => s.art === "eigen"), fest = ohneDoppelte(start.schliessungen).filter(s => s.art !== "eigen");
    const zeile = s => `<div class="best"><div><b>${esc(s.name)}</b><br>${zeitraum(s)}${s.pausen ? `, nur ${s.pausen.join(". und ")}. Pause` : ""}</div>${s.art === "eigen" ? `<button class="link" data-szu="${s.id}">Entfernen</button>` : ""}</div>`;
    const knapp = plusTage(jetztLokal().slice(0, 10), 180) > KALENDER_BIS;
    return `${knapp ? `<div class="hinweis">Der Ferienkalender reicht nur bis ${datumVoll(KALENDER_BIS)}. Danach sind keine Bestellungen möglich, bis neue Ferientermine eingetragen sind (siehe README).</div>` : ""}
      <div class="card"><h2>Freien Tag eintragen</h2><p class="klein-text" style="margin-bottom:14px">Für bewegliche Ferientage, Studientage, Ausflüge oder wenn das Bistro zu hat. An diesen Terminen kann niemand etwas abholen. Entfällt die Pause, in der ihr sonst packt, verschiebt sich auch der Bestellschluss.</p>
      <form id="f-frei" novalidate><div class="felder"><div><label for="s-n">Bezeichnung</label><input id="s-n" maxlength="60" placeholder="z. B. Studientag"></div>
        <div><label for="s-v">Von</label><input type="date" id="s-v" min="${jetztLokal().slice(0, 10)}"></div><div><label for="s-b">Bis (optional)</label><input type="date" id="s-b"></div></div>
        <div class="wahl" role="group" aria-label="Welche Pausen fallen aus?"><span>Fällt aus:</span>${Object.keys(PAUSEN).map(p => `<label><input type="checkbox" name="s-p" value="${p}" checked> ${p}. Pause</label>`).join("")}</div>
        <button class="btn">Eintragen</button><p class="fehler" id="e-frei" role="alert"></p></form></div>
      <div class="card"><h2>Eigene freie Tage</h2>${eigen.map(zeile).join("") || '<p class="klein-text">Noch keine eingetragen. Trag am besten gleich die beweglichen Ferientage der Schule ein.</p>'}</div>
      <div class="card"><h2>Ferien und Feiertage in Rheinland-Pfalz</h2><p class="klein-text" style="margin-bottom:12px">Automatisch berücksichtigt, die nächsten 12 Monate.</p>${fest.map(zeile).join("")}</div>`;
  },
  personen() {
    const q = suche.toLowerCase(), l = personen.filter(p => `${p.name} ${p.klasse}`.toLowerCase().includes(q));
    return (neueCodes.length ? `<div class="hinweis"><b>Neue Codes. Sie sind nur jetzt sichtbar.</b> Druck oder kopiere sie und gib sie weiter.
        ${neueCodes.map(c => `<div class="row" style="margin:6px 0 0"><span>${esc(c.name)} (${esc(c.klasse)})</span><b style="letter-spacing:.1em">${esc(c.code)}</b></div>`).join("")}
        <div class="akt" style="margin-top:12px"><button class="btn klein" id="c-kop">Liste kopieren</button><button class="btn klein ghost" id="c-weg">Erledigt, ausblenden</button></div></div>` : "") +
      `<div class="card kein-druck"><h2>Personen hinzufügen</h2><form id="f-pers" novalidate><label for="pl">Eine Person pro Zeile: Name; Klasse</label>
        <textarea id="pl" rows="4" placeholder="Max Mustermann; 7a&#10;Erika Beispiel; MSS 1"></textarea><button class="btn">Hinzufügen und Codes erzeugen</button><p class="fehler" id="e-pers" role="alert"></p></form></div>
      <div class="card kein-druck"><h2>${personen.length} Personen</h2><input id="suche" type="search" placeholder="Name oder Klasse suchen" aria-label="Personen suchen" value="${esc(suche)}">
        <div>${l.map(p => `<div class="pz" style="grid-template-columns:minmax(0,1fr) auto"><div><b>${esc(p.name)}</b> (${esc(p.klasse)})${p.ich ? ' <span class="st">Du</span>' : ""}</div>
        ${p.ich ? "<span>Admin</span>" : `<div class="akt"><select data-rolle="${p.id}" aria-label="Rolle von ${esc(p.name)}">${[["schueler", "Schüler"], ["team", "Team"], ["admin", "Admin"]].map(([r, t]) => `<option value="${r}" ${r === p.rolle ? "selected" : ""}>${t}</option>`).join("")}</select>
          <button class="btn klein ghost" data-neu="${p.id}">Neuer Code</button><button class="btn klein ghost" data-pweg="${p.id}">Entfernen</button></div>`}</div>`).join("") || '<p class="klein-text">Niemand gefunden.</p>'}</div></div>`;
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
    ${offen.length ? `<div class="card pause"><div class="ph2"><span>Noch nicht abgeholt</span></div>${offen.map(b => bestellung(b, st(b, "nicht_abgeholt", "Als nicht abgeholt eintragen"))).join("")}</div>` : ""}`;
}

function zeichne() {
  $("reiter").innerHTML = REITER.map(([k, t]) => { const n = k === "packen" ? best.filter(b => b.status === "neu").length : 0; return `<button class="chip" data-r="${k}" aria-pressed="${k === reiter}">${t}${n ? ` (${n})` : ""}</button>`; }).join("");
  $("main").innerHTML = ANSICHT[reiter]();
}

/* ---------- Bedienung ---------- */
$("reiter").addEventListener("click", e => {
  const r = e.target.closest("[data-r]")?.dataset.r; if (!r) return;
  reiter = r; bearbeiten = null; history.replaceState(null, "", `#${r}`); zeichne(); scrollTo(0, 0);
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
  else if (d.bearb) { bearbeiten = produkt(d.bearb); zeichne(); scrollTo(0, 0); $("p-n").focus(); }
  else if (t.id === "p-ab") { bearbeiten = null; zeichne(); }
  else if (d.weg) { if (await frage(`„${produkt(d.weg).name}“ aus dem Sortiment löschen?`, "Löschen")) aktion(t, () => ruf("produkt_loeschen", { p_id: d.weg }), "Gelöscht."); }
  else if (d.szu) aktion(t, () => ruf("schliessung_loeschen", { p_id: d.szu }), "Entfernt.");
  else if (d.neu) { const p = person(d.neu); if (await frage(`Neuen Code für ${p.name} erzeugen? Der alte gilt dann nicht mehr.`, "Neuen Code erzeugen")) aktion(t, async () => { neueCodes = [{ ...p, code: await ruf("code_neu", { p_id: p.id }) }, ...neueCodes]; }).then(() => scrollTo(0, 0)); }
  else if (d.pweg) { if (await frage(`${person(d.pweg).name} entfernen?`, "Entfernen")) aktion(t, () => ruf("person_loeschen", { p_id: d.pweg }), "Entfernt."); }
  else if (t.id === "c-weg") { neueCodes = []; zeichne(); }
  else if (t.id === "c-kop") kopiere(neueCodes.map(c => `${c.name}; ${c.klasse}; ${c.code}`).join("\n"));
});
$("main").addEventListener("change", async e => {
  const id = e.target.dataset.rolle; if (!id) return;
  const name = personen.find(p => p.id === id).name, rolle = e.target.value;
  if (rolle === "admin" && !await frage(`${name} zum Admin machen? Admins können alles ändern.`, "Zum Admin machen")) return zeichne();
  aktion(e.target, () => ruf("rolle", { p_id: id, p_rolle: rolle }), `Rolle von ${name} geändert.`).then(ok => ok || zeichne());
});
$("main").addEventListener("input", e => {
  if (e.target.id !== "suche") return;
  suche = e.target.value; const pos = e.target.selectionStart; zeichne(); $("suche").focus(); $("suche").setSelectionRange(pos, pos);
});
$("main").addEventListener("submit", e => {
  e.preventDefault();
  const v = id => $(id).value.trim(), fehler = (id, t) => { $(id).textContent = t; };
  if (e.target.id === "f-produkt") {
    const euro = v("p-c").replace(",", "."), cent = /^\d{1,2}(\.\d{1,2})?$/.test(euro) ? Math.round(euro * 100) : 0, bild = v("p-b");
    if (!v("p-n") || !cent) return fehler("e-produkt", "Bitte Name und Preis eintragen, zum Beispiel 1,50.");
    if (bild && !/^[A-Za-z0-9._-]+$/.test(bild)) return fehler("e-produkt", "Der Dateiname darf nur Buchstaben ohne Umlaute, Zahlen, Punkt und Striche enthalten.");
    const id = bearbeiten?.id ?? `${v("p-n").toLowerCase().replace(/ä/g, "ae").replace(/ö/g, "oe").replace(/ü/g, "ue").replace(/ß/g, "ss").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "artikel"}-${Date.now().toString(36)}`;
    const p_produkt = { id, name: v("p-n"), cent, kategorie: v("p-k"), bild: bild && `bilder/${bild}`, aktion: $("p-a").checked };
    aktion(e.submitter, async () => { await ruf("produkt_speichern", { p_produkt }); bearbeiten = null; }, "Gespeichert.");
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
    const p_liste = [], schlecht = [];
    for (const z of v("pl").split("\n").map(x => x.trim()).filter(Boolean)) {
      const [name, k] = z.split(/[;\t]/).map(x => x?.trim().replace(/\s+/g, " ")), klasse = CONFIG.KLASSEN.find(x => x.toLowerCase() === k?.toLowerCase());
      name && name.length <= 60 && klasse ? p_liste.push({ name, klasse }) : schlecht.push(z);
    }
    if (schlecht.length || !p_liste.length) return fehler("e-pers", schlecht.length ? `Bitte prüfen: „${schlecht[0]}“. Format ist Name; Klasse, erlaubt sind ${CONFIG.KLASSEN.join(", ")}.` : "Bitte mindestens eine Person eintragen.");
    let r;
    aktion(e.submitter, async () => { r = await ruf("personen_anlegen", { p_liste }); neueCodes = [...r.neu, ...neueCodes]; })
      .then(ok => { if (ok) { scrollTo(0, 0); meldung(`${r.neu.length} hinzugefügt${r.doppelt ? `, ${r.doppelt} gab es schon` : ""}.`); } });
  }
});
$("logout").onclick = abmelden;

/* ---------- Start ---------- */
kopf();
const raus = t => { $("reiter").innerHTML = ""; $("main").innerHTML = `<div class="card login"><h2>${t}</h2><a class="btn" style="text-decoration:none;display:inline-block" href="index.html">Zum Shop</a></div>`; };
async function los() {
  if (!ich) return raus("Bitte melde dich zuerst im Shop an.");
  if (ich.rolle === "schueler") return raus("Dieser Bereich ist nur für das Team.");
  try { await laden(); zeichne(); }
  catch (e) {
    if (!e.code) console.error(e);
    if (e.code === "P0401" || e.code === "P0403") { sitzung.setzen(null); kopf(); return raus("Bitte melde dich neu an."); }
    return raus(e.code ? esc(e.message) : "Der Teambereich konnte nicht geladen werden.");
  }
  // Alle 20 Sekunden nachsehen, aber niemandem das Formular unter den Fingern neu zeichnen
  setInterval(async () => {
    if (document.hidden || !["packen", "ausgabe"].includes(reiter)) return;
    try { await laden(); zeichne(); } catch { $("stand").textContent = "Keine Verbindung, versuche es weiter …"; }
  }, 20000);
}
los();

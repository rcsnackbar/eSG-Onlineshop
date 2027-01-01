/* Testbetrieb: dieselben Funktionen wie in der Datenbank, aber nur im Browser gespeichert.
   Nicht für echte Bestellungen. Codes stehen hier im Klartext, es sind nur Testkonten, die im echten Shop nicht gelten. */
import { CONFIG } from "./config.js";
import { ALLERGENE, SORTIMENT, stuecke } from "./sortiment.js";
import { abholfenster, faelltAus, festeSchliessungen, jetztLokal, plusTage } from "./kalender.js";
import { Fehler } from "./daten.js";

const ORT = "rc-snackbar-testdaten-v10";
const norm = s => String(s ?? "").trim().replace(/\s+/g, " ").toLowerCase();
const zufall = (zeichen, n) => Array.from(crypto.getRandomValues(new Uint32Array(n)), x => zeichen[x % zeichen.length]).join("");
const codeRein = s => String(s ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
const neuerCode = () => zufall("abcdefghjkmnpqrstuvwxyz23456789", 10).replace(/^.{5}/, "$&-");
const nr = () => crypto.randomUUID();

const leer = () => ({
  produkte: SORTIMENT.map(p => ({ ...p })),
  schliessungen: festeSchliessungen().map(s => ({ id: nr(), ...s })),
  personen: [["Admin", "Riegel-Pause-Blau-58", "admin"], ["Verwaltung", "2000", "team"], ["Vorstand", "3000", "vorstand"]]
    .map(([name, code, rolle]) => ({ id: nr(), name, code, rolle })),
  sitzungen: {},   // Token → {person} für das Team, {name, klasse} für Schüler
  bestellungen: [],
  // Nur ein Beispiel, damit man im Testbetrieb sieht, wie es aussieht
  tipp: { produkt: "skittles-sour", cent: 80, text: "Beispiel: diese Woche 20 Cent günstiger.", bis: plusTage(jetztLokal().slice(0, 10), 14) },
  verlauf: [],     // {id, wann, wer, art, produkt, name, vorher, nachher}
  wuensche: [],    // {id, text, frei, von, stimmen: [wer]}
});
let speicher = null;
function laden() {
  try { speicher = JSON.parse(localStorage.getItem(ORT)) || speicher; } catch { /* privater Modus */ }
  return speicher ??= leer();
}
const sichern = () => { try { localStorage.setItem(ORT, JSON.stringify(speicher)); } catch { /* privater Modus */ } };

function person(d, token, rollen = TEAM) {
  const p = d.personen.find(x => x.id === d.sitzungen[token]?.person);
  if (!p) throw new Fehler("Bitte melde dich neu an.", "P0401");
  if (!rollen.includes(p.rolle)) throw new Fehler("Dafür fehlt dir die Berechtigung.", "P0403");
  return p;
}
function gast(d, token) {
  const s = d.sitzungen[token];
  if (!s?.name) throw new Fehler("Bitte melde dich neu an.", "P0401");
  return s;
}
const TEAM = ["team", "vorstand", "admin"], ADMIN = ["admin"], ALLES = ["vorstand", "admin"];   // der Vorstand sieht alles
function anderePerson(d, token, id) {
  if (person(d, token, ADMIN).id === id) throw new Fehler("Das geht nicht mit dem eigenen Konto.", "P0001");
  return d.personen.find(p => p.id === id);
}
const aussen = (d, { token, ...b }) => ({
  ...b,
  stornierbar: b.status === "neu" && jetztLokal() < b.schluss,
  entfaellt: ["neu", "gepackt"].includes(b.status) && !!faelltAus(b.datum, b.pause, d.schliessungen),
});
const heute = () => jetztLokal().slice(0, 10);
const tipp = d => d.tipp && d.tipp.bis >= heute() ? d.tipp : null;
const preis = (d, p) => Math.min(p.cent, p.aktion && p.aktion_cent || p.cent, tipp(d)?.produkt === p.id && tipp(d).cent || p.cent);
const pausiert = d => d.pause && (!d.pause.bis || d.pause.bis >= heute()) ? d.pause : null;
/* Vergleichspreis: normaler Preis, bei Tüten die Summe der einzelnen Artikel */
const statt = (d, p) => p.inhalt ? p.inhalt.reduce((s, id) => s + preis(d, d.produkte.find(x => x.id === id)), 0) : p.cent;
/* Freie Plätze in einer Pause, null = keine Grenze */
const grenze = d => d.max_pause === undefined ? CONFIG.MAX_PAUSE : d.max_pause;
const frei = (d, z) => grenze(d) && Math.max(0, grenze(d) - d.bestellungen.filter(b => b.datum === z.datum && b.pause === z.pause && b.status !== "storniert").length);
const wer = s => `${norm(s.name)}|${norm(s.klasse)}`;
function nichtAbgeholt(d) {
  const g = {}, { ab, zeitraum, tage } = CONFIG.SPERRE;
  for (const b of d.bestellungen)
    if (b.status === "nicht_abgeholt" && !b.erlassen && b.datum >= plusTage(heute(), -zeitraum) && !faelltAus(b.datum, b.pause, d.schliessungen)) (g[wer(b)] ??= []).push(b);
  return Object.values(g).map(l => {
    const bis = plusTage(l.map(b => b.datum).sort().at(-1), tage);
    return { name: l[0].name, klasse: l[0].klasse, anzahl: l.length, bis: l.length >= ab && bis >= heute() ? bis : null };
  }).sort((a, b) => (b.bis ?? "").localeCompare(a.bis ?? "") || b.anzahl - a.anzahl);
}
const gesperrtBis = (d, s) => nichtAbgeholt(d).find(x => wer(x) === wer(s))?.bis ?? null;
function wunschText(d, text, id = null) {
  const t = String(text ?? "").trim().replace(/\s+/g, " ");
  if (t.length < 2 || t.length > 60) throw new Fehler("Bitte schreib in höchstens 60 Zeichen, was du dir wünschst.", "P0001");
  if (d.wuensche.some(w => norm(w.text) === norm(t) && w.id !== id)) throw new Fehler("Diesen Wunsch gibt es schon.", "P0001");
  return t;
}
const nachStimmen = (a, b) => b.stimmen - a.stimmen || a.text.localeCompare(b.text, "de");
const abmelden = (d, id) => { for (const t in d.sitzungen) if (d.sitzungen[t].person === id) delete d.sitzungen[t]; };

/* Änderungsverlauf wie shop.protokoll() in der Datenbank */
const FELDER = ["name", "cent", "kategorie", "bild", "aktion", "aktion_cent", "ab", "inhalt", "angaben"];
const gleich = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
function protokoll(d, wer, vor, nach) {
  const anders = vor && nach ? FELDER.filter(f => !gleich(vor[f], nach[f])) : null;
  if (anders && !anders.length) return;
  const nur = p => Object.fromEntries(anders.map(f => [f, p[f] ?? null]));
  d.verlauf.unshift({ id: (d.verlauf[0]?.id ?? 0) + 1, wann: jetztLokal(), wer, art: !vor ? "neu" : !nach ? "geloescht" : "geaendert", produkt: (nach ?? vor).id, name: (nach ?? vor).name,
    vorher: anders ? nur(vor) : vor && { ...vor }, nachher: anders && nur(nach) });
  d.verlauf.length = Math.min(d.verlauf.length, 50);
}
/* Führt eine Änderung an einem Artikel aus und schreibt sie in den Verlauf */
function mitProtokoll(d, wer, id, tu) {
  const suche = () => d.produkte.find(p => p.id === id), vor = suche() && structuredClone(suche());
  tu(); protokoll(d, wer, vor, suche());
}

/* Was ohne Anmeldung sichtbar ist (intern = false), wie shop.startdaten() */
function startdaten(d, intern) {
  const tag = heute(), fenster = abholfenster(jetztLokal(), d.schliessungen);
  return {
    produkte: d.produkte.map(p => ({ ...p, cent: preis(d, p), normal: statt(d, p), basis: p.cent, bestand: intern || p.bestand <= 3 ? p.bestand : null })),
    pause: pausiert(d), tipp: tipp(d), ...(intern ? { max_pause: grenze(d), gesichert_am: d.gesichert_am } : {}),
    fenster: { ...fenster, zeiten: fenster.zeiten.map(z => ({ ...z, voll: frei(d, z) === 0 })) },
    schliessungen: d.schliessungen.filter(s => s.bis >= tag && s.von <= plusTage(tag, 366)).sort((a, b) => a.von.localeCompare(b.von)),
  };
}

const FUNKTIONEN = {
  start: d => startdaten(d, false),
  team_start(d, a) { person(d, a.p_token, TEAM); return startdaten(d, true); },
  anmelden(d, a) {
    const name = a.p_name.trim().replace(/\s+/g, " "), klasse = a.p_klasse.trim();
    if (!/\S \S/.test(name) || name.length > 60) return { fehler: "Bitte gib deinen Vor- und Nachnamen ein." };
    if (!klasse) return { fehler: "Bitte wähle deine Klasse." };
    const token = nr();
    d.sitzungen[token] = { name, klasse };
    return { token, name, klasse };
  },
  team_anmelden(d, a) {
    const p = d.personen.find(x => norm(x.name) === norm(a.p_name) && codeRein(x.code) === codeRein(a.p_code));
    if (!p) return { fehler: "Name oder Code stimmen nicht." };
    const token = nr();
    d.sitzungen[token] = { person: p.id };
    return { token, name: p.name, rolle: p.rolle, merken: !!a.p_merken };
  },
  abmelden(d, a) { delete d.sitzungen[a.p_token]; },
  bestellen(d, a) {
    const p = gast(d, a.p_token), da = d.bestellungen.find(b => b.id === a.p_id);
    if (da) return aussen(d, da);
    if (pausiert(d)) throw new Fehler("Die eSG hat gerade geschlossen. Zurzeit kannst du nichts bestellen.", "P0001");
    const sperre = gesperrtBis(d, p);
    if (sperre) throw new Fehler(`Du hast mehrere Bestellungen nicht abgeholt und kannst bis zum ${sperre.slice(8)}.${sperre.slice(5, 7)}. nichts bestellen. Sprich das Team an, wenn das nicht stimmt.`, "P0001");
    const positionen = a.p_positionen.map(x => {
      const pr = d.produkte.find(y => y.id === x.id && y.verfuegbar), teile = pr?.inhalt?.map(id => d.produkte.find(y => y.id === id));
      if (!pr || teile?.some(t => !t.verfuegbar)) throw new Fehler("Ein Artikel ist gerade nicht mehr verfügbar. Bitte prüfe deinen Warenkorb.", "P0001");
      return { id: pr.id, name: pr.name, menge: x.menge, cent: preis(d, pr), ...(teile && { inhalt: teile.map(t => ({ id: t.id, name: t.name })) }) };
    });
    const brauche = {};
    for (const x of stuecke(positionen)) brauche[x.id] = (brauche[x.id] || 0) + x.menge;
    for (const id in brauche) {
      const pr = d.produkte.find(y => y.id === id), rest = pr.bestand == null ? Infinity : pr.bestand;
      if (rest < brauche[id]) throw new Fehler(rest > 3 ? `So viel ${pr.name} ist nicht mehr da. Nimm bitte weniger.` : `${rest ? `Von ${pr.name} ist nur noch ${rest} da.` : `${pr.name} ist gerade ausverkauft.`} Dein Warenkorb wurde angepasst, bitte prüfe ihn.`, "P0001");
    }
    const summe_cent = positionen.reduce((s, x) => s + x.menge * x.cent, 0);
    if (summe_cent !== a.p_summe) throw new Fehler("Ein Preis hat sich geändert. Bitte prüfe deinen Warenkorb.", "P0001");
    if (summe_cent < CONFIG.MIN_CENT) throw new Fehler("Der Mindestbestellwert ist nicht erreicht.", "P0001");
    if (summe_cent > CONFIG.MAX_CENT) throw new Fehler("Der Höchstbestellwert ist überschritten.", "P0001");
    if (d.bestellungen.filter(b => norm(b.name) === norm(p.name) && norm(b.klasse) === norm(p.klasse) && b.status === "neu").length >= 5) throw new Fehler("Unter diesem Namen gibt es schon 5 offene Bestellungen.", "P0001");
    const f = abholfenster(jetztLokal(), d.schliessungen);
    if (!f.zeiten.some(z => z.datum === a.p_datum && z.pause === a.p_pause)) throw new Fehler("Diese Abholzeit ist nicht mehr wählbar. Bitte such dir eine neue aus.", "P0409");
    const spaeter = stuecke(positionen).map(x => d.produkte.find(y => y.id === x.id)).find(x => x.ab > a.p_datum);
    if (spaeter) throw new Fehler(`${spaeter.name} gibt es erst ab dem ${spaeter.ab.slice(8)}.${spaeter.ab.slice(5, 7)}. Bitte wähle eine spätere Pause.`, "P0001");
    if (frei(d, { datum: a.p_datum, pause: a.p_pause }) === 0) throw new Fehler("Diese Pause ist inzwischen voll. Bitte wähle eine andere.", "P0409");
    const b = {
      id: a.p_id, token: a.p_token, name: p.name, klasse: p.klasse,
      datum: a.p_datum, pause: a.p_pause, schluss: f.schluss, positionen, summe_cent, geschenk: a.p_geschenk, status: "neu", erstellt: new Date().toISOString(),
    };
    d.bestellungen.push(b);
    return aussen(d, b);
  },
  meine(d, a) {
    const s = gast(d, a.p_token);
    return { gesperrt_bis: gesperrtBis(d, s), bestellungen: d.bestellungen.filter(b => b.token === a.p_token).reverse().slice(0, 10).map(b => aussen(d, b)) };
  },
  wuensche(d, a) {
    const ich = wer(gast(d, a.p_token));
    return d.wuensche.filter(w => w.frei || w.von === ich)
      .map(w => ({ id: w.id, text: w.text, frei: w.frei, stimmen: w.stimmen.length, meine: w.stimmen.includes(ich) }))
      .sort((x, y) => y.frei - x.frei || nachStimmen(x, y));
  },
  wunsch(d, a) {
    const ich = wer(gast(d, a.p_token)), text = wunschText(d, a.p_text);
    if (d.wuensche.filter(w => w.von === ich && !w.frei).length >= 3) throw new Fehler("Du hast schon 3 Wünsche eingereicht. Warte, bis das Team sie angesehen hat.", "P0001");
    d.wuensche.push({ id: nr(), text, frei: false, von: ich, stimmen: [ich] });
  },
  stimme(d, a) {
    const ich = wer(gast(d, a.p_token)), w = d.wuensche.find(x => x.id === a.p_id && x.frei);
    if (w) w.stimmen = [...w.stimmen.filter(x => x !== ich), ...(a.p_an ? [ich] : [])];
  },
  stornieren(d, a) {
    gast(d, a.p_token);
    const b = d.bestellungen.find(x => x.id === a.p_id && x.token === a.p_token);
    if (!b || !aussen(d, b).stornierbar) throw new Fehler("Die Bestellung lässt sich nicht mehr stornieren.", "P0001");
    b.status = "storniert";
  },
  team(d, a) {
    person(d, a.p_token, TEAM);
    const ab = plusTage(jetztLokal().slice(0, 10), -14);
    return d.bestellungen.filter(b => b.status !== "storniert" && (["neu", "gepackt"].includes(b.status) || b.datum >= ab))
      .sort((x, y) => x.datum.localeCompare(y.datum) || x.pause - y.pause).map(b => aussen(d, b));
  },
  status(d, a) {
    person(d, a.p_token, TEAM);
    const b = d.bestellungen.find(x => x.id === a.p_id);
    if (!b || b.status === "storniert") throw new Fehler("Diese Bestellung wurde storniert.", "P0001");
    b.status = a.p_status;
  },
  pause(d, a) { person(d, a.p_token, TEAM); d.pause = a.p_an ? { text: a.p_text.trim(), bis: a.p_bis } : null; },
  sicherung(d, a) {
    person(d, a.p_token, ADMIN); d.gesichert_am = heute();
    return { art: "rc-snackbar-sicherung", testbetrieb: true, stand: jetztLokal(), produkte: d.produkte };
  },
  grenze(d, a) { person(d, a.p_token, TEAM); d.max_pause = a.p_max; },
  bestand(d, a) {
    person(d, a.p_token, TEAM);
    for (const x of a.p_werte) { const p = d.produkte.find(y => y.id === x.id); if (p) p.bestand = x.bestand; }
  },
  angaben(d, a) {
    const ich = person(d, a.p_token, TEAM), n = a.p_angaben;
    if (n && ![...n.allergene, ...n.spuren].every(x => ALLERGENE.includes(x))) throw new Fehler("Ungültige Angaben.", "P0001");
    mitProtokoll(d, ich.name, a.p_id, () => { d.produkte.find(p => p.id === a.p_id).angaben = n && { ...n, am: heute() }; });
  },
  nicht_abgeholt(d, a) { person(d, a.p_token, TEAM); return nichtAbgeholt(d); },
  erlassen(d, a) {
    person(d, a.p_token, TEAM);
    for (const b of d.bestellungen) if (b.status === "nicht_abgeholt" && wer(b) === wer({ name: a.p_name, klasse: a.p_klasse })) b.erlassen = true;
  },
  team_wuensche(d, a) {
    person(d, a.p_token, TEAM);
    return d.wuensche.map(w => ({ id: w.id, text: w.text, frei: w.frei, stimmen: w.stimmen.length })).sort((x, y) => x.frei - y.frei || nachStimmen(x, y));
  },
  wunsch_frei(d, a) {
    person(d, a.p_token, TEAM);
    const text = wunschText(d, a.p_text, a.p_id), w = d.wuensche.find(x => x.id === a.p_id);
    if (w) Object.assign(w, { text, frei: true });
    else if (!a.p_id) d.wuensche.push({ id: nr(), text, frei: true, von: null, stimmen: [] });
  },
  wunsch_loeschen(d, a) { person(d, a.p_token, TEAM); d.wuensche = d.wuensche.filter(w => w.id !== a.p_id); },
  tipp(d, a) {
    person(d, a.p_token, TEAM);
    if (a.p_cent && a.p_cent >= d.produkte.find(p => p.id === a.p_produkt).cent) throw new Fehler("Der Angebotspreis muss unter dem normalen Preis liegen.", "P0001");
    d.tipp = a.p_produkt ? { produkt: a.p_produkt, cent: a.p_cent, text: a.p_text.trim(), bis: a.p_bis } : null;
  },
  auswertung(d, a) {
    person(d, a.p_token, ALLES);
    return d.bestellungen.filter(b => ["abgeholt", "nicht_abgeholt"].includes(b.status) && b.datum >= a.p_von)
      .map(({ datum, pause, status, positionen, summe_cent }) => ({ datum, pause, status, positionen, summe_cent }));
  },
  verfuegbar(d, a) { person(d, a.p_token, TEAM); d.produkte.find(p => p.id === a.p_id).verfuegbar = a.p_verfuegbar; },
  produkt_speichern(d, a) {
    const ich = person(d, a.p_token, TEAM), da = d.produkte.find(p => p.id === a.p_produkt.id);
    mitProtokoll(d, ich.name, a.p_produkt.id, () => { da ? Object.assign(da, a.p_produkt) : d.produkte.push({ verfuegbar: true, bestand: null, angaben: null, inhalt: null, ...a.p_produkt }); });
  },
  produkt_loeschen(d, a) {
    const ich = person(d, a.p_token, TEAM), t = d.produkte.find(p => p.inhalt?.includes(a.p_id));
    if (t) throw new Fehler(`Der Artikel steckt in der Snack-Tüte „${t.name}“. Ändere oder lösche zuerst die Tüte.`, "P0001");
    if (d.tipp?.produkt === a.p_id) d.tipp = null;
    mitProtokoll(d, ich.name, a.p_id, () => { d.produkte = d.produkte.filter(p => p.id !== a.p_id); });
  },
  verlauf(d, a) {
    person(d, a.p_token, TEAM);
    return d.verlauf.map(v => ({ ...v, vorher: v.vorher && { ...v.vorher, ...("bild" in v.vorher && { bild: true }) } }));
  },
  zurueck(d, a) {
    const ich = person(d, a.p_token, TEAM), v = d.verlauf.find(x => x.id === a.p_id), p = d.produkte.find(x => x.id === v?.produkt);
    if (!v || v.art === "neu") throw new Fehler("Das lässt sich nicht zurücknehmen.", "P0001");
    if (v.art === "geloescht" && p) throw new Fehler("Diesen Artikel gibt es schon wieder.", "P0001");
    if (v.art === "geaendert" && !p) throw new Fehler("Diesen Artikel gibt es nicht mehr.", "P0001");
    if (p && Object.keys(v.nachher).some(f => !gleich(p[f], v.nachher[f]))) throw new Fehler("Das wurde seitdem noch einmal geändert. Nimm zuerst die neuere Änderung zurück.", "P0001");
    const r = { ...p, ...v.vorher };
    if (r.aktion_cent && r.aktion_cent >= r.cent) throw new Fehler("Der Aktionspreis läge dann über dem normalen Preis. Ändere zuerst die Aktion.", "P0001");
    if (r.inhalt?.some(id => !d.produkte.some(x => x.id === id))) throw new Fehler("Ein Artikel aus dieser Tüte fehlt im Sortiment.", "P0001");
    mitProtokoll(d, ich.name, r.id, () => { p ? Object.assign(p, r) : d.produkte.push(r); });
  },
  personen(d, a) {
    const ich = person(d, a.p_token, ALLES);
    return d.personen.map(({ id, name, rolle }) => ({ id, name, rolle, ich: id === ich.id }))
      .sort((x, y) => x.name.localeCompare(y.name, "de"));
  },
  person_anlegen(d, a) {
    person(d, a.p_token, ADMIN);
    const name = a.p_name.trim().replace(/\s+/g, " "), code = neuerCode();
    if (d.personen.some(p => norm(p.name) === norm(name))) throw new Fehler("Diesen Namen gibt es im Team schon.", "P0001");
    d.personen.push({ id: nr(), name, code, rolle: "team" });
    return code;
  },
  code_neu(d, a) { const p = anderePerson(d, a.p_token, a.p_id); abmelden(d, p.id); return p.code = neuerCode(); },
  rolle(d, a) { const p = anderePerson(d, a.p_token, a.p_id); p.rolle = a.p_rolle; abmelden(d, p.id); },
  person_loeschen(d, a) { const p = anderePerson(d, a.p_token, a.p_id); abmelden(d, p.id); d.personen = d.personen.filter(x => x !== p); },
  schliessung_anlegen(d, a) {
    person(d, a.p_token, ADMIN);
    const s = { id: nr(), von: a.p_von, bis: a.p_bis, name: a.p_name, art: "eigen", pausen: a.p_pausen?.length ? a.p_pausen : null };
    d.schliessungen.push(s);
    return d.bestellungen.filter(b => ["neu", "gepackt"].includes(b.status) && faelltAus(b.datum, b.pause, [s])).length;
  },
  schliessung_loeschen(d, a) { person(d, a.p_token, ADMIN); d.schliessungen = d.schliessungen.filter(s => s.id !== a.p_id || s.art !== "eigen"); },
};

export async function ruf(name, args) {
  const d = laden(), r = FUNKTIONEN[name](d, args);
  sichern();
  return r ?? null;
}

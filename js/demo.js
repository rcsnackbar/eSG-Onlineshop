/* Testbetrieb: dieselben Funktionen wie in der Datenbank, aber nur im Browser gespeichert.
   Nicht für echte Bestellungen. Codes stehen hier im Klartext, es sind nur Testkonten. */
import { CONFIG } from "./config.js";
import { SORTIMENT } from "./sortiment.js";
import { abholfenster, faelltAus, festeSchliessungen, jetztLokal, plusTage } from "./kalender.js";
import { Fehler } from "./daten.js";

const ORT = "rc-snackbar-testdaten-v2";
const norm = s => String(s ?? "").trim().replace(/\s+/g, " ").toLowerCase();
const zufall = (zeichen, n) => Array.from(crypto.getRandomValues(new Uint32Array(n)), x => zeichen[x % zeichen.length]).join("");
const nr = () => crypto.randomUUID();

const leer = () => ({
  produkte: SORTIMENT.map(p => ({ ...p })),
  schliessungen: festeSchliessungen().map(s => ({ id: nr(), ...s })),
  personen: [["Admin", "1000", "admin"], ["Verwaltung", "2000", "team"]]
    .map(([name, code, rolle]) => ({ id: nr(), name, code, rolle })),
  sitzungen: {},   // Token → {person} für das Team, {name, klasse} für Schüler
  bestellungen: [],
});
let speicher = null;
function laden() {
  try { speicher = JSON.parse(localStorage.getItem(ORT)) || speicher; } catch { /* privater Modus */ }
  return speicher ??= leer();
}
const sichern = () => { try { localStorage.setItem(ORT, JSON.stringify(speicher)); } catch { /* privater Modus */ } };

function person(d, token, rollen = ["team", "admin"]) {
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
const TEAM = ["team", "admin"], ADMIN = ["admin"];
function anderePerson(d, token, id) {
  if (person(d, token, ADMIN).id === id) throw new Fehler("Das geht nicht mit dem eigenen Konto.", "P0001");
  return d.personen.find(p => p.id === id);
}
const aussen = (d, { token, ...b }) => ({
  ...b,
  stornierbar: b.status === "neu" && jetztLokal() < b.schluss,
  entfaellt: ["neu", "gepackt"].includes(b.status) && !!faelltAus(b.datum, b.pause, d.schliessungen),
});
const abmelden = (d, id) => { for (const t in d.sitzungen) if (d.sitzungen[t].person === id) delete d.sitzungen[t]; };

const FUNKTIONEN = {
  start(d) {
    const heute = jetztLokal().slice(0, 10);
    return {
      produkte: d.produkte, fenster: abholfenster(jetztLokal(), d.schliessungen),
      schliessungen: d.schliessungen.filter(s => s.bis >= heute && s.von <= plusTage(heute, 366)).sort((a, b) => a.von.localeCompare(b.von)),
    };
  },
  anmelden(d, a) {
    const name = a.p_name.trim().replace(/\s+/g, " "), klasse = a.p_klasse.trim();
    if (!/\S \S/.test(name) || name.length > 60) return { fehler: "Bitte gib deinen Vor- und Nachnamen ein." };
    if (!klasse) return { fehler: "Bitte wähle deine Klasse." };
    const token = nr();
    d.sitzungen[token] = { name, klasse };
    return { token, name, klasse };
  },
  team_anmelden(d, a) {
    const p = d.personen.find(x => norm(x.name) === norm(a.p_name) && x.code === a.p_code.trim());
    if (!p) return { fehler: "Name oder Code stimmen nicht." };
    const token = nr();
    d.sitzungen[token] = { person: p.id };
    return { token, name: p.name, rolle: p.rolle };
  },
  abmelden(d, a) { delete d.sitzungen[a.p_token]; },
  bestellen(d, a) {
    const p = gast(d, a.p_token), da = d.bestellungen.find(b => b.id === a.p_id);
    if (da) return aussen(d, da);
    const positionen = a.p_positionen.map(x => {
      const pr = d.produkte.find(y => y.id === x.id && y.verfuegbar);
      if (!pr) throw new Fehler("Ein Artikel ist gerade nicht mehr verfügbar. Bitte prüfe deinen Warenkorb.", "P0001");
      return { id: pr.id, name: pr.name, menge: x.menge, cent: pr.cent };
    });
    const summe_cent = positionen.reduce((s, x) => s + x.menge * x.cent, 0);
    if (summe_cent !== a.p_summe) throw new Fehler("Ein Preis hat sich geändert. Bitte prüfe deinen Warenkorb.", "P0001");
    if (summe_cent < CONFIG.MIN_CENT) throw new Fehler("Der Mindestbestellwert ist nicht erreicht.", "P0001");
    if (summe_cent > CONFIG.MAX_CENT) throw new Fehler("Der Höchstbestellwert ist überschritten.", "P0001");
    if (d.bestellungen.filter(b => norm(b.name) === norm(p.name) && norm(b.klasse) === norm(p.klasse) && b.status === "neu").length >= 5) throw new Fehler("Unter diesem Namen gibt es schon 5 offene Bestellungen.", "P0001");
    const f = abholfenster(jetztLokal(), d.schliessungen);
    if (!f.zeiten.some(z => z.datum === a.p_datum && z.pause === a.p_pause)) throw new Fehler("Diese Abholzeit ist nicht mehr wählbar. Bitte such dir eine neue aus.", "P0409");
    const b = {
      id: a.p_id, code: zufall("ACDEFHJKMNPRTUVWXY34679", 4), token: a.p_token, name: p.name, klasse: p.klasse,
      datum: a.p_datum, pause: a.p_pause, schluss: f.schluss, positionen, summe_cent, status: "neu", erstellt: new Date().toISOString(),
    };
    d.bestellungen.push(b);
    return aussen(d, b);
  },
  meine(d, a) {
    gast(d, a.p_token);
    return d.bestellungen.filter(b => b.token === a.p_token).reverse().slice(0, 10).map(b => aussen(d, b));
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
  verfuegbar(d, a) { person(d, a.p_token, TEAM); d.produkte.find(p => p.id === a.p_id).verfuegbar = a.p_verfuegbar; },
  produkt_speichern(d, a) {
    person(d, a.p_token, ADMIN);
    const da = d.produkte.find(p => p.id === a.p_produkt.id);
    da ? Object.assign(da, a.p_produkt) : d.produkte.push({ verfuegbar: true, ...a.p_produkt });
  },
  produkt_loeschen(d, a) { person(d, a.p_token, ADMIN); d.produkte = d.produkte.filter(p => p.id !== a.p_id); },
  personen(d, a) {
    const ich = person(d, a.p_token, ADMIN);
    return d.personen.map(({ id, name, rolle }) => ({ id, name, rolle, ich: id === ich.id }))
      .sort((x, y) => x.name.localeCompare(y.name, "de"));
  },
  person_anlegen(d, a) {
    person(d, a.p_token, ADMIN);
    const name = a.p_name.trim().replace(/\s+/g, " "), code = zufall("0123456789", 5);
    if (d.personen.some(p => norm(p.name) === norm(name))) throw new Fehler("Diesen Namen gibt es im Team schon.", "P0001");
    d.personen.push({ id: nr(), name, code, rolle: "team" });
    return code;
  },
  code_neu(d, a) { const p = anderePerson(d, a.p_token, a.p_id); abmelden(d, p.id); return p.code = zufall("0123456789", 5); },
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

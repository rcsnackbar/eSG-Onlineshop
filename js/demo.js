/* Testbetrieb: dieselben Funktionen wie in der Datenbank, aber nur im Browser gespeichert.
   Nicht für echte Bestellungen. Codes stehen hier im Klartext, es sind nur Testkonten. */
import { CONFIG } from "./config.js";
import { SORTIMENT } from "./sortiment.js";
import { abholfenster, faelltAus, festeSchliessungen, jetztLokal, plusTage } from "./kalender.js";
import { Fehler } from "./daten.js";

const ORT = "rc-snackbar-testdaten-v1";
const norm = s => String(s ?? "").trim().replace(/\s+/g, " ").toLowerCase();
const zufall = (zeichen, n) => Array.from(crypto.getRandomValues(new Uint32Array(n)), x => zeichen[x % zeichen.length]).join("");
const nr = () => crypto.randomUUID();

const leer = () => ({
  produkte: SORTIMENT.map(p => ({ ...p })),
  schliessungen: festeSchliessungen().map(s => ({ id: nr(), ...s })),
  personen: [["Admin", "1000", "admin"], ["Verwaltung", "2000", "team"], ["Test", "3000", "schueler"]]
    .map(([name, code, rolle]) => ({ id: nr(), name, klasse: "Test", code, rolle })),
  sitzungen: {}, bestellungen: [],
});
let speicher = null;
function laden() {
  try { speicher = JSON.parse(localStorage.getItem(ORT)) || speicher; } catch { /* privater Modus */ }
  return speicher ??= leer();
}
const sichern = () => { try { localStorage.setItem(ORT, JSON.stringify(speicher)); } catch { /* privater Modus */ } };

function person(d, token, rollen = ["schueler", "team", "admin"]) {
  const p = d.personen.find(x => x.id === d.sitzungen[token]);
  if (!p) throw new Fehler("Bitte melde dich neu an.", "P0401");
  if (!rollen.includes(p.rolle)) throw new Fehler("Dafür fehlt dir die Berechtigung.", "P0403");
  return p;
}
const TEAM = ["team", "admin"], ADMIN = ["admin"];
function anderePerson(d, token, id) {
  if (person(d, token, ADMIN).id === id) throw new Fehler("Das geht nicht mit dem eigenen Konto.", "P0001");
  return d.personen.find(p => p.id === id);
}
const aussen = (d, { person_id, ...b }) => ({
  ...b,
  stornierbar: b.status === "neu" && jetztLokal() < b.schluss,
  entfaellt: ["neu", "gepackt"].includes(b.status) && !!faelltAus(b.datum, b.pause, d.schliessungen),
});
const abmelden = (d, id) => { for (const t in d.sitzungen) if (d.sitzungen[t] === id) delete d.sitzungen[t]; };

const FUNKTIONEN = {
  start(d) {
    const heute = jetztLokal().slice(0, 10);
    return {
      produkte: d.produkte, fenster: abholfenster(jetztLokal(), d.schliessungen),
      schliessungen: d.schliessungen.filter(s => s.bis >= heute && s.von <= plusTage(heute, 366)).sort((a, b) => a.von.localeCompare(b.von)),
    };
  },
  anmelden(d, a) {
    const p = d.personen.find(x => norm(x.name) === norm(a.p_name) && norm(x.klasse) === norm(a.p_klasse) && x.code === a.p_code.trim());
    if (!p) return { fehler: "Name, Klasse oder Code stimmen nicht." };
    const token = nr();
    d.sitzungen[token] = p.id;
    return { token, name: p.name, klasse: p.klasse, rolle: p.rolle };
  },
  abmelden(d, a) { delete d.sitzungen[a.p_token]; },
  bestellen(d, a) {
    const p = person(d, a.p_token), da = d.bestellungen.find(b => b.id === a.p_id);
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
    if (d.bestellungen.filter(b => b.person_id === p.id && b.status === "neu").length >= 5) throw new Fehler("Du hast schon 5 offene Bestellungen.", "P0001");
    const f = abholfenster(jetztLokal(), d.schliessungen);
    if (!f.zeiten.some(z => z.datum === a.p_datum && z.pause === a.p_pause)) throw new Fehler("Diese Abholzeit ist nicht mehr wählbar. Bitte such dir eine neue aus.", "P0409");
    const b = {
      id: a.p_id, code: zufall("ACDEFHJKMNPRTUVWXY34679", 4), person_id: p.id, name: p.name, klasse: p.klasse,
      datum: a.p_datum, pause: a.p_pause, schluss: f.schluss, positionen, summe_cent, status: "neu", erstellt: new Date().toISOString(),
    };
    d.bestellungen.push(b);
    return aussen(d, b);
  },
  meine(d, a) {
    const p = person(d, a.p_token);
    return d.bestellungen.filter(b => b.person_id === p.id).reverse().slice(0, 10).map(b => aussen(d, b));
  },
  stornieren(d, a) {
    const p = person(d, a.p_token), b = d.bestellungen.find(x => x.id === a.p_id && x.person_id === p.id);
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
    return d.personen.map(({ id, name, klasse, rolle }) => ({ id, name, klasse, rolle, ich: id === ich.id }))
      .sort((x, y) => x.klasse.localeCompare(y.klasse, "de", { numeric: true }) || x.name.localeCompare(y.name, "de"));
  },
  personen_anlegen(d, a) {
    person(d, a.p_token, ADMIN);
    const neu = []; let doppelt = 0;
    for (const { name, klasse } of a.p_liste) {
      if (d.personen.some(p => norm(p.name) === norm(name) && norm(p.klasse) === norm(klasse))) { doppelt++; continue; }
      const code = zufall("0123456789", 5);
      d.personen.push({ id: nr(), name, klasse, code, rolle: "schueler" });
      neu.push({ name, klasse, code });
    }
    return { neu, doppelt };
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

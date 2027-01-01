// Prüft supabase/schema.sql gegen eine leere lokale Postgres-Datenbank.
// Start: PGURL=postgres://… node --test   (ohne PGURL werden diese Tests übersprungen)
import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { abholfenster, festeSchliessungen, jetztLokal } from "../js/kalender.js";

const URL_ = process.env.PGURL, skip = !URL_ && "PGURL nicht gesetzt";
const roh = (...a) => execFileSync("psql", [URL_, "-XqAt", "-v", "ON_ERROR_STOP=1", ...a], { encoding: "utf8", stdio: "pipe" }).trim();
const sql = s => roh("-c", s);
const wert = x => x === null ? "null" : typeof x === "object" ? `'${JSON.stringify(x).replace(/'/g, "''")}'` : `'${String(x).replace(/'/g, "''")}'`;
// Aufruf wie von außen: als Rolle anon
const ruf = (f, ...a) => { const r = sql(`set role anon; select public.shop_${f}(${a.map(wert).join(",")})`); try { return JSON.parse(r); } catch { return r; } };
const scheitert = (fn, muster) => assert.throws(fn, e => { assert.match(String(e.stderr), muster); return true; });
const uuid = () => crypto.randomUUID();

test("Datenbank", { skip }, async t => {
  const leeren = () => sql(`drop schema if exists shop cascade; do $$ declare f regprocedure; begin
    for f in select p.oid::regprocedure from pg_proc p where proname like 'shop\\_%' loop execute 'drop function '||f; end loop;
    if not exists (select 1 from pg_roles where rolname='anon') then create role anon; create role authenticated; end if; end $$`);
  leeren();
  roh("-1", "-f", "supabase/schema.sql", "-f", "supabase/seed.sql");
  const code = sql("select shop.admin_anlegen('Ada Admin')");
  const admin = ruf("team_anmelden", " ada  ADMIN", code).token;
  const timCode = ruf("person_anlegen", admin, "Tim Team");
  const id = n => ruf("personen", admin).find(p => p.name === n).id;
  const sMia = ruf("anmelden", "  Mia   Muster ", "8b").token, sTim = ruf("team_anmelden", "Tim Team", timCode).token;

  await t.test("Abholfenster in SQL gleich wie in JavaScript", () => {
    const zeiten = [];
    for (let d = Date.UTC(2026, 11, 28); d < Date.UTC(2030, 4, 3); d += 29 * 36e5) zeiten.push(new Date(d).toISOString().slice(0, 16));
    for (const x of ["2027-01-18T14:00", "2027-01-18T13:59", "2027-01-20T10:35", "2027-01-21T10:34"]) zeiten.push(x);
    const eigen = [{ von: "2027-02-08", bis: "2027-02-09", name: "Fastnacht", pausen: null }, { von: "2027-02-22", bis: "2027-02-22", name: "Konferenz", pausen: [6] }];
    sql(eigen.map(s => `insert into shop.schliessungen(von,bis,name,pausen) values ('${s.von}','${s.bis}','${s.name}',${s.pausen ? "'{6}'" : "null"})`).join(";"));
    const db = JSON.parse(roh("-c", `select json_object_agg(z, (select coalesce(json_agg(concat_ws('|', to_char(schluss,'YYYY-MM-DD"T"HH24:MI'), datum, pause) order by datum, von),'[]')
      from shop.abholfenster(z::timestamp))) from unnest(array[${zeiten.map(z => `'${z}'`)}]) z`));
    const alle = [...festeSchliessungen(), ...eigen];
    for (const z of zeiten) {
      const f = abholfenster(z, alle);
      assert.deepEqual(db[z], f.zeiten.map(x => `${f.schluss}|${x.datum}|${x.pause}`), z);
    }
    sql("delete from shop.schliessungen where art='eigen'");
  });

  const start = ruf("start"), z = start.fenster.zeiten[0], pos = [{ id: "mm-peanut", menge: 2 }];
  await t.test("Startdaten", () => {
    assert.equal(start.produkte.length, 40);
    assert.equal(start.fenster.schluss, abholfenster(jetztLokal(), festeSchliessungen()).schluss);
  });
  await t.test("Vorstand sieht alles, ändert aber keine freien Tage und Zugänge", () => {
    const c = ruf("person_anlegen", admin, "Vera Vorstand"), i = id("Vera Vorstand");
    ruf("rolle", admin, i, "vorstand");
    const v = ruf("team_anmelden", "Vera Vorstand", c); assert.equal(v.rolle, "vorstand");
    for (const [f, ...a] of [["team"], ["team_start"], ["personen"], ["auswertung", "2020-01-01"]]) assert.ok(ruf(f, v.token, ...a), f);
    for (const [f, ...a] of [["person_anlegen", "Neu Neu"], ["code_neu", i], ["rolle", i, "admin"], ["person_loeschen", id("Tim Team")], ["schliessung_loeschen", uuid()]]) scheitert(() => ruf(f, v.token, ...a), /Berechtigung/);
    ruf("person_loeschen", admin, i);
  });
  await t.test("Tabellen und interne Funktionen sind von außen gesperrt", () => {
    for (const q of ["select * from shop.bestellungen", "select * from shop.personen", "select shop.admin_anlegen('x')"])
      scheitert(() => sql(`set role anon; ${q}`), /permission denied/);
  });
  await t.test("Bestellen, doppelt senden, prüfen", () => {
    const n = uuid(), b = ruf("bestellen", sMia, n, pos, z.datum, z.pause, 300);
    assert.equal(b.summe_cent, 300); assert.equal(b.id, n); assert.equal(b.stornierbar, true);
    assert.equal(ruf("bestellen", sMia, n, pos, z.datum, z.pause, 300).id, n);
    assert.equal(ruf("meine", sMia).bestellungen.length, 1);
    // Gleicher Name auf anderem Gerät: sieht nichts und kann nichts stornieren
    const fremd = ruf("anmelden", "Mia Muster", "8b").token;
    assert.equal(ruf("meine", fremd).bestellungen.length, 0);
    scheitert(() => ruf("stornieren", fremd, n), /nicht mehr/);
    scheitert(() => ruf("bestellen", fremd, n, pos, z.datum, z.pause, 300), /Ungültige/);
    scheitert(() => ruf("bestellen", sTim, uuid(), pos, z.datum, z.pause, 300), /neu an/);
    scheitert(() => ruf("bestellen", sMia, uuid(), pos, z.datum, z.pause, 100), /Preis/);
    scheitert(() => ruf("bestellen", sMia, uuid(), pos, "2026-12-25", 1, 300), /Abholzeit/);
    scheitert(() => ruf("bestellen", sMia, uuid(), [{ id: "mm-peanut", menge: -2 }], z.datum, z.pause, -300), /verfügbar/);
    scheitert(() => ruf("bestellen", sMia, uuid(), [{ id: "pickup-milk", menge: 1 }], z.datum, z.pause, 50), /Mindest/);
    scheitert(() => ruf("bestellen", sMia, uuid(), [{ id: "himbeeren-hell", menge: 7 }], z.datum, z.pause, 2450), /Höchst/);
    scheitert(() => ruf("bestellen", "falsch", uuid(), pos, z.datum, z.pause, 300), /neu an/);
    ruf("verfuegbar", sTim, "mm-peanut", false);
    scheitert(() => ruf("bestellen", sMia, uuid(), pos, z.datum, z.pause, 300), /verfügbar/);
    ruf("verfuegbar", sTim, "mm-peanut", true);
  });
  await t.test("Rollen", () => {
    scheitert(() => ruf("team", sMia), /neu an/);
    scheitert(() => ruf("personen", sMia), /neu an/);
    scheitert(() => ruf("personen", sTim), /Berechtigung/);
    scheitert(() => ruf("person_loeschen", admin, id("Ada Admin")), /eigenen Konto/);
    const b = ruf("team", sTim)[0];
    assert.equal(b.name, "Mia Muster");
    assert.equal(ruf("schliessung_anlegen", admin, z.datum, z.datum, "Studientag", null), 1);
    assert.equal(ruf("team", sTim)[0].entfaellt, true);
    assert.ok(!ruf("start").fenster.zeiten.some(x => x.datum === z.datum));
    ruf("status", sTim, b.id, "gepackt");
    scheitert(() => ruf("stornieren", sMia, b.id), /nicht mehr/);
    ruf("status", sTim, b.id, "neu"); ruf("stornieren", sMia, b.id);
    assert.equal(ruf("team", sTim).length, 0);
    scheitert(() => ruf("status", sTim, b.id, "gepackt"), /storniert/);
  });
  const artikel = n => ruf("start").produkte.find(p => p.id === n);
  const kaufe = (s, id, menge, summe) => ruf("bestellen", s, uuid(), [{ id, menge }], z.datum, z.pause, summe);
  await t.test("Snack-Tüte: Preisvorteil, Inhalt, Bestand der einzelnen Artikel", () => {
    ruf("schliessung_loeschen", admin, ruf("start").schliessungen.find(s => s.art === "eigen").id);
    assert.deepEqual([artikel("tuete-klassenarbeit").cent, artikel("tuete-klassenarbeit").normal], [300, 320]);
    ruf("bestand", sTim, [{ id: "dextro-cola", bestand: 3 }]);
    const b = kaufe(sMia, "tuete-klassenarbeit", 2, 600);
    assert.deepEqual(b.positionen[0].inhalt.map(x => x.id), ["dextro-cola", "studentenfutter", "corny-schoko-banane"]);
    // Der Bestand ändert sich nur von Hand. Tüte und einzelner Artikel zählen zusammen (3 + 1 von 3).
    assert.equal(artikel("dextro-cola").bestand, 3);
    scheitert(() => ruf("bestellen", sMia, uuid(), [{ id: "tuete-klassenarbeit", menge: 3 }, { id: "dextro-cola", menge: 1 }], z.datum, z.pause, 1050), /nur noch 3 da/);
    ruf("status", sTim, b.id, "gepackt");
    assert.equal(artikel("dextro-cola").bestand, 3);
    ruf("status", sTim, b.id, "neu");
    ruf("stornieren", sMia, b.id);
    ruf("bestand", sTim, [{ id: "dextro-cola", bestand: 0 }]);
    scheitert(() => kaufe(sMia, "tuete-klassenarbeit", 1, 300), /ausverkauft/);
    ruf("bestand", sTim, [{ id: "dextro-cola", bestand: null }]);
    ruf("verfuegbar", sTim, "dextro-cola", false);
    scheitert(() => kaufe(sMia, "tuete-klassenarbeit", 1, 300), /nicht mehr verfügbar/);
    ruf("verfuegbar", sTim, "dextro-cola", true);
    scheitert(() => ruf("produkt_loeschen", admin, "dextro-cola"), /steckt in der Snack-Tüte/);
    const neu = { id: "t-neu", name: "Test", cent: 100, kategorie: "Snack-Tüten", inhalt: ["tuete-riegel", "mm-peanut"] };
    scheitert(() => ruf("produkt_speichern", admin, neu), /einzelne Artikel/);
    ruf("produkt_speichern", admin, { ...neu, inhalt: ["pickup-milk", "mm-peanut"] }); assert.equal(artikel("t-neu").normal, 200);
    ruf("produkt_loeschen", admin, "t-neu");
  });
  await t.test("Snack der Woche gilt als Preis und läuft ab", () => {
    scheitert(() => ruf("tipp", sMia, "mm-peanut", 120, "", "2099-01-01"), /neu an/);
    scheitert(() => ruf("tipp", admin, "mm-peanut", 150, "", "2099-01-01"), /unter dem normalen/);
    ruf("tipp", admin, "mm-peanut", 120, " Neu! ", "2099-01-01");
    assert.deepEqual([artikel("mm-peanut").cent, artikel("mm-peanut").basis, ruf("start").tipp.text], [120, 150, "Neu!"]);
    scheitert(() => kaufe(sMia, "mm-peanut", 1, 150), /Preis/);
    ruf("stornieren", sMia, kaufe(sMia, "mm-peanut", 1, 120).id);
    ruf("tipp", admin, "mm-peanut", 120, "", "2020-01-01");
    assert.equal(artikel("mm-peanut").cent, 150); assert.equal(ruf("start").tipp, null);
    ruf("tipp", admin, null, null, "", null);
  });
  await t.test("Aktionspreis, Foto, Rechte fürs Team", () => {
    const p = { id: "keks", name: "Keks", cent: 200, kategorie: "Süßes", aktion: true, aktion_cent: 150, bild: "data:image/webp;base64,AAAA" };
    ruf("produkt_speichern", sTim, p); assert.deepEqual([artikel("keks").cent, artikel("keks").normal], [150, 200]);
    scheitert(() => ruf("produkt_speichern", sTim, { ...p, aktion_cent: 200 }), /unter dem normalen/);
    scheitert(() => ruf("produkt_speichern", sTim, { ...p, bild: "javascript:alert(1)" }), /violates check/);
    scheitert(() => ruf("produkt_speichern", sMia, p), /neu an/);
    ruf("produkt_speichern", sTim, { ...p, aktion: false }); assert.equal(artikel("keks").cent, 200);
    ruf("produkt_loeschen", sTim, "keks");
  });
  await t.test("Erhältlich ab: vorher nicht abholbar", () => {
    const p = ruf("start").produkte.find(x => x.id === "kinder-bueno"); assert.equal(p.ab, "2027-01-11");
    const satz = { id: p.id, name: p.name, cent: 50, kategorie: p.kategorie, bild: p.bild, aktion: true, aktion_cent: null, inhalt: null };
    const s = ruf("anmelden", "Ab Wann", "8b").token, kauf = () => ruf("bestellen", s, uuid(), [{ id: p.id, menge: 2 }], z.datum, z.pause, 100);
    ruf("produkt_speichern", sTim, { ...satz, ab: "2099-01-01" }); scheitert(kauf, /erst ab dem 01\.01/);
    ruf("produkt_speichern", sTim, { ...satz, ab: z.datum }); assert.equal(kauf().summe_cent, 100);
    sql("delete from shop.bestellungen where name = 'Ab Wann'");
  });
  await t.test("Änderungsverlauf: wer, was, rückgängig", () => {
    const p = ruf("start").produkte.find(x => x.id === "erdnuesse"), jetzt = () => ruf("start").produkte.find(x => x.id === "erdnuesse");
    const satz = { id: p.id, name: p.name, cent: p.basis, kategorie: p.kategorie, bild: p.bild, aktion: p.aktion, aktion_cent: null, inhalt: null };
    ruf("produkt_speichern", sTim, satz);
    const vorher = ruf("verlauf", sTim).length;
    ruf("produkt_speichern", sTim, { ...satz, cent: 200 }); ruf("produkt_speichern", admin, { ...satz, cent: 250 });
    ruf("verfuegbar", sTim, p.id, false); ruf("verfuegbar", sTim, p.id, true);
    const [neu, alt] = ruf("verlauf", sTim);
    assert.equal(ruf("verlauf", sTim).length, vorher + 2);
    assert.deepEqual([alt.wer, alt.art, alt.vorher, alt.nachher], ["Tim Team", "geaendert", { cent: 120 }, { cent: 200 }]); assert.equal(neu.wer, "Ada Admin");
    scheitert(() => ruf("zurueck", sTim, alt.id), /neuere Änderung/);
    ruf("zurueck", sTim, neu.id); ruf("zurueck", sTim, alt.id); assert.equal(jetzt().cent, 120);
    // Allergene und Löschen
    ruf("angaben", sTim, "reiswaffel-schoko", { allergene: ["Milch"], spuren: [], vegan: false, halal: false });
    ruf("zurueck", sTim, ruf("verlauf", sTim)[0].id); assert.equal(sql("select angaben is null from shop.produkte where id='reiswaffel-schoko'"), "t");
    ruf("produkt_loeschen", sTim, "reiswaffel-schoko"); ruf("zurueck", sTim, ruf("verlauf", sTim)[0].id);
    assert.equal(ruf("start").produkte.find(x => x.id === "reiswaffel-schoko").name, "Reiswaffeln Schokolade");
    scheitert(() => ruf("zurueck", sTim, ruf("verlauf", sTim)[0].id), /nicht zurücknehmen/);
    scheitert(() => ruf("verlauf", sMia), /neu an/);
  });
  await t.test("Geschenk und Pause", () => {
    const g = x => ruf("bestellen", sMia, uuid(), pos, z.datum, z.pause, 300, x);
    const b = g({ fuer: " Lea, 9a ", nachricht: "Hallo", boese: 1 });
    assert.deepEqual(b.geschenk, { fuer: "Lea, 9a", nachricht: "Hallo" });
    scheitert(() => g({ fuer: "" }), /für wen/); scheitert(() => g({ fuer: "x", nachricht: "x".repeat(121) }), /120/);
    ruf("stornieren", sMia, b.id);
    scheitert(() => ruf("pause", sMia, true, "", null), /neu an/);
    ruf("pause", sTim, true, "Klassenfahrt", null); assert.deepEqual(ruf("start").pause, { text: "Klassenfahrt", bis: null });
    scheitert(() => kaufe(sMia, "mm-peanut", 1, 150), /geschlossen/);
    ruf("pause", sTim, true, "", "2020-01-01"); assert.equal(ruf("start").pause, null);   // abgelaufen, von selbst wieder offen
    ruf("pause", sTim, false, "", null);
  });
  await t.test("Ohne Team-Anmeldung nichts Internes: Bestand, Plätze, Grenze, Umsatz", () => {
    ruf("bestand", sTim, [{ id: "dextro-cola", bestand: 40 }, { id: "mm-crispy", bestand: 2 }]);
    const s = ruf("start");
    assert.deepEqual(Object.keys(s).sort(), ["fenster", "pause", "produkte", "schliessungen", "tipp"]);
    assert.deepEqual(Object.keys(s.fenster.zeiten[0]).sort(), ["bis", "datum", "pause", "voll", "von"]);
    assert.equal(artikel("dextro-cola").bestand, null); assert.equal(artikel("mm-crispy").bestand, 2);
    assert.equal(ruf("team_start", sTim).produkte.find(p => p.id === "dextro-cola").bestand, 40);
    scheitert(() => ruf("bestellen", sMia, uuid(), [{ id: "dextro-cola", menge: 41 }], z.datum, z.pause, 41 * artikel("dextro-cola").cent), /So viel .* nicht mehr da/);
    for (const f of ["team_start", "team", "personen", "team_wuensche", "verlauf", "nicht_abgeholt"]) for (const k of [sMia, "", "x"]) scheitert(() => ruf(f, k), /neu an/);
    scheitert(() => ruf("auswertung", sTim, "2020-01-01"), /Berechtigung/); scheitert(() => ruf("auswertung", sMia, "2020-01-01"), /neu an/);
    ruf("bestand", sTim, [{ id: "dextro-cola", bestand: null }, { id: "mm-crispy", bestand: null }]);
  });
  await t.test("Höchstens so viele Bestellungen pro Pause", () => {
    const l = ruf("start").fenster.zeiten.at(-1), platz = () => +sql(`select coalesce(shop.frei('${l.datum}', ${l.pause}), 99)`), voll = () => ruf("start").fenster.zeiten.at(-1).voll;
    const best = s => ruf("bestellen", s, uuid(), pos, l.datum, l.pause, 300);
    const s = i => ruf("anmelden", `Platz Test${i}`, "9a").token;
    scheitert(() => ruf("grenze", sMia, 9), /neu an/); scheitert(() => ruf("grenze", sTim, 0), /1 bis 999/);
    assert.equal(ruf("team_start", sTim).max_pause, 5);
    ruf("grenze", sTim, 5 - platz() + 2); assert.equal(platz(), 2);
    const a = s(1), erste = best(a); best(s(2)); assert.equal(platz(), 0); assert.equal(voll(), true);
    scheitert(() => best(s(3)), /inzwischen voll/);
    ruf("stornieren", a, erste.id); assert.equal(platz(), 1); assert.equal(voll(), false); best(s(3));   // Storno macht den Platz frei
    ruf("grenze", sTim, null); assert.equal(platz(), 99); assert.equal(voll(), false); best(s(4));
    sql("delete from shop.bestellungen where name like 'Platz Test%'"); ruf("grenze", sTim, 5);
  });
  await t.test("Allergene: Eintrag des Teams ersetzt den nachgeschlagenen, nur gültige Angaben", () => {
    assert.match(artikel("mm-peanut").angaben.quelle, /^https/); assert.equal(artikel("reiswaffel-weiss").angaben, null);
    const a = { allergene: ["Milch"], spuren: ["Soja"], vegan: false, halal: false };
    scheitert(() => ruf("angaben", sMia, "mm-peanut", a), /neu an/);
    scheitert(() => ruf("angaben", sTim, "mm-peanut", { ...a, spuren: ["Quatsch"] }), /Ungültige/);
    ruf("angaben", sTim, "mm-peanut", a);
    assert.deepEqual(artikel("mm-peanut").angaben, { ...a, am: jetztLokal().slice(0, 10) });
    ruf("angaben", sTim, "mm-peanut", null); assert.equal(artikel("mm-peanut").angaben, null);
  });
  await t.test("Wünsche: erst freigeben, dann abstimmen, eine Stimme pro Name", () => {
    const lea = ruf("anmelden", "Lea Lustig", "9a").token;
    ruf("wunsch", sMia, " Salz  stangen "); scheitert(() => ruf("wunsch", lea, "salz stangen"), /schon/);
    assert.equal(ruf("wuensche", lea).length, 0);
    const w = ruf("team_wuensche", sTim)[0]; assert.equal(w.text, "Salz stangen");
    ruf("stimme", lea, w.id, true); assert.equal(ruf("team_wuensche", sTim)[0].stimmen, 1);
    ruf("wunsch_frei", sTim, w.id, "Salzstangen");
    ruf("stimme", lea, w.id, true); ruf("stimme", ruf("anmelden", "lea lustig", "9a").token, w.id, true);
    const x = ruf("wuensche", lea)[0]; assert.deepEqual([x.text, x.stimmen, x.meine], ["Salzstangen", 2, true]);
    ruf("stimme", lea, w.id, false); assert.equal(ruf("wuensche", lea)[0].stimmen, 1);
    for (const n of ["A1", "A2", "A3"]) ruf("wunsch", lea, n);
    scheitert(() => ruf("wunsch", lea, "A4"), /schon 3/);
    ruf("wunsch_loeschen", sTim, w.id); scheitert(() => ruf("team_wuensche", lea), /neu an/);
  });
  await t.test("Aufräumen: Prüfwerte nach 180 Tagen, Verlauf nach 90, Prüfwert ohne Schlüssel nicht erratbar", () => {
    const eva = ruf("anmelden", "Eva Echt", "7b").token; ruf("wunsch", eva, "Brezeln");
    assert.equal(sql("select count(*) from shop.stimmen where wer = sha256('eva echt|7b')"), "0");
    sql("update shop.stimmen set erstellt = now() - interval '179 days'; update shop.wuensche set erstellt = now() - interval '179 days'; select shop.aufraeumen()");
    assert.equal(ruf("wuensche", eva)[0].meine, true);
    sql("update shop.stimmen set erstellt = now() - interval '181 days'; update shop.wuensche set erstellt = now() - interval '181 days'; insert into shop.verlauf (wann, wer, art, produkt, name) values (now() - interval '91 days', 'Alt', 'neu', 'x', 'X'); select shop.aufraeumen()");
    assert.equal(sql("select count(*) from shop.stimmen"), "0"); assert.equal(sql("select count(*) from shop.wuensche where von is not null"), "0");
    assert.equal(sql("select count(*) from shop.wuensche where text = 'Brezeln'"), "1"); assert.equal(sql("select count(*) from shop.verlauf where wer = 'Alt'"), "0");
  });
  await t.test("Nicht abgeholt: Sperre ab 2, aufheben, Ausfall zählt nicht, Auswertung ohne Namen", () => {
    ruf("grenze", sTim, 50);   // hier geht es nicht um volle Pausen
    const max = ruf("anmelden", "Max Muster", "7a").token, tag = n => `current_date - ${n}`;
    const lege = (n, d) => { const b = kaufe(max, "mm-peanut", 1, 150); ruf("status", sTim, b.id, "nicht_abgeholt"); sql(`update shop.bestellungen set datum = ${tag(d)} where id = '${b.id}'`); };
    // Ferien würden als Ausfall zählen, deshalb für diesen Test ohne Kalender
    sql("create table shop.merk as select * from shop.schliessungen"); 
    const ohne = f => { sql("delete from shop.schliessungen"); try { return f(); } finally { sql("insert into shop.schliessungen select * from shop.merk"); } };
    lege(1, 70); lege(2, 3);
    ohne(() => assert.equal(ruf("meine", max).gesperrt_bis, null));
    lege(3, 5);
    ohne(() => {
      assert.equal(ruf("meine", max).gesperrt_bis, sql("select current_date - 3 + 14"));
      scheitert(() => kaufe(max, "mm-peanut", 1, 150), /nicht abgeholt/);
      assert.equal(ruf("nicht_abgeholt", sTim)[0].anzahl, 2);
      sql(`insert into shop.schliessungen (von, bis, name) values (${tag(3)}, ${tag(3)}, 'Krank')`);
      assert.equal(ruf("meine", max).gesperrt_bis, null);
      sql("delete from shop.schliessungen");
      ruf("erlassen", sTim, "max muster", "7A"); assert.equal(ruf("meine", max).gesperrt_bis, null);
    });
    sql("drop table shop.merk");
    scheitert(() => ruf("auswertung", sTim, "2020-01-01"), /Berechtigung/);
    const zeilen = ruf("auswertung", admin, "2020-01-01");
    assert.equal(zeilen.length, 3); assert.doesNotMatch(JSON.stringify(zeilen), /Max|7a/);
    // Nach 60 Tagen wird die Bestellung gelöscht, am 60. Tag noch nicht
    sql("update shop.bestellungen set datum = shop.jetzt()::date - 60 where status = 'nicht_abgeholt'"); sql("select shop.aufraeumen()");
    assert.equal(ruf("auswertung", admin, "2020-01-01").length, 3);
    sql("update shop.bestellungen set datum = shop.jetzt()::date - 61 where status = 'nicht_abgeholt'"); ruf("anmelden", "Max Muster", "7a");
    assert.equal(sql("select count(*) from shop.bestellungen where name like 'Max%'"), "0");
    assert.ok(ruf("auswertung", admin, "2020-01-01").every(z => z.status === "abgeholt"));
  });
  await t.test("Anmeldung: Name prüfen, langer Team-Code, niemand lässt sich aussperren, Dauer", () => {
    assert.match(ruf("anmelden", "Mia", "8b").fehler, /Nachnamen/); assert.match(ruf("anmelden", "Mia Muster", "").fehler, /Klasse/);
    scheitert(() => ruf("person_anlegen", admin, "tim team"), /schon/);
    assert.match(timCode, /^[a-hjkmnp-z2-9]{5}-[a-hjkmnp-z2-9]{5}$/);
    for (let i = 0; i < 7; i++) assert.equal(ruf("team_anmelden", "Tim Team", "aaaaa-aaaaa").fehler, "Name oder Code stimmen nicht.");
    for (const [n, c] of [["Gibt es nicht", timCode], ["Tim Team", ""], ["Tim Team", null], [null, null]]) assert.match(ruf("team_anmelden", n, c).fehler, /stimmen nicht/);
    const kurz = ruf("team_anmelden", "Tim Team", ` ${timCode.toUpperCase().replace("-", " ")} `), lang = ruf("team_anmelden", "Tim Team", timCode, true);
    const dauer = t => sql(`select round(extract(epoch from gueltig_bis - now()) / 3600) from shop.sitzungen where token_hash = sha256('${t}')`);
    assert.equal(kurz.merken, false); assert.equal(dauer(kurz.token), "8"); assert.equal(dauer(lang.token), "168");
    assert.equal(sql(`select count(*) from shop.personen where code_hash like '%${timCode.slice(0, 5)}%'`), "0");
    const c = ruf("code_neu", admin, id("Tim Team"));
    assert.ok(ruf("team_anmelden", "Tim Team", c).token); assert.match(ruf("team_anmelden", "Tim Team", timCode).fehler, /stimmen nicht/);
    scheitert(() => ruf("team", sTim), /neu an/); scheitert(() => ruf("team", lang.token), /neu an/);
  });
  // Wie über das Internet: mit der Adresse, die Supabase mitgibt
  const von = (ip, f, ...a) => JSON.parse(sql(`set request.headers = '${JSON.stringify({ "cf-connecting-ip": ip, "x-forwarded-for": "9.9.9." + Math.floor(Math.random() * 250) })}'; set role anon; select public.shop_${f}(${a.map(wert).join(",")})`));
  await t.test("Angriff: fremde Bestellung sehen, stornieren oder übernehmen", () => {
    ruf("grenze", admin, 50);
    const opfer = ruf("anmelden", "Olga Opfer", "8a").token, dieb = ruf("anmelden", "Dora Dieb", "8a").token, doppel = ruf("anmelden", "Olga Opfer", "8a").token;
    const b = ruf("bestellen", opfer, uuid(), pos, z.datum, z.pause, 2 * artikel("mm-peanut").cent);
    for (const s of [dieb, doppel]) {   // auch mit gleichem Namen auf einem anderen Gerät
      assert.doesNotMatch(JSON.stringify(ruf("meine", s)), new RegExp(b.id));
      scheitert(() => ruf("bestellen", s, b.id, pos, z.datum, z.pause, 2 * artikel("mm-peanut").cent), /Ungültige Bestellung/);
      try { ruf("stornieren", s, b.id); } catch { /* abgelehnt */ }
      assert.equal(sql(`select status from shop.bestellungen where id = '${b.id}'`), "neu");
    }
    scheitert(() => ruf("status", dieb, b.id, "abgeholt"), /neu an/);
  });
  await t.test("Angriff: jede Teamfunktion mit Schüler-Token, ohne Token und mit SQL im Token", () => {
    const s = ruf("anmelden", "Hans Hacker", "8a").token, offen = ["start", "anmelden", "team_anmelden", "abmelden", "bestellen", "stornieren", "meine", "wunsch", "wuensche", "stimme"];
    const alle = sql("select proname||' '||(pronargs - 1) from pg_proc p join pg_namespace n on n.oid = pronamespace where nspname = 'public' and proname like 'shop\\_%'").split("\n").map(x => x.slice(5).split(" ")).filter(([f]) => !offen.includes(f));
    assert.ok(alle.length > 20);
    for (const [f, n] of alle) for (const token of [s, "", null, "' or 1=1 --"]) scheitert(() => ruf(f, token, ...Array(+n).fill(null)), /neu an/);
    const tina = ruf("team_anmelden", "Tina Team", ruf("person_anlegen", admin, "Tina Team")).token, i = id("Tina Team");
    for (const [f, ...a] of [["auswertung", "2020-01-01"], ["personen"], ["sicherung"], ["person_anlegen", "X Y"], ["code_neu", i], ["rolle", i, "admin"], ["person_loeschen", i], ["schliessung_loeschen", uuid()], ["schliessung_anlegen", "2027-02-01", "2027-02-01", "X", null]])
      scheitert(() => ruf(f, tina, ...a), /Berechtigung/);
  });
  await t.test("Angriff: andere unter ihrem Namen aussperren, Wünsche ausspähen, erfundene Bestellungen", () => {
    ruf("grenze", admin, 50);
    const echt = ruf("anmelden", "Nora Name", "6a").token, falsch = ruf("anmelden", "Nora Name", "6a").token, c = 2 * artikel("mm-peanut").cent;
    const neu = s => ruf("bestellen", s, uuid(), pos, z.datum, z.pause, c), viele = Array.from({ length: 5 }, () => neu(falsch));
    scheitert(() => neu(falsch), /schon 5 offene/);
    assert.equal(neu(echt).status, "neu");
    ruf("wunsch", echt, "Geheimer Wunsch");
    assert.match(JSON.stringify(ruf("wuensche", echt)), /Geheimer/); assert.doesNotMatch(JSON.stringify(ruf("wuensche", falsch)), /Geheimer/);
    // Das Team storniert, der Platz wird frei
    const offen = +sql(`select count(*) from shop.bestellungen where datum = '${z.datum}' and pause = ${z.pause} and status <> 'storniert'`);
    ruf("grenze", admin, offen); scheitert(() => neu(echt), /voll/);
    const team = ruf("team_anmelden", "Tom Team", ruf("person_anlegen", admin, "Tom Team")).token;
    ruf("status", team, viele[0].id, "storniert"); assert.equal(neu(echt).status, "neu");
    ruf("status", team, viele[1].id, "abgeholt"); scheitert(() => ruf("status", team, viele[1].id, "storniert"), /nicht mehr stornieren/);
    ruf("grenze", admin, 50);
    sql("delete from shop.bestellungen where name = 'Nora Name'");
  });
  await t.test("Angriff aus dem Team: Schlüssel über Fehlermeldung, Tüte in sich selbst, Steuerzeichen", () => {
    const ohne = (fn, muster) => assert.throws(fn, e => { assert.match(String(e.stderr), muster); assert.doesNotMatch(String(e.stderr), /Failing row|\\x[0-9a-f]{20}|\$2a\$/); return true; });
    const team = ruf("team_anmelden", "Tea Team", ruf("person_anlegen", admin, "Tea Team")).token;
    ohne(() => ruf("pause", team, true, "x".repeat(201), null), /200 Zeichen/); ohne(() => ruf("pause", team, null, "x", null), /200 Zeichen/);
    ohne(() => ruf("rolle", admin, id("Tea Team"), "chef"), /Rolle/);
    const p = { id: "test-eins", name: "\t=1+1\n Keks", cent: 100, kategorie: "Snacks", bild: "", inhalt: null };
    ruf("produkt_speichern", team, p); assert.equal(artikel("test-eins").name, "=1+1 Keks");
    ohne(() => ruf("produkt_speichern", team, { ...p, inhalt: ["test-eins", "mm-peanut"] }), /keine Snack-Tüte/);
    ohne(() => ruf("produkt_speichern", team, { ...p, id: "constructor" }), /Kennung/);
    ruf("produkt_speichern", team, { ...p, id: "test-tuete", inhalt: ["test-eins", "mm-peanut"] });
    ohne(() => ruf("produkt_speichern", team, { ...p, id: "test-tuete" }), /keine Snack-Tüte/);
    ruf("produkt_speichern", team, { ...p, id: "test-tuete", cent: 90, inhalt: ["test-eins", "mm-crispy"] });   // ändern geht weiter
    ruf("produkt_loeschen", team, "test-tuete"); ruf("produkt_loeschen", team, "test-eins");
  });
  await t.test("Anmeldeversuche: nach 10 falschen Codes Pause, andere Anschlüsse und bekannte Geräte nicht betroffen", () => {
    const c = ruf("person_anlegen", admin, "Rosa Rate"), lang = von("2.2.2.2", "team_anmelden", "Rosa Rate", c, true);
    assert.match(lang.geraet, /^[0-9a-f]{64}$/); assert.equal(von("2.2.2.2", "team_anmelden", "Rosa Rate", c, false).geraet, null);
    for (let i = 0; i < 12; i++) assert.ok(von("3.3.3.3", "team_anmelden", "Rosa Rate", c).token);   // richtige zählen nicht
    for (let i = 0; i < 10; i++) assert.match(von("3.3.3.3", "team_anmelden", i % 2 ? "Rosa Rate" : " rosa  RATE", "falsch").fehler, /stimmen nicht/);
    assert.match(von("3.3.3.3", "team_anmelden", "Rosa Rate", c).fehler, /Zu viele/);
    assert.match(von("3.3.3.3", "team_anmelden", "Rosa Rate", c, true, "0".repeat(64)).fehler, /Zu viele/);
    assert.ok(von("3.3.3.3", "team_anmelden", "Rosa Rate", c, true, lang.geraet).token);
    assert.ok(von("4.4.4.4", "team_anmelden", "Rosa Rate", c).token);
    for (let i = 0; i < 10; i++) von(`2001:db8:1:2::${i + 1}`, "team_anmelden", "Rosa Rate", "falsch");
    assert.match(von("2001:db8:1:2::ff", "team_anmelden", "Rosa Rate", c).fehler, /Zu viele/);
    for (let i = 0; i < 40; i++) von("5.5.5.5", "team_anmelden", `Name ${i}`, "falsch");
    assert.match(von("5.5.5.5", "team_anmelden", "Rosa Rate", c).fehler, /Zu viele/);
    assert.equal(sql("select count(*) from shop.versuche v where v::text like '%3.3.3.3%'"), "0");
    sql("update shop.versuche set abschnitt = abschnitt - interval '10 minutes'"); assert.ok(von("3.3.3.3", "team_anmelden", "Rosa Rate", c).token);
    sql("update shop.versuche set abschnitt = abschnitt - interval '2 hours'; select shop.aufraeumen()"); assert.equal(sql("select count(*) from shop.versuche"), "0");
    ruf("code_neu", admin, id("Rosa Rate")); assert.ok(von("3.3.3.3", "team_anmelden", "Rosa Rate", c, true, lang.geraet).fehler);
    for (let i = 0; i < 10; i++) von("", "team_anmelden", "Ohne Adresse", "falsch"); assert.match(von("", "team_anmelden", "Ohne Adresse", "falsch").fehler, /Zu viele/);
    for (let i = 0; i < 3; i++) assert.ok(von("6.6.6.6", "anmelden", "Klara Klasse", "5a").token);
    sql("update shop.versuche set anzahl = 400"); assert.match(von("6.6.6.6", "anmelden", "Klara Klasse", "5a").fehler, /sehr viele/);
  });
  await t.test("Mit erfundenen Namen lassen sich Wünsche, Stimmen und Bestellungen nicht massenhaft anlegen", () => {
    const viele = (ip, f, ...a) => sql(`set request.headers = '{"cf-connecting-ip":"${ip}"}'; set role anon; select public.shop_${f}(${a.map(wert).join(",")})`);
    const s = Array.from({ length: 11 }, (_, i) => ruf("anmelden", "Erfunden " + "abcdefghijk"[i], "5a").token);
    for (let i = 0; i < 30; i++) viele("8.8.8.1", "wunsch", s[i / 3 | 0], "Unsinn " + i);
    scheitert(() => viele("8.8.8.1", "wunsch", s[10], "Unsinn 30"), /sehr viele Anfragen/);
    viele("8.8.8.2", "wunsch", s[10], "Echter Wunsch");   // anderer Anschluss geht weiter
    sql("insert into shop.wuensche (text) select 'Flut ' || g from generate_series(1, 100) g");
    scheitert(() => viele("8.8.8.3", "wunsch", ruf("anmelden", "Noch Jemand", "5a").token, "Zu viel"), /sehr viele Wünsche/);
    const w = sql("update shop.wuensche set frei = true where text = 'Echter Wunsch' returning id").split("\n")[0];
    for (let i = 0; i < 60; i++) viele("8.8.8.1", "stimme", s[0], w, i % 2 === 0);
    scheitert(() => viele("8.8.8.1", "stimme", s[1], w, true), /sehr viele Anfragen/);
    ruf("grenze", admin, 50);
    const neu = () => viele("8.8.8.4", "bestellen", s[0], uuid(), pos, z.datum, z.pause, 2 * artikel("mm-peanut").cent);
    for (let i = 0; i < 60; i++) { neu(); sql("update shop.bestellungen set status = 'storniert' where name = 'Erfunden a'"); }
    scheitert(neu, /sehr viele Anfragen/);
    sql("delete from shop.bestellungen where name like 'Erfunden%'; delete from shop.wuensche where text like 'Unsinn%' or text like 'Flut%' or text = 'Echter Wunsch'");
  });
  await t.test("Sicherung: ohne Namen und Codes, lässt sich in eine leere Datenbank zurückspielen", () => {
    const o = ruf("anmelden", "Udo Unverkennbar", "10b").token;
    const b = ruf("bestellen", o, uuid(), pos, z.datum, z.pause, 2 * artikel("mm-peanut").cent); ruf("status", admin, b.id, "abgeholt");
    ruf("grenze", admin, 7); ruf("tipp", admin, "mm-peanut", 1, "Test", "2029-01-01"); ruf("schliessung_anlegen", admin, "2029-03-01", "2029-03-02", "Eigener Tag", null);
    const s = ruf("sicherung", admin), text = JSON.stringify(s);
    assert.doesNotMatch(text, /Unverkennbar|"(name|klasse)":"10b"|"klasse":"."|code_hash|geheim|token|\$2a\$/); assert.ok(s.bestellungen.some(x => x.id === b.id));
    assert.equal(ruf("team_start", admin).gesichert_am, jetztLokal().slice(0, 10)); assert.equal("gesichert_am" in ruf("start"), false);
    const vorher = [ruf("start"), ruf("auswertung", admin, "2020-01-01")];
    leeren(); roh("-1", "-f", "supabase/schema.sql");   // Totalverlust, neue leere Datenbank
    assert.match(sql(`select shop.einspielen(${wert(s)})`), /^Eingespielt/);
    const neu = ruf("team_anmelden", "Neu Admin", sql("select shop.admin_anlegen('Neu Admin')")).token;
    assert.deepEqual([ruf("start"), ruf("auswertung", neu, "2020-01-01")], vorher);
    assert.deepEqual({ ...ruf("sicherung", neu), stand: "" }, { ...s, stand: "", einstellungen: { ...s.einstellungen, gesichert_am: jetztLokal().slice(0, 10) } });
    sql(`select shop.einspielen(${wert(s)})`); assert.equal(ruf("auswertung", neu, "2020-01-01").length, vorher[1].length);   // zweimal schadet nicht
    scheitert(() => sql(`set role anon; select shop.einspielen('{}')`), /permission denied/); scheitert(() => sql("select shop.einspielen('{}')"), /keine Sicherung/);
  });
});

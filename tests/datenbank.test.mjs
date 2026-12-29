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
  sql(`drop schema if exists shop cascade; do $$ declare f regprocedure; begin
    for f in select p.oid::regprocedure from pg_proc p where proname like 'shop\\_%' loop execute 'drop function '||f; end loop;
    if not exists (select 1 from pg_roles where rolname='anon') then create role anon; create role authenticated; end if; end $$`);
  roh("-1", "-f", "supabase/schema.sql", "-f", "supabase/seed.sql");
  const code = sql("select shop.admin_anlegen('Ada Admin','MSS 2')");
  const admin = ruf("anmelden", " ada  ADMIN", "mss 2", code).token;
  const neu = ruf("personen_anlegen", admin, [{ name: "Mia Muster", klasse: "8b" }, { name: "Tim Team", klasse: "9a" }, { name: "Mia Muster", klasse: "8B" }]);
  const [mia, tim] = neu.neu;
  const id = n => ruf("personen", admin).find(p => p.name === n).id;
  ruf("rolle", admin, id("Tim Team"), "team");
  const sMia = ruf("anmelden", mia.name, mia.klasse, mia.code).token, sTim = ruf("anmelden", tim.name, tim.klasse, tim.code).token;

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
    assert.equal(start.produkte.length, 37);
    assert.equal(start.fenster.schluss, abholfenster(jetztLokal(), festeSchliessungen()).schluss);
  });
  await t.test("Tabellen und interne Funktionen sind von außen gesperrt", () => {
    for (const q of ["select * from shop.bestellungen", "select * from shop.personen", "select shop.admin_anlegen('x','y')"])
      scheitert(() => sql(`set role anon; ${q}`), /permission denied/);
  });
  await t.test("Bestellen, doppelt senden, prüfen", () => {
    const n = uuid(), b = ruf("bestellen", sMia, n, pos, z.datum, z.pause, 300);
    assert.equal(b.summe_cent, 300); assert.match(b.code, /^[A-Z0-9]{4}$/); assert.equal(b.stornierbar, true);
    assert.equal(ruf("bestellen", sMia, n, pos, z.datum, z.pause, 300).code, b.code);
    assert.equal(ruf("meine", sMia).length, 1);
    scheitert(() => ruf("bestellen", sTim, n, pos, z.datum, z.pause, 300), /Ungültige/);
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
    scheitert(() => ruf("team", sMia), /Berechtigung/);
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
  await t.test("Anmeldung: doppelte Person, Sperre nach 5 Fehlversuchen, neuer Code", () => {
    assert.equal(neu.doppelt, 1); assert.match(mia.code, /^\d{5}$/);
    const falsch = mia.code === "00000" ? "00001" : "00000";
    for (let i = 0; i < 5; i++) assert.match(ruf("anmelden", mia.name, mia.klasse, falsch).fehler, /stimmen nicht/);
    assert.match(ruf("anmelden", mia.name, mia.klasse, mia.code).fehler, /15 Minuten/);
    const c = ruf("code_neu", admin, id("Mia Muster"));
    assert.ok(ruf("anmelden", mia.name, mia.klasse, String(c).padStart(5, "0")).token);
    scheitert(() => ruf("meine", sMia), /neu an/);
  });
});

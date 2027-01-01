import test from "node:test";
import assert from "node:assert/strict";
globalThis.document = { documentElement: { dataset: {} }, addEventListener() {} };   // ui.js lädt daten.js, das die Seite erwartet
const { alsCsv, beginn, beispielZeilen, ende, rechne } = await import("../js/auswertung.js");
const { ALLERGENE, SORTIMENT, stuecke } = await import("../js/sortiment.js");
const { readdirSync, readFileSync, statSync } = await import("node:fs");

const pos = (id, menge, cent) => ({ id, name: id, menge, cent });
const z = (datum, pause, status, ...positionen) => ({ datum, pause, status, positionen, summe_cent: positionen.reduce((s, p) => s + p.menge * p.cent, 0) });

test("Auswertung zählt nur Abgeholtes und zeigt leere Wochen", () => {
  const a = rechne([z("2027-01-12", 1, "abgeholt", pos("a", 2, 50), pos("b", 1, 100)), z("2027-01-13", 2, "abgeholt", pos("a", 1, 50)), z("2027-01-26", 2, "nicht_abgeholt", pos("a", 9, 50))], "2027-01-12", "2027-01-31");
  assert.deepEqual([a.umsatz, a.anzahl, a.schnitt, a.verpasst], [250, 2, 125, 33]);
  assert.deepEqual(a.verlauf, [["2027-01-11", 250], ["2027-01-18", 0], ["2027-01-25", 0]]);
  assert.deepEqual(a.artikel.map(x => [x.name, x.menge]), [["a", 3], ["b", 1]]);
  assert.deepEqual(a.pausen, [["1", 1], ["2", 1], ["6", 0]]);
});
test("Zeiträume", () => {
  assert.equal(beginn("30", "2027-01-30"), "2027-01-01");
  for (const [h, v, b] of [["2027-03-31", "2027-02-01", "2027-02-28"], ["2027-01-01", "2026-12-01", "2026-12-31"]]) assert.deepEqual([beginn("monat", h), ende("monat", h)], [v, b]);
});
test("CSV ohne Formeln, Beispieldaten immer gleich", () => {
  assert.match(alsCsv([z("2027-01-12", 1, "abgeholt", pos("=1+1", 1, 150))]), /"'=1\+1";1;1,50$/);
  for (const v of ["\t", "\r\n ", "\u00a0"]) assert.match(alsCsv([z("2027-01-12", 1, "abgeholt", pos(`${v}=1+1`, 1, 150))]), /;"'/);
  assert.equal(rechne([z("2027-01-12", 1, "abgeholt", pos("constructor", 1, 150))], "2027-01-12", "2027-01-12").artikel[0].menge, 1);
  assert.deepEqual(beispielZeilen("2026-10-01", "2026-12-29"), beispielZeilen("2026-10-01", "2026-12-29"));
});
test("Snack-Tüten sind günstiger als einzeln und bestehen aus Artikeln im Sortiment", () => {
  for (const t of SORTIMENT.filter(p => p.inhalt)) {
    const teile = t.inhalt.map(id => SORTIMENT.find(p => p.id === id));
    assert.ok(teile.every(Boolean), t.name); assert.ok(t.cent < teile.reduce((s, p) => s + p.cent, 0), t.name);
  }
  assert.deepEqual(stuecke([{ id: "t", menge: 2, inhalt: [{ id: "a" }] }, { id: "a", menge: 1 }]).map(x => [x.id, x.menge]), [["a", 2], ["a", 1]]);
});
test("Allergenliste in JavaScript und SQL gleich, Angaben nur mit Quelle", () => {
  assert.ok(readFileSync(new URL("../supabase/schema.sql", import.meta.url), "utf8").includes(JSON.stringify(ALLERGENE)));
  assert.equal(ALLERGENE.length, 14); 
  for (const { id, angaben: a } of SORTIMENT) if (a) {
    assert.match(a.quelle, /^https:\/\//, id); assert.ok([...a.allergene, ...a.spuren].every(x => ALLERGENE.includes(x)), id);
    assert.ok(!a.spuren.some(x => a.allergene.includes(x)), id); assert.ok(!a.vegan || !["Milch", "Eier", "Fisch"].some(x => a.allergene.includes(x)), id);
  }
  assert.deepEqual(SORTIMENT.filter(p => !p.angaben && !p.inhalt).map(p => p.id), ["reiswaffel-schoko", "reiswaffel-weiss"]);
});
test("Zu jedem Bild gibt es eine kleine Fassung, die auch kleiner ist", () => {
  for (const d of readdirSync("bilder").filter(d => d.endsWith(".webp"))) assert.ok(statSync(`bilder/klein/${d}`).size < statSync(`bilder/${d}`).size, d);
});

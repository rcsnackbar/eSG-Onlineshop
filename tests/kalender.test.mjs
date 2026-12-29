import test from "node:test";
import assert from "node:assert/strict";
import { abholfenster, feiertage, festeSchliessungen, jetztLokal, ostersonntag, FERIEN, wochentag, faelltAus } from "../js/kalender.js";

const fest = festeSchliessungen();
const kurz = f => f.zeiten.map(z => `${z.datum.slice(5)}/${z.pause}`).join(" ");

test("normale Woche: Fenster je Packtermin", () => {
  const w = t => abholfenster(t, fest);
  assert.equal(w("2027-01-18T13:59").schluss, "2027-01-18T14:00");
  assert.equal(kurz(w("2027-01-18T13:59")), "01-18/6 01-19/1 01-19/2 01-19/6 01-20/1 01-20/2");
  assert.equal(kurz(w("2027-01-18T14:00")), "01-20/6 01-21/1 01-21/2");       // Schluss erreicht → Mittwoch
  assert.equal(kurz(w("2027-01-21T10:00")), "01-21/6 01-22/1 01-22/2 01-25/1 01-25/2");
});
test("Weihnachtsferien: erst nach den Ferien wieder", () => {
  const f = abholfenster("2026-12-29T11:00", fest);
  assert.equal(f.schluss, "2027-01-11T14:00");
  assert.equal(kurz(f), "01-11/6 01-12/1 01-12/2 01-12/6 01-13/1 01-13/2");
});
test("vor den Ferien liegt nichts bis nach den Ferien", () => {
  assert.equal(kurz(abholfenster("2027-06-24T08:00", fest)), "06-24/6 06-25/1 06-25/2");
});
test("Fronleichnam am Donnerstag: kein Packen, Mittwoch reicht bis Montag", () => {
  assert.equal(kurz(abholfenster("2027-05-26T08:00", fest)), "05-26/6 05-28/1 05-28/2 05-31/1 05-31/2");
});
test("eigener freier Tag und einzelne ausfallende Pause", () => {
  const eigen = [...fest, { von: "2027-01-19", bis: "2027-01-19", name: "Studientag", pausen: null }, { von: "2027-01-18", bis: "2027-01-18", name: "Hitzefrei", pausen: [6] }];
  // Montag ohne 6. Pause: auch kein Packen, also erst Mittwoch
  assert.equal(abholfenster("2027-01-18T08:00", eigen).schluss, "2027-01-20T10:35");
});
test("nie eine Abholzeit an freien Tagen oder vor dem Packen (alle Tage bis 2030)", () => {
  for (let t = Date.UTC(2027, 0, 1); t < Date.UTC(2030, 3, 1); t += 7 * 36e5) {
    const jetzt = new Date(t).toISOString().slice(0, 16), f = abholfenster(jetzt, fest);
    assert.ok(f.zeiten.length, jetzt);
    assert.ok(f.schluss > jetzt);
    for (const z of f.zeiten) {
      assert.ok(!faelltAus(z.datum, z.pause, fest));
      assert.ok(`${z.datum}T${z.von}` > f.schluss);
      assert.ok(wochentag(z.datum) >= 1 && wochentag(z.datum) <= 5);
    }
  }
});
test("Feiertage und Ferienliste", () => {
  assert.equal(ostersonntag(2027), "2027-03-28");
  assert.equal(ostersonntag(2030), "2030-04-21");
  assert.ok(feiertage(2027).some(([d, n]) => d === "2027-05-27" && n === "Fronleichnam"));
  for (const [von, bis] of FERIEN) assert.ok(von < bis);
});
test("Ortszeit unabhängig vom Gerät, mit Sommerzeit", () => {
  assert.equal(jetztLokal(new Date("2027-01-01T23:30:00Z")), "2027-01-02T00:30");
  assert.equal(jetztLokal(new Date("2027-07-01T12:00:00Z")), "2027-07-01T14:00");
});

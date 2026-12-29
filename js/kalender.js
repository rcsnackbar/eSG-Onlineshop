/* Abholzeiten, Packtermine, Ferien und Feiertage.
   Regel: Eine Bestellung wird beim nächsten Packtermin gepackt. Abholbar ist sie in den Pausen
   danach, bis der übernächste Packtermin fertig ist. Bestellschluss ist der Beginn des Packens.
   Alle Zeiten sind Ortszeit Deutschland, als Text "2027-01-11T14:00" (so gibt es keine
   Zeitzonen- oder Sommerzeitfehler). Dieselbe Regel steht in supabase/schema.sql. */

export const PAUSEN = {
  1: { von: "09:10", bis: "09:20" },
  2: { von: "10:25", bis: "10:35" },
  6: { von: "15:00", bis: "15:10" },
};
/* Wochentag (1 = Montag) → Pausen mit Abholung */
export const ABHOLTAGE = { 1: [1, 2, 6], 2: [1, 2, 6], 3: [1, 2, 6], 4: [1, 2, 6], 5: [1, 2] };
/* pause: Fällt diese Pause aus, ist zu der Zeit niemand zum Packen da. */
export const PACKTERMINE = [
  { tag: 1, von: "14:00", fertig: "15:00", pause: 6 },
  { tag: 3, von: "10:35", fertig: "15:00", pause: 2 },
  { tag: 4, von: "10:35", fertig: "15:00", pause: 2 },
];
/* Gepacktes liegt höchstens so viele Tage, also nie über die Ferien. */
export const MAX_LAGERTAGE = 7;

/* Amtliche Ferientermine, https://bm.rlp.de/service/ferientermine (abgerufen 29.12.2026) */
export const FERIEN = [
  ["2026-12-23", "2027-01-08", "Weihnachtsferien"],
  ["2027-03-22", "2027-04-02", "Osterferien"],
  ["2027-06-28", "2027-08-06", "Sommerferien"],
  ["2027-10-04", "2027-10-15", "Herbstferien"],
  ["2027-12-23", "2028-01-07", "Weihnachtsferien"],
  ["2028-04-10", "2028-04-21", "Osterferien"],
  ["2028-07-03", "2028-08-11", "Sommerferien"],
  ["2028-10-09", "2028-10-20", "Herbstferien"],
  ["2028-12-21", "2029-01-08", "Weihnachtsferien"],
  ["2029-03-26", "2029-04-06", "Osterferien"],
  ["2029-07-16", "2029-08-24", "Sommerferien"],
  ["2029-10-22", "2029-11-02", "Herbstferien"],
  ["2029-12-24", "2030-01-09", "Weihnachtsferien"],
  ["2030-04-15", "2030-04-30", "Osterferien"],
];
/* Danach sind noch keine Ferien veröffentlicht, deshalb keine Abholung nach diesem Tag. */
export const KALENDER_BIS = "2030-04-30";

const zwei = n => String(n).padStart(2, "0");
const utc = datum => new Date(datum + "T00:00:00Z");
export const plusTage = (datum, n) => {
  const d = utc(datum);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
export const wochentag = datum => utc(datum).getUTCDay();
export const tageZwischen = (a, b) => Math.round((utc(b) - utc(a)) / 864e5);

/* Jetzt in Deutschland, egal wie das Gerät eingestellt ist */
export function jetztLokal(d = new Date()) {
  const t = Object.fromEntries(new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Berlin", hourCycle: "h23",
    year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
  }).formatToParts(d).map(p => [p.type, p.value]));
  return `${t.year}-${t.month}-${t.day}T${t.hour}:${t.minute}`;
}

export function ostersonntag(j) {
  const a = j % 19, b = Math.floor(j / 100), c = j % 100, d = Math.floor(b / 4), e = b % 4;
  const g = Math.floor((8 * b + 13) / 25), h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451), x = h + l - 7 * m + 114;
  return `${j}-${zwei(Math.floor(x / 31))}-${zwei((x % 31) + 1)}`;
}
/* Gesetzliche Feiertage in Rheinland-Pfalz */
export function feiertage(j) {
  const o = ostersonntag(j);
  return [
    [`${j}-01-01`, "Neujahr"], [plusTage(o, -2), "Karfreitag"], [plusTage(o, 1), "Ostermontag"],
    [`${j}-05-01`, "Tag der Arbeit"], [plusTage(o, 39), "Christi Himmelfahrt"],
    [plusTage(o, 50), "Pfingstmontag"], [plusTage(o, 60), "Fronleichnam"],
    [`${j}-10-03`, "Tag der Deutschen Einheit"], [`${j}-11-01`, "Allerheiligen"],
    [`${j}-12-25`, "1. Weihnachtstag"], [`${j}-12-26`, "2. Weihnachtstag"],
  ];
}
/* Ferien und Feiertage als eine Liste {von, bis, name, art, pausen}. pausen null = ganzer Tag */
export function festeSchliessungen() {
  const jahre = [2026, 2027, 2028, 2029, 2030];
  return [
    ...FERIEN.map(([von, bis, name]) => ({ von, bis, name, art: "ferien", pausen: null })),
    ...jahre.flatMap(feiertage).map(([d, name]) => ({ von: d, bis: d, name, art: "feiertag", pausen: null })),
  ];
}

export function faelltAus(datum, pause, schliessungen) {
  return schliessungen.find(s => s.von <= datum && datum <= s.bis && (!s.pausen || s.pausen.includes(pause)));
}

/* Liefert {schluss, packtag, zeiten:[{datum,pause,von,bis}]} für eine Bestellung, die jetzt eingeht. */
export function abholfenster(jetzt, schliessungen, bisDatum = KALENDER_BIS) {
  const heute = jetzt.slice(0, 10), packen = [], zeiten = [];
  for (let i = 0; i < 120; i++) {
    const datum = plusTage(heute, i), tag = wochentag(datum);
    if (datum > bisDatum) break;
    for (const p of PACKTERMINE)
      if (p.tag === tag && `${datum}T${p.von}` > jetzt && !faelltAus(datum, p.pause, schliessungen))
        packen.push({ datum, start: `${datum}T${p.von}`, fertig: `${datum}T${p.fertig}` });
    for (const p of ABHOLTAGE[tag] || [])
      if (!faelltAus(datum, p, schliessungen))
        zeiten.push({ datum, pause: p, ...PAUSEN[p] });
  }
  for (let i = 0; i < packen.length; i++) {
    const p = packen[i], ende = packen[i + 1]?.fertig || "9999";
    const passend = zeiten.filter(z => {
      const t = `${z.datum}T${z.von}`;
      return t >= p.fertig && t < ende && tageZwischen(p.datum, z.datum) <= MAX_LAGERTAGE;
    });
    if (passend.length) return { schluss: p.start, packtag: p.datum, zeiten: passend };
  }
  return { schluss: null, packtag: null, zeiten: [] };
}

/* Auswertung für den Vorstand. zeilen: {datum, pause, status, positionen, summe_cent}, ohne Namen */
import { ABHOLTAGE, faelltAus, festeSchliessungen, PAUSEN, plusTage, wochentag } from "./kalender.js";
import { SORTIMENT } from "./sortiment.js";
import { datumKurz, esc, eur } from "./ui.js";

const MONATE = ["Jan", "Feb", "Mär", "Apr", "Mai", "Jun", "Jul", "Aug", "Sep", "Okt", "Nov", "Dez"];
export const ZEITRAEUME = [["30", "30 Tage"], ["90", "90 Tage"], ["jahr", "Schuljahr"]];
/* Das Schuljahr beginnt am 1. August */
export const beginn = (wahl, heute) => wahl === "jahr" ? `${+heute.slice(0, 4) - (heute.slice(5, 7) < "08")}-08-01` : plusTage(heute, 1 - wahl);

const montag = d => plusTage(d, -((wochentag(d) + 6) % 7));
export function rechne(zeilen, von, bis, nachMonat) {
  const da = zeilen.filter(z => z.status === "abgeholt"), umsatz = da.reduce((s, z) => s + z.summe_cent, 0);
  const abschnitt = d => nachMonat ? `${d.slice(0, 7)}-01` : montag(d);
  const verlauf = {}, artikel = {}, pausen = Object.fromEntries(Object.keys(PAUSEN).map(p => [p, 0]));
  for (let d = von; d <= bis; d = plusTage(d, 1)) verlauf[abschnitt(d)] = 0;   // auch Wochen ohne Verkauf zeigen
  for (const z of da) {
    verlauf[abschnitt(z.datum)] = (verlauf[abschnitt(z.datum)] ?? 0) + z.summe_cent;
    pausen[z.pause]++;
    for (const x of z.positionen) { const a = artikel[x.id] ??= { menge: 0, cent: 0 }; a.name = x.name; a.menge += x.menge; a.cent += x.menge * x.cent; }
  }
  return {
    anzahl: da.length, umsatz, schnitt: da.length ? Math.round(umsatz / da.length) : 0,
    verpasst: zeilen.length ? Math.round((zeilen.length - da.length) / zeilen.length * 100) : 0,
    verlauf: Object.entries(verlauf).sort(([a], [b]) => a.localeCompare(b)),
    artikel: Object.values(artikel).sort((a, b) => b.menge - a.menge || b.cent - a.cent || a.name.localeCompare(b.name, "de")),
    pausen: Object.entries(pausen),
  };
}

const balken = (zeilen, einheit) => {
  const max = Math.max(1, ...zeilen.map(z => z[1]));
  return `<table class="balken"><tbody>${zeilen.map(([t, n]) => `<tr><th scope="row">${esc(t)}</th><td><i style="width:${n / max * 100}%"></i><span>${n}${einheit}</span></td></tr>`).join("")}</tbody></table>`;
};
function saeulen(verlauf, nachMonat) {
  const roh = Math.max(100, ...verlauf.map(v => v[1])) / 2, zehner = 10 ** Math.floor(Math.log10(roh));
  const schritt = [1, 1.5, 2, 2.5, 3, 4, 5, 7.5, 10].map(f => f * zehner).find(s => s >= roh), oben = schritt * 2;
  const name = d => nachMonat ? MONATE[+d.slice(5, 7) - 1] : datumKurz(d), jede = Math.ceil(verlauf.length / 6);
  const lang = d => nachMonat ? `${name(d)} ${d.slice(0, 4)}` : `Woche ab ${name(d)}`;
  return `<div class="saeulen"><div class="achse">${[oben, schritt, 0].map(c => `<span>${c / 100 % 1 ? eur(c) : `${c / 100} €`}</span>`).join("")}</div>
    <div class="flaeche">${verlauf.map(([d, c], i) => `<div class="s" tabindex="0" aria-label="${lang(d)}: ${eur(c)}"><i style="height:${c / oben * 100}%"></i><em>${lang(d)}<b>${eur(c)}</b></em>${i % jede ? "" : `<small>${name(d)}</small>`}</div>`).join("")}</div></div>
    <details><summary>Als Tabelle</summary><table class="tab"><tbody>${verlauf.map(([d, c]) => `<tr><th scope="row">${lang(d)}</th><td>${eur(c)}</td></tr>`).join("")}</tbody></table></details>`;
}

export function auswertungHtml(zeilen, wahl, heute, beispiel) {
  const nachMonat = wahl === "jahr", a = rechne(zeilen, beginn(wahl, heute), heute, nachMonat);
  const kachel = (t, w) => `<div class="card kachel"><span>${t}</span><b>${w}</b></div>`;
  return `${beispiel ? '<div class="hinweis"><b>Beispieldaten, keine echten Verkäufe.</b> So sieht die Auswertung aus, sobald Bestellungen abgeholt wurden. <button class="link" id="a-echt">Beispiel schließen</button></div>' : ""}
    <div class="kacheln">${kachel("Umsatz", eur(a.umsatz))}${kachel("Abgeholte Bestellungen", a.anzahl)}${kachel("Durchschnitt pro Bestellung", eur(a.schnitt))}${kachel("Nicht abgeholt", `${a.verpasst} %`)}</div>
    <div class="card"><h2>Umsatz pro ${nachMonat ? "Monat" : "Woche"}</h2>${saeulen(a.verlauf, nachMonat)}</div>
    <div class="zwei"><div class="card"><h2>Topseller</h2>${a.artikel.length ? balken(a.artikel.slice(0, 8).map(x => [x.name, x.menge]), "×") : '<p class="klein-text">Noch nichts verkauft.</p>'}</div>
    <div class="card"><h2>Beliebteste Pause</h2>${balken(a.pausen.map(([p, n]) => [`${p}. Pause (${PAUSEN[p].von})`, n]), "")}<p class="klein-text" style="margin-top:12px">Abgeholte Bestellungen</p></div></div>
    <p class="klein-text" style="margin-bottom:16px">Gezählt werden nur abgeholte Online-Bestellungen. Was ihr sonst im Bistro verkauft, steht in SumUp.</p>`;
}

/* Für Excel: Semikolon und Komma, wie es deutsche Einstellungen erwarten */
export const alsCsv = zeilen => ["Datum;Pause;Status;Artikel;Menge;Einzelpreis",
  ...zeilen.flatMap(z => z.positionen.map(x => [z.datum, z.pause, z.status === "abgeholt" ? "abgeholt" : "nicht abgeholt", `"${x.name.replace(/"/g, '""').replace(/^[=+\-@]/, "'$&")}"`, x.menge, (x.cent / 100).toFixed(2).replace(".", ",")].join(";")))].join("\r\n");

/* Erfundene Verkäufe für die Vorführung, bei jedem Aufruf dieselben */
export function beispielZeilen(von, heute) {
  let s = 7; const z = () => (s = s * 16807 % 2147483647) / 2147483647;
  const frei = festeSchliessungen(), zeilen = [];
  for (let d = von; d < heute; d = plusTage(d, 1)) for (const pause of ABHOLTAGE[wochentag(d)] ?? []) {
    if (faelltAus(d, pause, frei)) continue;
    for (let n = Math.floor(z() * (pause === 2 ? 5 : 3)); n > 0; n--) {
      const positionen = [...new Set(Array.from({ length: 1 + Math.floor(z() * 3) }, () => Math.floor(z() ** 2 * SORTIMENT.length)))]
        .map(i => SORTIMENT[(i * 11 + 15) % SORTIMENT.length]).map(p => ({ id: p.id, name: p.name, cent: p.cent, menge: 1 + Math.floor(z() * 2) }));
      zeilen.push({ datum: d, pause, status: z() < .06 ? "nicht_abgeholt" : "abgeholt", positionen, summe_cent: positionen.reduce((m, x) => m + x.menge * x.cent, 0) });
    }
  }
  return zeilen;
}

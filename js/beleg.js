/* Bestellbestätigung als PDF im Kassenzettel-Format */
import { datumVoll, eur } from "./ui.js";
import { PAUSEN } from "./kalender.js";

let laedt;
const bibliothek = () => laedt ??= new Promise((ok, nein) => {
  const s = document.createElement("script");
  s.src = "vendor/jspdf.umd.min.js";
  s.onload = () => ok(window.jspdf.jsPDF);
  s.onerror = () => { laedt = null; nein(new Error("PDF-Bibliothek nicht geladen")); };
  document.head.append(s);
});

export async function belegPdf(b) {
  const jsPDF = await bibliothek();
  const d = new jsPDF({ unit: "mm", format: [80, 112 + b.positionen.length * 8] });
  const euro = c => eur(c).replace("€", "EUR");
  let y = 10;
  const mitte = (t, gr, art = "normal", ab = 5) => { d.setFont("helvetica", art); d.setFontSize(gr); d.text(t, 40, y, { align: "center" }); y += ab; };
  const zeile = (l, r, art = "normal", gr = 8) => { d.setFont("helvetica", art); d.setFontSize(gr); const z = d.splitTextToSize(l, r ? 50 : 68); d.text(z, 6, y); if (r) d.text(r, 74, y, { align: "right" }); y += z.length * 4; };
  const strich = () => { d.setLineDashPattern([1, 1]); d.line(6, y - 2, 74, y - 2); y += 3; };

  mitte("RC SNACKBAR eSG", 12, "bold"); mitte("BESTELLBESTÄTIGUNG", 9, "bold", 4); mitte("Raiffeisen-Campus Dernbach", 7); strich();
  mitte("Abholcode", 8, "normal", 8); mitte(b.code.split("").join(" "), 22, "bold", 7); strich();
  zeile(`${b.name} (${b.klasse})`); zeile(`Bestellt am ${new Date(b.erstellt).toLocaleString("de-DE", { dateStyle: "short", timeStyle: "short", timeZone: "Europe/Berlin" })} Uhr`);
  zeile(`Abholung: ${datumVoll(b.datum)}, ${b.pause}. Pause (${PAUSEN[b.pause].von} Uhr)`, null, "bold"); y += 2; strich();
  b.positionen.forEach(p => zeile(`${p.menge}x ${p.name}`, euro(p.menge * p.cent)));
  y += 2; strich(); zeile("GESAMT", euro(b.summe_cent), "bold", 10); y += 3;
  mitte("Bezahlung bei Abholung im Bistro.", 7, "normal", 4); mitte("Bitte auf Verlangen vorzeigen.", 7);
  d.save(`Bestellung_${b.code}_${b.datum}.pdf`);
}

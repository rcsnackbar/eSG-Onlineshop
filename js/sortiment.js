/* Startsortiment. Im laufenden Betrieb ändert ihr Preise und Verfügbarkeit unter "Verwaltung";
   diese Liste füllt nur den Testbetrieb und die Datenbank beim ersten Einrichten. */
const p = (id, name, cent, kategorie, aktion = false) =>
  ({ id, name, cent, aktion_cent: null, kategorie, bild: `bilder/${id}.webp`, aktion, verfuegbar: true, bestand: null, angaben: null, inhalt: null });

/* Snack-Tüte: fertiges Paket aus mehreren Artikeln zum Festpreis */
const tuete = (id, name, cent, inhalt) => ({ ...p(id, name, cent, "Snack-Tüten"), bild: "", inhalt });
/* Tüten in einzelne Artikel zerlegen, zum Packen und für den Bestand: [{id, name, menge}] */
export const stuecke = positionen => positionen.flatMap(x => x.inhalt ? x.inhalt.map(t => ({ ...t, menge: x.menge })) : [x]);

export const KATEGORIEN = ["Snack-Tüten", "Riegel", "Süßes", "Snacks", "Traubenzucker", "Getränke"];
/* Die 14 Allergene, die in der EU gekennzeichnet werden müssen. Dieselbe Liste steht in supabase/schema.sql.
   Welche ein Artikel enthält, trägt das Team von der Packung ein. angaben: null = noch nicht geprüft. */
export const ALLERGENE = ["Gluten", "Krebstiere", "Eier", "Fisch", "Erdnüsse", "Soja", "Milch", "Schalenfrüchte", "Sellerie", "Senf", "Sesam", "Sulfite", "Lupinen", "Weichtiere"];
export const SORTIMENT = [
  p("pickup-original", "Pick Up Original", 50, "Riegel"),
  p("pickup-milk", "Pick Up Milk", 50, "Riegel"),
  p("pickup-caramel", "Pick Up Salted Caramel", 50, "Riegel"),
  p("corny-schoko-banane", "Corny Schoko Banane", 50, "Riegel"),
  p("corny-cookies", "Corny Cookies and Cream", 50, "Riegel"),
  p("corny-erdbeer", "Corny Erdbeer-Joghurt", 50, "Riegel"),
  p("corny-milch", "Corny Milch Classic", 50, "Riegel"),
  p("corny-dark-white", "Corny Milch Dark and White", 50, "Riegel"),
  p("ja-schoko-banane", "ja! Riegel Schokolade-Banane", 50, "Riegel"),
  p("ja-erdnuss", "ja! Riegel Erdnuss", 50, "Riegel"),
  p("ja-schoko", "ja! Riegel Schokolade", 50, "Riegel"),
  p("frucht-cranberry", "Fruchtschnitten Cranberry-Kirsch", 50, "Riegel"),
  p("frucht-waldfrucht", "Fruchtschnitten Waldfrucht", 50, "Riegel"),
  p("skittles-original", "Skittles Original", 100, "Süßes", true),
  p("skittles-sour", "Skittles Sour", 100, "Süßes", true),
  p("mm-crispy", "M&M Crispy", 150, "Süßes", true),
  p("mm-chocolate", "M&M Chocolate", 150, "Süßes", true),
  p("mm-peanut", "M&M Peanut", 150, "Süßes", true),
  p("himbeeren-dunkel", "Schoko Himbeeren dunkle Schokolade", 350, "Süßes"),
  p("himbeeren-hell", "Schoko Himbeeren helle Schokolade", 350, "Süßes"),
  p("bananenchips", "Bananenchips", 150, "Snacks", true),
  p("dinkel-paprika", "Dinkelbällchen Paprika", 150, "Snacks", true),
  p("dinkel-tomate", "Dinkelbällchen Tomate Karotte", 150, "Snacks", true),
  p("erdnuesse", "Erdnüsse", 120, "Snacks"),
  p("studentenfutter", "Studentenfutter", 120, "Snacks"),
  p("reiswaffel-schoko", "Reiswaffeln Schokolade", 100, "Snacks"),
  p("reiswaffel-weiss", "Reiswaffeln Weiße Schokolade", 100, "Snacks"),
  p("dextro-waldfrucht", "Dextro Waldfrucht", 150, "Traubenzucker"),
  p("dextro-pfirsich", "Dextro Pfirsich", 150, "Traubenzucker"),
  p("dextro-cola", "Dextro Cola", 150, "Traubenzucker"),
  p("dextro-kirsche", "Dextro Kirsche", 150, "Traubenzucker"),
  p("dextro-apfel", "Dextro Apfel", 150, "Traubenzucker"),
  p("dextro-orange", "Dextro Orange", 150, "Traubenzucker"),
  p("alpro-schoko", "Alpro Schokodrink", 150, "Getränke"),
  p("apfelsaft", "Apfelsaft", 200, "Getränke"),
  p("orangensaft", "Orangensaft", 200, "Getränke"),
  p("multivitaminsaft", "Multivitaminsaft", 200, "Getränke"),
  tuete("tuete-klassenarbeit", "Klassenarbeit überlebt", 300, ["dextro-cola", "studentenfutter", "corny-schoko-banane"]),
  tuete("tuete-fruehstueck", "Frühstück vergessen", 270, ["apfelsaft", "corny-milch", "frucht-waldfrucht"]),
  tuete("tuete-riegel", "Riegel-Trio", 130, ["pickup-original", "corny-cookies", "ja-erdnuss"]),
];

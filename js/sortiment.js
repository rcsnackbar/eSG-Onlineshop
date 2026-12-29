/* Startsortiment. Im laufenden Betrieb ändert ihr Preise und Verfügbarkeit unter "Verwaltung";
   diese Liste füllt nur den Testbetrieb und die Datenbank beim ersten Einrichten. */

/* Allergene, am 29.12.2026 online nachgeschlagen: enthält, Spuren, vegan, Quelle.
   Nur eintragen, was eine Quelle belegt. Fehlt ein Artikel hier, steht im Shop „noch nicht geprüft“.
   vegan ist nur true, wenn Hersteller oder Packung es ausdrücklich sagen. Halal war nirgends belegt.
   Vergleicht das Team einen Artikel mit der Packung, ersetzt dessen Eintrag diesen hier. */
const n = (allergene, spuren, vegan, quelle) => ({ allergene, spuren, vegan, halal: false, am: "2026-12-29", quelle });
const ANGABEN = {
  "pickup-original": n(["Gluten", "Milch", "Schalenfrüchte"], ["Eier"], false, "https://pickup.de/de/pickup-original"),
  "pickup-milk": n(["Gluten", "Milch", "Schalenfrüchte"], ["Eier"], false, "https://pickup.de/de/pick-up-choco-milk"),
  "pickup-caramel": n(["Gluten", "Milch", "Schalenfrüchte"], ["Eier"], false, "https://pickup.de/de/pick-up-salted-caramel"),
  "corny-schoko-banane": n(["Gluten", "Erdnüsse", "Milch"], ["Schalenfrüchte"], false, "https://corny.com/de/produkte/corny-classic/corny-classic-schoko-banane"),
  "corny-cookies": n(["Gluten", "Milch"], ["Schalenfrüchte", "Erdnüsse", "Eier"], false, "https://corny.com/de/produkte/corny-classic/corny-classic-cookies-cream"),
  "corny-erdbeer": n(["Gluten", "Milch"], ["Schalenfrüchte", "Erdnüsse"], false, "https://corny.com/de/produkte/corny-classic/corny-classic-erdbeer-joghurt"),
  "corny-milch": n(["Gluten", "Milch"], ["Schalenfrüchte", "Erdnüsse"], false, "https://corny.com/de/produkte/corny-milch/corny-milch-classic"),
  "corny-dark-white": n(["Gluten", "Milch"], ["Schalenfrüchte", "Erdnüsse"], false, "https://corny.com/de/produkte/corny-milch/corny-milch-dark-white"),
  "kinder-bueno": n(["Gluten", "Milch", "Schalenfrüchte", "Soja"], [], false, "https://www.kinder.com/de/de/kinder-bueno"),
  "ja-schoko-banane": n(["Gluten", "Milch"], ["Erdnüsse", "Schalenfrüchte", "Soja", "Sesam"], false, "https://www.rewe.de/shop/p/ja-muesli-riegel-schokolade-banane-8x25g/7224856"),
  "ja-erdnuss": n(["Gluten", "Erdnüsse", "Milch"], ["Schalenfrüchte", "Soja", "Sesam"], false, "https://www.rewe.de/shop/p/ja-muesli-riegel-erdnuss-suess-salzig-8x25g/9092513"),
  "ja-schoko": n(["Gluten", "Erdnüsse", "Milch"], ["Schalenfrüchte", "Soja", "Sesam"], false, "https://www.rewe.de/shop/p/ja-muesli-riegel-schokolade-8x25g/7228581"),
  "frucht-cranberry": n(["Gluten"], ["Soja", "Milch", "Erdnüsse", "Schalenfrüchte", "Sesam"], true, "https://www.rewe.de/shop/p/ja-fruchtschnitten-cranberry-kirsch-150g/8037873"),
  "frucht-waldfrucht": n(["Gluten"], ["Soja", "Milch", "Erdnüsse", "Schalenfrüchte", "Sesam"], true, "https://www.rewe.de/shop/p/ja-fruchtschnitten-waldfrucht-150g/8025570"),
  "skittles-original": n([], [], false, "https://www.rewe.de/shop/p/skittles-kaubonbons-fruits-38g/3137285"),
  "skittles-sour": n([], [], true, "https://www.rewe.de/shop/p/skittles-kaubonbons-crazy-sours-38g/3137237"),
  "mm-crispy": n(["Gluten", "Soja", "Milch"], ["Erdnüsse", "Schalenfrüchte"], false, "https://www.rewe.de/shop/p/m-m-s-crispy-281g/7339374"),
  "mm-chocolate": n(["Soja", "Milch"], ["Erdnüsse", "Schalenfrüchte"], false, "https://www.rewe.de/shop/p/m-m-s-chocolate-400g/9885276"),
  "mm-peanut": n(["Erdnüsse", "Milch", "Soja"], ["Schalenfrüchte"], false, "https://www.mueller.de/p/m-ms-peanut-45g-IPN2995732/"),
  "himbeeren-dunkel": n(["Soja"], ["Schalenfrüchte", "Milch"], false, "https://www.rossmann.de/de/lebensmittel-enerbio-ganze-himbeeren-in-zartbitterschokolade/p/4068134229823"),
  "himbeeren-hell": n(["Milch", "Soja"], ["Schalenfrüchte"], false, "https://www.rossmann.de/de/lebensmittel-enerbio-ganze-himbeeren-in-weisser-schokolade-mit-beerengeschmack/p/4068134229816"),
  "dinkel-paprika": n(["Gluten"], ["Milch"], true, "https://mogli.de/products/mogli-dinkel-baellchen-paprika"),
  "dinkel-tomate": n(["Gluten"], ["Milch", "Schalenfrüchte"], true, "https://mogli.de/products/mogli-dinkel-baellchen-tomate"),
  "erdnuesse": n(["Erdnüsse"], ["Schalenfrüchte"], true, "https://www.ueltje.de/products/erdnuesse-geroestet-gesalzen"),
  "studentenfutter": n(["Erdnüsse", "Schalenfrüchte"], [], false, "https://www.ueltje.de/products/studentenfutter-original-mit-rosinen"),
  "dextro-waldfrucht": n([], [], true, "https://dextro-energy.com/de-us/pages/faq"),
  "dextro-pfirsich": n([], [], true, "https://dextro-energy.com/de-us/pages/faq"),
  "dextro-cola": n([], [], true, "https://dextro-energy.com/de-us/pages/faq"),
  "dextro-kirsche": n([], [], true, "https://dextro-energy.com/de-us/pages/faq"),
  "dextro-apfel": n([], [], true, "https://dextro-energy.com/de-us/pages/faq"),
  "dextro-orange": n([], [], true, "https://dextro-energy.com/de-us/pages/faq"),
  "alpro-schoko": n(["Soja"], [], true, "https://www.alpro.com/de-de/products/drinks/soya-chocolate-250ml"),
  "apfelsaft": n([], [], false, "https://gueldenkron.de/marken/gueldenkron/apfel/"),
  "orangensaft": n([], [], false, "https://gueldenkron.de/marken/gueldenkron/orange-100/"),
  "multivitaminsaft": n([], [], false, "https://gueldenkron.de/marken/gueldenkron/multivitamin-50-mit-suessstoff/"),
};
const p = (id, name, cent, kategorie, aktion = false) =>
  ({ id, name, cent, aktion_cent: null, kategorie, bild: `bilder/${id}.webp`, aktion, ab: null, verfuegbar: true, bestand: null, angaben: ANGABEN[id] ?? null, inhalt: null });

/* Snack-Tüte: fertiges Paket aus mehreren Artikeln zum Festpreis */
const tuete = (id, name, cent, inhalt) => ({ ...p(id, name, cent, "Snack-Tüten"), bild: "", inhalt });
/* Tüten in einzelne Artikel zerlegen, zum Packen und für den Bestand: [{id, name, menge}] */
export const stuecke = positionen => positionen.flatMap(x => x.inhalt ? x.inhalt.map(t => ({ ...t, menge: x.menge })) : [x]);

export const KATEGORIEN = ["Snack-Tüten", "Riegel", "Süßes", "Snacks", "Traubenzucker", "Getränke"];
/* Die 14 Allergene, die in der EU gekennzeichnet werden müssen. Dieselbe Liste steht in supabase/schema.sql.
   angaben eines Artikels: null = noch nicht geprüft, mit quelle = online nachgeschlagen, ohne quelle = mit der Packung verglichen. */
export const ALLERGENE = ["Gluten", "Krebstiere", "Eier", "Fisch", "Erdnüsse", "Soja", "Milch", "Schalenfrüchte", "Sellerie", "Senf", "Sesam", "Sulfite", "Lupinen", "Weichtiere"];
/* Hier zeigt das Bild die ganze Packung, verkauft wird aber einzeln. Lädt das Team ein eigenes Foto hoch, verschwindet der Hinweis. */
export const PACKUNGSBILD = {
  "bilder/ja-schoko-banane.webp": "1 Riegel", "bilder/ja-erdnuss.webp": "1 Riegel", "bilder/ja-schoko.webp": "1 Riegel",
  "bilder/frucht-cranberry.webp": "1 Schnitte", "bilder/frucht-waldfrucht.webp": "1 Schnitte",
};
/* Riegel gehen einzeln über den Tresen. Das steht auch bei den Allergenen. */
export const einzelstueck = p => p.kategorie !== "Riegel" ? "" : /schnitte/i.test(p.name) ? "1 einzelne Schnitte" : "1 einzelnen Riegel";
export const SORTIMENT = [
  p("pickup-original", "Pick Up Original", 50, "Riegel"),
  p("pickup-milk", "Pick Up Milk", 50, "Riegel"),
  p("pickup-caramel", "Pick Up Salted Caramel", 50, "Riegel"),
  p("corny-schoko-banane", "Corny Schoko Banane", 50, "Riegel"),
  p("corny-cookies", "Corny Cookies and Cream", 50, "Riegel"),
  p("corny-erdbeer", "Corny Erdbeer-Joghurt", 50, "Riegel"),
  p("corny-milch", "Corny Milch Classic", 50, "Riegel"),
  p("corny-dark-white", "Corny Milch Dark and White", 50, "Riegel"),
  { ...p("kinder-bueno", "Kinder Bueno", 50, "Riegel", true), ab: "2027-01-11" },   // Aktion startet am 11.01.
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

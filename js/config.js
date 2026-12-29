/* ============ EINSTELLUNGEN – hier anpassen ============ */
export const CONFIG = {
  // Zugang zur Datenbank. Solange beide Felder leer sind, läuft der Shop im Testbetrieb
  // (alles bleibt nur im jeweiligen Browser). Der "publishable key" darf öffentlich sein.
  SUPABASE_URL: "",
  SUPABASE_KEY: "",

  // Formspree-Formular: Mail ans Team bei neuer Bestellung (ohne Namen und Klasse). Leer = aus.
  FORMSPREE_ID: "mvkznoep",

  // Bestellwert in Cent. In der Datenbank steht derselbe Wert in shop.einstellungen.
  MIN_CENT: 100,
  MAX_CENT: 2150,

  // „Das ist ein Geschenk“ an der Kasse. false = ausgeblendet, true = wieder da.
  VERSCHENKEN: false,

  // Bestand: bis zu so vielen Stück ist ein Artikel im Teambereich als knapp markiert
  KNAPP_AB: 5,
  // Sperre: ab 2 nicht abgeholten Bestellungen in 60 Tagen, 14 Tage lang. Auch in shop.einstellungen.
  SPERRE: { ab: 2, zeitraum: 60, tage: 14 },

  KLASSEN: ["5a", "5b", "6a", "6b", "7a", "7b", "8a", "8b", "9a", "9b", "MSS 1", "MSS 2", "MSS 3"],
};
export const TESTBETRIEB = !CONFIG.SUPABASE_URL || !CONFIG.SUPABASE_KEY;

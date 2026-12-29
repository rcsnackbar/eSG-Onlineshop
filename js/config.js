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

  KLASSEN: ["5a", "5b", "6a", "6b", "7a", "7b", "8a", "8b", "9a", "9b", "MSS 1", "MSS 2", "MSS 3"],
};
export const TESTBETRIEB = !CONFIG.SUPABASE_URL || !CONFIG.SUPABASE_KEY;

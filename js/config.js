/* ============ EINSTELLUNGEN – hier anpassen ============ */
export const CONFIG = {
  // Zugang zur Datenbank. Ohne Zugang oder auf dem eigenen Rechner (localhost) läuft der Shop im Testbetrieb
  // (alles bleibt nur im jeweiligen Browser). Der "publishable key" darf öffentlich sein.
  SUPABASE_URL: "https://piqjskdiwacaaragdake.supabase.co",
  SUPABASE_KEY: "sb_publishable_cJ6CAVUACx9H3HmzSXc47g_jrNZmBrb",

  // Formspree-Formular: Mail ans Team bei neuer Bestellung (ohne Namen und Klasse). Leer = aus, war "mvkznoep".
  // Aus wegen Datenschutz: US-Dienst, erfährt die IP-Adresse der Schüler. datenschutz.html passt sich von selbst an.
  // Zum Einschalten zusätzlich https://formspree.io in index.html oben bei connect-src eintragen. Dort steht auch die Adresse der Datenbank.
  FORMSPREE_ID: "",

  // Bestellwert in Cent. In der Datenbank steht derselbe Wert in shop.einstellungen.
  MIN_CENT: 100,
  MAX_CENT: 2150,

  // Bestellungen je Pause, Startwert für den Testbetrieb. Das Team ändert ihn unter „Öffnung“. Auch in shop.einstellungen.
  MAX_PAUSE: 5,

  // „Das ist ein Geschenk“ an der Kasse. false = ausgeblendet, true = wieder da.
  VERSCHENKEN: false,

  // Bestand: bis zu so vielen Stück ist ein Artikel im Teambereich als knapp markiert
  KNAPP_AB: 5,
  // Sperre: ab 2 nicht abgeholten Bestellungen in 60 Tagen, 14 Tage lang. Auch in shop.einstellungen.
  SPERRE: { ab: 2, zeitraum: 60, tage: 14 },

  // Plakat über den Aktionen, null = keins. Preis und Datum stehen fest im Bild: Ändert das Team
  // einen davon oder beendet die Aktion, verschwindet das Plakat von selbst.
  PLAKAT: { produkt: "kinder-bueno", cent: 50, ab: "2027-01-11", bild: "bilder/plakat-kinder-bueno.webp", text: "Kinder Bueno, 0,50 € pro Riegel, ab dem 11.01. erhältlich" },

  KLASSEN: ["5a", "5b", "6a", "6b", "7a", "7b", "8a", "8b", "9a", "9b", "MSS 1", "MSS 2", "MSS 3", "Lehrer"],
};
export const TESTBETRIEB = !CONFIG.SUPABASE_URL || !CONFIG.SUPABASE_KEY || ["localhost", "127.0.0.1"].includes(globalThis.location?.hostname);

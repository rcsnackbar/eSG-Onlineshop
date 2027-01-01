# RC Snackbar eSG – Onlineshop

Snacks vorbestellen, in der Pause im Bistro abholen, dort bezahlen: https://rcsnackbar.github.io/eSG-Onlineshop/

| Seite | Für wen |
|---|---|
| `index.html` | Schülerinnen und Schüler: mit Name und Klasse anmelden, bestellen, stornieren, Beleg als PDF. Dazu Snack der Woche, Snack-Tüten, Allergenfilter, nochmal bestellen und Wünsche fürs Sortiment |
| `team.html` | Team, Anmeldung mit Name und Code: Packliste, Ausgabe mit SumUp-Liste, Artikel mit Aktionen und Snack-Tüten, Bestand, Wünsche, Shop pausieren. Der Vorstand sieht zusätzlich Auswertung, freie Tage und Teamliste, Admins können freie Tage und Zugänge auch ändern |

## Abholzeiten

Eine Bestellung wird beim nächsten Packtermin gepackt und ist in den Pausen danach abholbar, bis der übernächste Packtermin fertig ist. Bestellschluss ist der Beginn des Packens. Pro Pause gehen höchstens 5 Bestellungen, stornierte zählen nicht. Die Zahl ändert das Team unter „Öffnung“.

| Packen | Abholung |
|---|---|
| Mo 14:00–15:00 | Mo 6. Pause, Di 1./2./6. Pause, Mi 1./2. Pause |
| Mi nach der 2. Pause | Mi 6. Pause, Do 1./2. Pause |
| Do nach der 2. Pause | Do 6. Pause, Fr 1./2. Pause, Mo 1./2. Pause |

Ferien und gesetzliche Feiertage in Rheinland-Pfalz sind bis April 2030 eingetragen (Quelle: [Bildungsministerium](https://bm.rlp.de/service/ferientermine)). An freien Tagen wird weder gepackt noch ausgegeben, und nichts bleibt länger als 7 Tage gepackt liegen, also nie über die Ferien. **Bewegliche Ferientage und Studientage legt die Schule fest. Ein Admin trägt sie unter „Öffnung“ ein.**

## Anmeldung

Schülerinnen und Schüler geben nur Name und Klasse ein. Das wird nicht geprüft: Theoretisch kann jemand unter fremdem Namen bestellen. Fremde Bestellungen sehen oder stornieren geht trotzdem nicht, weil jede Bestellung am Gerät hängt, auf dem sie aufgegeben wurde. Der Teambereich zeigt alle Namen und Bestellungen und ist deshalb mit einem Code geschützt.

Team-Codes haben 10 zufällige Zeichen und sind nur als bcrypt-Prüfwert gespeichert. Fehlversuche sind je Internetanschluss begrenzt, siehe „Anmeldeversuche“ unten. Ohne „7 Tage angemeldet bleiben“ endet die Anmeldung beim Schließen des Tabs, nach 30 Minuten ohne Eingabe (auch wenn der Tab danach wieder geöffnet wird) und spätestens nach 8 Stunden. Verlässt jemand das Team: Konto entfernen, bei einem gemeinsamen Konto unter „Team“ einen neuen Code erzeugen.

## Regeln im Shop

- **Allergene:** Für 35 von 37 Artikeln am 29.12.2026 bei Herstellern oder Händlern nachgeschlagen, die Quelle steht in `js/sortiment.js` und im Shop beim Artikel. Das Team vergleicht sie unter „Artikel“ mit der Packung, danach gilt dieser Eintrag. Ohne Angaben steht am Artikel „noch nicht geprüft“, und jeder Filter blendet ihn aus. Bitte nie schätzen.
- **Abholung:** mit Name und Klasse, es gibt keinen Abholcode.
- **Verschenken:** ist fertig, aber ausgeblendet. Einschalten mit `VERSCHENKEN: true` in `js/config.js`.
- **E-Mail:** Das Feld an der Kasse gibt es nur im Testbetrieb und zeigt eine Vorschau. Verschickt wird noch nichts.
- **Preise:** Aktionen laufen, bis das Team sie beendet. Der Snack der Woche endet von selbst. Der Vergleichspreis einer Snack-Tüte ist die Summe der einzelnen Artikel.
- **Erhältlich ab:** Artikel mit einem Datum sind vorher schon bestellbar, abholen kann man sie erst ab diesem Tag. Kinder Bueno startet so am 11.01.2027, das Plakat dazu steht in `js/config.js` unter `PLAKAT`.
- **Bestand:** Die Zahl trägt das Team von Hand ein, Bestellungen ändern sie nicht. 0 heißt ausverkauft.
- **Falsche Bestellungen:** Das Team storniert sie unter „Ausgabe“, der Platz in der Pause wird wieder frei. Jede Anmeldung kann höchstens 5 offene Bestellungen haben.
- **Nicht abgeholt:** Ab 2 Bestellungen in 60 Tagen ist der Name 14 Tage gesperrt. Weil Namen nicht geprüft werden, kann das auch Unschuldige treffen. Das Team hebt die Sperre unter „Ausgabe“ auf. Ausgefallene Termine zählen nicht.
- **Auswertung:** Zählt nur abgeholte Online-Bestellungen. 60 Tage nach dem Abholtermin löscht die Datenbank jede Bestellung, auch aus der Auswertung. Deshalb Anfang des Monats „Letzter Monat“ als CSV laden und intern ablegen, Namen stehen nicht darin.

- **Erklärung:** Bei der ersten Anmeldung zeigen Shop und Teambereich eine kurze Anleitung, später steht sie ganz unten. Nach dem Abmelden erscheint sie wieder, damit an gemeinsamen Laptops auch die nächste Person sie sieht. Wer die Sperre in `js/config.js` ändert, passt auch den Text in `index.html` an.

- **Eigene Bestellungen:** Oben auf den Namen tippen zeigt alle Bestellungen mit ihrem Stand, aber nur auf dem Gerät, auf dem sie aufgegeben wurden, und nur bis zum Abmelden. Weil Namen nicht geprüft werden, könnte sonst jeder fremde Bestellungen lesen.
- **Packen:** Die Häkchen je Artikel bleiben auf dem Gerät, auf dem gepackt wird. Erst „Gepackt“ sehen alle.
- **Ausgabe:** Öffnet sich ab 10 Minuten vor der Pause von selbst, wenn es dafür Bestellungen gibt.
- **Änderungsverlauf:** 90 Tage lang steht unter „Artikel“, „Verlauf“, wer welchen Artikel geändert hat, mit „Rückgängig“. Bestand und „ausverkauft“ sind nicht dabei.
- **Kurzanleitung:** `anleitung.html`, eine A4-Seite. Ändern sich Pausen oder Packzeiten, dort anpassen.

## Datenschutz, Impressum und AGB

`datenschutz.html` und `impressum.html` sind noch nicht von der Schule freigegeben. Fehlende Angaben stehen dort als „folgt in Kürze“ (`class="folgt"`): Träger mit Vertretung, Telefon, Register- und Steuernummer, datenschutzbeauftragte Person. Sind alle ersetzt, verschwindet auch der Hinweis oben. **Speichert der Shop etwas Neues oder kommt ein Dienst dazu (zum Beispiel Brevo), dort mit ändern.** Die Fristen stehen in `shop.aufraeumen()` und in `datenschutz.html`.

Bestellen heißt im Shop „reservieren“: Gekauft wird erst beim Bezahlen im Bistro. Knopf und AGB müssen dazu passen. Die Mail ans Team über Formspree ist aus (`FORMSPREE_ID` in `js/config.js`).

## Langsames WLAN und Schullaptops

Die Papiertüte ist ein vorab gerendertes 3D-Modell (`werkzeug/tuete.py`, eingebaut in `js/beutel.js`). Bilder sind zusammen rund 0,5 MB groß. Oben Sichtbares und die zuletzt bestellten Artikel laden zuerst, der Rest beim Scrollen. Beim zweiten Besuch kommen die Bilder aus dem Speicher des Geräts (`sw.js`). Ladeanimationen stehen in `js/laden.js`, sie erscheinen erst, wenn etwas spürbar dauert. Im Testbetrieb zeigt sie der Knopf „Langsames WLAN ausprobieren“ in der gelben Leiste oben.

Der Shop zeigt beim Öffnen sofort den letzten Stand vom Gerät und lädt den neuen dahinter (`merk` in `js/daten.js`). Vor der Kasse wird immer frisch geladen. Das Herz bei Wünschen, die Statusknöpfe und der Schalter „Vorrätig“ reagieren sofort und springen zurück, wenn das Speichern scheitert. **Die Bestellung selbst gilt erst als bestätigt, wenn die Datenbank sie angenommen hat.** Der Teambereich fragt alle 20 Sekunden nur die Bestellungen ab, alles andere alle 2 Minuten. Zusätzliche Datenbank-Indizes sind gemessen und bringen bei dieser Größe nichts.

**Bildrechte:** Die Produktbilder stammen von Herstellern und Händlern, eine Erlaubnis liegt nicht vor. Vor dem Start klären oder durch eigene Fotos ersetzen. Bei den ja!-Riegeln und Fruchtschnitten zeigt das Bild noch die ganze Packung.

## Testbetrieb und echter Betrieb

Der Shop nutzt das Supabase-Projekt „eSG Onlineshop“ in Frankfurt (Organisation „RC Snackbar“, kostenloser Tarif). Zugang steht in `js/config.js`. Der „publishable key“ darf öffentlich sein, die Tabellen sind von außen gesperrt.

Auf dem eigenen Rechner (`localhost`) und ohne Zugang läuft der Shop im **Testbetrieb**: Alles funktioniert, bleibt aber im jeweiligen Browser. So landet beim Ausprobieren nichts in der echten Datenbank.

Datenbank neu aufsetzen: im SQL-Editor `supabase/schema.sql`, dann `supabase/seed.sql` ausführen, danach `select shop.admin_anlegen('Vorname Nachname');` Die Antwort ist der Code. Das geht nur in einer leeren Datenbank. **Änderungen an diesen Dateien wirken nicht von selbst**, sie müssen zusätzlich in Supabase ausgeführt werden. Einen Ordner `supabase/migrations` gibt es absichtlich nicht: Die GitHub-Verbindung von Supabase würde ihn beim Mergen automatisch einspielen.

**Sicherung:** Im kostenlosen Tarif macht Supabase keine Sicherungen. Admins laden deshalb unter „Team“ eine Datei herunter, am besten einmal im Monat. Sie enthält Artikel mit Fotos, Preise, Öffnung, Wünsche und abgeschlossene Verkäufe, aber keine Namen, Klassen, offenen Bestellungen und Zugänge. Zurückspielen: Datenbank wie oben neu aufsetzen (ohne `seed.sql`), im SQL-Editor `select shop.einspielen('…');` mit dem Inhalt der Datei zwischen den Anführungszeichen ausführen (einfache Anführungszeichen im Inhalt verdoppeln), dann `shop.admin_anlegen`. `tests/datenbank.test.mjs` spielt genau das durch.

**Anmeldeversuche:** Nach 10 falschen Codes für einen Namen wartet der Internetanschluss höchstens 10 Minuten. Geräte, auf denen dieser Zugang schon mit „7 Tage angemeldet bleiben“ benutzt wurde, sind ausgenommen, damit niemand das Team zur Pause aussperren kann.

Kostenlose Supabase-Projekte pausieren, wenn sie etwa eine Woche nicht benutzt werden, zum Beispiel in den Ferien. Vor dem ersten Schultag dann im Supabase-Dashboard auf „Restore“ klicken.

## Ändern

- **Preise, Artikel, Aktionen, Tüten, Teammitglieder, freie Tage:** im Teambereich, nicht im Code.
- **Neues Produktbild:** beim Artikel auf „Bearbeiten“ und ein Foto auswählen. Es wird automatisch verkleinert. Zu jeder WebP-Datei in `bilder/` gehört eine kleine Fassung mit gleichem Namen in `bilder/klein/` (höchstens 300 × 165 Pixel, Plakat 720 breit, Qualität 82). Tauschst du eine Datei unter gleichem Namen aus, ändere beide und erhöhe `STAND` in `sw.js`, sonst zeigen Geräte das alte Bild.
- **Pausen, Packtermine, Ferien:** in `js/kalender.js` und in der Datenbank (Tabellen im Schema `shop`). Ein Test prüft, dass beide gleich rechnen.
- **Klassen, Bestellwert:** `js/config.js`, Bestellwert auch in `shop.einstellungen`.

Lokal starten: `python3 -m http.server`, dann http://localhost:8000. Tests: `npm test` (mit `PGURL=postgres://…` auch die Datenbank).

## Ausliefern

Jeder Merge auf `main` geht von selbst über GitHub Pages live, normalerweise nach etwa einer Minute. Den Stand zeigt der Reiter „Actions“ unter „pages build and deployment“. Bleibt ein Lauf dort in der Warteschlange hängen, läuft der Shop mit der vorigen Version weiter. Der nächste Merge liefert dann alles zusammen aus.

# RC Snackbar eSG – Onlineshop

Snacks vorbestellen, in der Pause im Bistro abholen, dort bezahlen: https://rcsnackbar.github.io/eSG-Onlineshop/

| Seite | Für wen |
|---|---|
| `index.html` | Schülerinnen und Schüler: mit Name und Klasse anmelden, bestellen, stornieren, Beleg als PDF |
| `team.html` | Team, Anmeldung mit Name und Code: Packliste, Ausgabe mit SumUp-Liste, Artikel als ausverkauft markieren. Admins zusätzlich: Preise, freie Tage und Teammitglieder |

## Abholzeiten

Eine Bestellung wird beim nächsten Packtermin gepackt und ist in den Pausen danach abholbar, bis der übernächste Packtermin fertig ist. Bestellschluss ist der Beginn des Packens.

| Packen | Abholung |
|---|---|
| Mo 14:00–15:00 | Mo 6. Pause, Di 1./2./6. Pause, Mi 1./2. Pause |
| Mi nach der 2. Pause | Mi 6. Pause, Do 1./2. Pause |
| Do nach der 2. Pause | Do 6. Pause, Fr 1./2. Pause, Mo 1./2. Pause |

Ferien und gesetzliche Feiertage in Rheinland-Pfalz sind bis April 2030 eingetragen (Quelle: [Bildungsministerium](https://bm.rlp.de/service/ferientermine)). An freien Tagen wird weder gepackt noch ausgegeben, und nichts bleibt länger als 7 Tage gepackt liegen, also nie über die Ferien. **Bewegliche Ferientage und Studientage legt die Schule fest. Ein Admin trägt sie unter „Freie Tage“ ein.**

## Anmeldung

Schülerinnen und Schüler geben nur Name und Klasse ein. Das wird nicht geprüft: Theoretisch kann jemand unter fremdem Namen bestellen. Fremde Bestellungen sehen oder stornieren geht trotzdem nicht, weil jede Bestellung am Gerät hängt, auf dem sie aufgegeben wurde. Der Teambereich zeigt alle Namen und Bestellungen und ist deshalb mit einem Code geschützt.

## Testbetrieb und echter Betrieb

Solange in `js/config.js` kein Datenbankzugang steht, läuft der Shop im **Testbetrieb**: Alles funktioniert, bleibt aber im jeweiligen Browser. Echte Bestellungen kommen so nicht an.

Echter Betrieb einrichten:

1. Bei [Supabase](https://supabase.com) ein kostenloses Projekt anlegen, Region Frankfurt.
2. Im SQL-Editor zuerst `supabase/schema.sql`, dann `supabase/seed.sql` ausführen.
3. Ersten Admin anlegen: `select shop.admin_anlegen('Vorname Nachname');` Die Antwort ist der Code.
4. Projekt-URL und „publishable key“ in `js/config.js` eintragen. Der Schlüssel darf öffentlich sein, die Tabellen sind von außen gesperrt.

Kostenlose Supabase-Projekte pausieren, wenn sie etwa eine Woche nicht benutzt werden, zum Beispiel in den Ferien. Vor dem ersten Schultag dann im Supabase-Dashboard auf „Restore“ klicken.

## Ändern

- **Preise, Artikel, Teammitglieder, freie Tage:** im Teambereich, nicht im Code.
- **Neues Produktbild:** Datei in `bilder/` hochladen und den Dateinamen beim Artikel eintragen.
- **Pausen, Packtermine, Ferien:** in `js/kalender.js` und in der Datenbank (Tabellen im Schema `shop`). Ein Test prüft, dass beide gleich rechnen.
- **Klassen, Bestellwert:** `js/config.js`, Bestellwert auch in `shop.einstellungen`.

Lokal starten: `python3 -m http.server`, dann http://localhost:8000. Tests: `npm test` (mit `PGURL=postgres://…` auch die Datenbank).

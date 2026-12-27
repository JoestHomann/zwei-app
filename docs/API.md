# API-Vertrag (v0.1.0)

Alle Endpunkte sind same-origin unter `/api`. POST mit JSON (`Content-Type: application/json`, erlaubte `Origin`), Antwort JSON; Fehler `{error: "..."}` mit HTTP-Status. Private Antworten `Cache-Control: no-store`; undurchsichtige 30-Tage-Sitzung als HttpOnly-Cookie, in Produktion zusätzlich Secure. Das Backend ermittelt die Identität aus der Sitzung, nie aus dem Body.

## Öffentliche Endpunkte
- `GET /health`: Betriebs-/Registrierungsstatus ohne Kontodaten, einschließlich `emailVerificationRequired=true`.
- `POST /register`: `{name,email,password,code?}`; Passwort 12–128 Zeichen. Code zur privaten Registrierungsfreigabe getrennt von Partnercode. Antwort `{ok:true,verificationRequired:true}` und kein gültiges Sitzungscookie. Für eine neue Adresse wird ein Bestätigungslink per E-Mail veranlasst. Bereits registrierte Adressen erhalten dieselbe Antwort.
- `POST /login`: `{email,password}`. Korrektes Passwort und verifizierte E-Mail führen zu einer neuen Sitzung; vorheriges Cookie widerrufen. Bei korrektem Passwort für ein unbestätigtes Konto `{ok:true,verificationRequired:true}` ohne gültiges Sitzungscookie und erneute Bestätigungsmail innerhalb der Sendelimits.
- `POST /verify-email`: `{token,password}`. Einmaliger Bestätigungslink (24 Stunden) und bisheriges Konto-Passwort bestätigen gemeinsam die Adresse. Erfolgreich `{ok:true}`; vorherige Sitzungen und Kontolinks werden widerrufen. Anschließend normal anmelden.
- `POST /recover`: `{email}` → `{ok:true}` für registrierte und unbekannte gültige Adressen. Nur bestätigte Konten erhalten einen Wiederherstellungslink. Keine Änderung der Sitzung oder des Kontos.
- `POST /reset-password`: `{token,password,passwordConfirmation}`. Einmaliger Wiederherstellungslink (30 Minuten), neues Passwort 12–128 Zeichen, identische Bestätigung. Erfolgreich `{ok:true}`, alle alten Sitzungen und Kontolinks werden atomar widerrufen. Eine separate E-Mail informiert über die Änderung. Anschließend normal anmelden.

Verifizierungs- und Wiederherstellungstoken werden mit 256 Bit Zufall erzeugt und ausschließlich als SHA-256-Digest in SQLite gespeichert. Links verwenden die konfigurierte Origin und ein URL-Fragment; Token werden ausschließlich im JSON-Body des entsprechenden POST-Endpunkts übergeben. Neue Links sind pro Konto und Zweck auf einen pro Minute und drei pro Stunde begrenzt. Öffentliche Auth-Endpunkte sind zusätzlich IP-begrenzt. Akzeptierte Registrierungs- und Wiederherstellungsanfragen haben eine einheitliche Mindestantwortzeit. Der Versand erfolgt unabhängig von der HTTP-Antwort; Mailfehler geben keine Informationen über registrierte Adressen preis.

## Sitzung und Kontext
- `GET /dashboard`: optionaler Header `X-Zwei-Actor` verhindert Kontoübernahme in einer alten Ansicht. Enthält `me` inklusive `emailVerifiedAt`, `pair` (oder `null`), `workouts`, `activityTotals`, `weights`, `routines`, `dates`, `meals`, `checkins`, `encouragements`.
- Jeder authentifizierte Schreibzugriff **inklusive Abmelden** und `GET /export` bindet das Konto über `X-Zwei-Actor: <me.id>` sowie die Paarbindung über `X-Zwei-Pair: <pair.id>` oder `none`. Abweichung → 409, keine Mutation.
- `POST /logout`: `{}`; Sitzung widerrufen.
- `POST /account/delete`: `{password}`; bestätigte Löschung des eigenen Kontos. Paar auflösen; Partner behält eigene Daten.
- `GET /export`: eigene personenbezogene Inhalte als JSON, ohne Partnergewicht oder Partnerinhalte. Nicht automatisch weitergeleitet.

## Paarbindung
- `POST /pair/invite`: `{}` → `{code,expiresAt,invite}`. Code zufällig, 24 Stunden, einmalig. Klartext nur bei Erstellung, in DB nur Digest.
- `POST /pair/join`: `{code}`. Maximal zwei Konten je Paar, Transaktion. Kein Drittkonto.
- `POST /pair/disconnect`: `{}`. Entfernt gemeinsame Paar-Domänen; eigene Trainings/Routinen werden privat und nicht automatisch erneut geteilt.
- `POST /pair/goal`: `{goalMinutes,reunionDate,goalDays?}`. Wochenziel `1..10080` Minuten oder `null`; neue Paare starten ohne Minutenziel, bestehende behalten ihr bisheriges Ziel. Optionales Wiedersehen als Datum `YYYY-MM-DD` oder `null`, Tagesziel `1..7` oder `null`. Die gemeinsamen Einstellungen können beide Mitglieder ändern, letzte bestätigte Speicherung gewinnt. `pair.goalUpdatedAt` enthält den Zeitpunkt der letzten Speicherung (UTC-ISO oder `null` für ältere Daten).
- `POST /journey`: `{startDay,targetMinutes}`. Start als ziviles Datum; `targetMinutes=null` entfernt den symbolischen Weg. Fortschritt sind alle explizit geteilten Aktivitätsminuten seit dem Startdatum; kein GPS.

## Persönliche Inhalte
- `POST /profile`: `{name}` aktualisiert den eigenen Anzeigenamen (1..80 Zeichen nach Trimmen). Eine verbundene Person sieht den Namen im Dashboard.
- `POST /personal-goal`: `{minutes,shared?,expected?}`. `minutes=1..10080` oder `null`. `shared=true` gibt den Zielwert für die aktuelle Paarbindung frei. Ohne ausdrückliche Freigabe bleibt das Ziel privat. `expected:{minutes,shared}` ist optional und verhindert das Überschreiben einer zwischenzeitlich geänderten Einstellung (409). Entfernen des Ziels oder Trennung widerruft auch die Freigabe. `me.personalGoalMinutes` und `me.personalGoalShared` sind die eigenen Einstellungen; `pair.partner.sharedGoalMinutes` ist ausschließlich der ausdrücklich für dieses Paar freigegebene Zielwert oder `null`. Die privaten Trainingsminuten des Partners bleiben verborgen.
- `POST /weight-goal`: `{kg}` setzt ein selbst gewähltes privates Ziel (20..500 kg, auf Gramm gerundet) oder entfernt es mit `kg=null`. Nur `me.weightGoalKg` und der eigene Datenexport enthalten diesen Wert. Es gibt keinen Standardwert und keine Freigabemöglichkeit.
- `POST /workouts`: `{kind,minutes,date,shared}`. Trainingstitel, Minuten 1..1440, ziviles Datum und expliziter Boolean. Eigene alte Einträge `POST /workouts/:id` mit `{shared}` freigeben/widerrufen; `DELETE /workouts/:id` nur Eigentümer.
- `POST /workouts/:id`: `{kind,minutes,date,expected:{kind,minutes,date,shared}}` bearbeitet eine eigene Aktivität mit denselben Validierungsregeln wie bei der Erstellung. `expected` enthält die ursprünglich geladenen Angaben inklusive Freigabestatus; eine zwischenzeitliche Änderung führt zu 409. Freigabestatus und ID bleiben bei der Bearbeitung erhalten. Persönliche und gemeinsame Summen berücksichtigen die geänderten Angaben unmittelbar.
- `POST /weights`: `{kg,date}`, privat. `DELETE /weights/:id` nur Eigentümer. Keine automatische Gewichtsvorgabe.
- `POST /routines`: `{kind,date,checked,shared}` mit `kind=movement|food|rest`. Teilen setzt `checked=true` und bestehende Bindung voraus. Abwählen oder Widerruf entfernt gemeinsame Sichtbarkeit.
- `POST /checkins`: `{mood,date}`; bewusst geteiltes freiwilliges Signal.
- `POST /encouragements`: `{text}`; dauerhaftes, im aktuellen Paar sichtbares In-App-Signal. High Five verwendet `High Five! 🙌`. Pro Sender und aktueller Paarbindung maximal ein Signal je 30 Sekunden und zehn innerhalb von 24 Stunden, sonst 429 ohne zusätzlichen Eintrag. Keine externe Push-Nachricht.

## Sport-Dates
- `POST /dates`: `{title,date,minutes}`, Termin als kanonischer UTC-ISO-String (`YYYY-MM-DDTHH:mm:ss.sssZ`). Minuten 1..240. Anlegen → `proposed`.
- `POST /dates/:id`: `{action,expectedDate,expectedRevision}`. Aktionen `accept|decline|cancel|complete|ready|unready`. Nur Empfänger kann annehmen/ablehnen. Absagen/Verschieben verboten, wenn bereits eine Person abgeschlossen hat. Bereitschaft läuft nach 15 Minuten ab, kein impliziter Online-Status. `complete` je Konto, nach beiden abgeschlossen.
- `reschedule` als dieselbe Route mit zusätzlich `{date,minutes}`: erhöht Terminrevision, macht Vorschlag des ändernden Mitglieds, erfordert erneute Zustimmung und entfernt alte Bereitschaft. Alte Terminaktionen werden abgewiesen. Lokaler Countdown wird niemals als Workout erfasst.
- Kalenderexport entsteht lokal im Browser erst nach frisch bestätigtem Termin; ICS ohne Teilnehmende, keine Einladung.

## Koch-Dates
- `POST /meals`: `{title,date,notes}`; Datum heute bis etwa ein Jahr im Voraus, Notiz optional. Ersteller startet `planned`, andere Person `undecided`.
- `POST /meals/:id`: `{state,expectedRevision}`. `planned|cooked|skipped|undecided`; jeweils eigene Revision. Alte Aktionen werden abgelehnt.
- `DELETE /meals/:id`: nur Ersteller, löscht gemeinsamen Plan nach UI-Bestätigung.

## Datenumfang und Kalender
Eigene und geteilte Trainingshistorien jeweils bis 500 neueste Zeilen; Diagramm/Minutenziel aggregieren alle aktuellen Wochen unabhängig vom Listenlimit. Gewichtsverlauf bis 500 Einträge, Paardomänen begrenzte aktuelle Historie. Vollständiger eigener Datenexport ohne Listenlimit. Wochen basieren auf Montag–Sonntag und lokalen zivilen Datumseinträgen. Für unterschiedliche Zeitzonen ist eine explizite gemeinsame Team-Zeitzone eine spätere Erweiterung; Sport-Dates verwenden UTC und werden lokal dargestellt.

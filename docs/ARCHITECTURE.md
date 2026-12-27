# ZWEI – Architektur und Weiterentwicklung

## Leitprinzipien
Zwei selbstständige Konten, eine freiwillige Verbindung. Ein gemeinsames Ziel soll motivieren, nicht zu Gewichtsvergleichen, Druck oder Ranglisten führen. Private Gesundheitsdaten gehören ausschließlich der Person, die sie erfasst. Eine neue Verbindung darf niemals Zugriff auf die Daten der alten Verbindung erhalten.

## Release-Architektur
Dieser Release ist eine responsive, installierbare **Progressive Web App (PWA)**, die auf iOS und Android über den Browser zum Home-Bildschirm hinzugefügt werden kann. Frontend und API nutzen die gleiche Origin. Node.js 24 stellt HTTP und SQLite ohne Drittanbieter-Laufzeitpakete bereit. Die Oberfläche nutzt modulare JavaScript-, CSS- und HTML-Dateien; API-Client, Ansichten, Datum/Statistik und Kalendererzeugung sind getrennt. Serverseitig sind Validierung, kryptografische Grundfunktionen, Konten, Initialmigrationen, Routinen und symbolischer Weg separate Module. Der Store koordiniert Transaktionen und die gemeinsame Dashboard-Projektion. Siehe `API.md`. Es gibt keinen echten gemeinsamen Offline-Modus, keine Browser- Speicherung von Gesundheitsdaten und keine Hintergrund-Push-Nachrichten. Eine native App mit Expo und servergestützter SecureStore-Anmeldung bleibt eine mögliche weitere Iteration.

## Erweiterungsrichtlinien
- Neue Domänen wie Routinen, neue sportliche Formate, Erinnerungen und Geräteintegration jeweils als nachvollziehbare vertikale Erweiterung mit Backend-Validierung, UI, Tests und Dokumentation.
- API-Verträge explizit dokumentieren. Neue Felder abwärtskompatibel hinzufügen; Änderungen an der DB über getestete Migrationen und Backups.
- Für gesundheitsbezogene Daten keine automatische Freigabe und keine Wettbewerbsmetriken. Inhalte beim Anzeigen als Text verarbeiten, nicht als HTML.
- Jeder Schreibzugriff erfordert eine verifizierte Sitzung und überprüft das erwartete Konto und ggf. die erwartete Paarbindung. Niemals einen vom Client übermittelten fremden Benutzer als Anmeldeidentität übernehmen.
- Mehrgerätebetrieb: Konflikte minimieren, relevante Versionsprüfung hinzufügen, parallele Schreibvorgänge testen. Wiederholte Anfragen nicht automatisch als Erfolg behandeln.
- SQLite ist bewusst für kleine private Nutzung gedacht: ein Serverprozess, lokales persistentes Volume. Vor Skalierung auf mehrere Instanzen auf PostgreSQL migrieren, mit echten Transaktions- und Migrationsprüfungen. Kein gemeinsam gemountetes SQLite-Netzlaufwerk.
- Vor größerem Rollout: unabhängige Sicherheitsprüfung, E-Mail-Verifizierung und sicherer Kontowiederherstellungsprozess, Datenschutzkonzept, Lösch- und Retentionregeln, getestete Datensicherung, tatsächliche physische iOS-/Android-Abnahme, Monitoring ohne sensible Ereignisdaten.

## Designreferenz und Produktforschung
`PRODUCT-REFERENCE.md` ist das ursprüngliche Produkt-Briefing (Wunschumfang, nicht Zusicherung implementierter Funktionen). Inspiration: Paired (kurze tägliche Gespräche), Fitandem (unterschiedliche Routinen, ein Team), Finch (ermutigende kleine Gesten) und OneStreak (gemeinsame Motivation). ZWEI verbindet diese Ideen mit Sport- und Koch-Dates, unabhängiger Teilnahme sowie privaten persönlichen Fortschritten. Referenzen: https://www.paired.com/frequently-asked-questions ; https://fitandem.com/workout-partner-app/ ; https://fitandem.com/shared-fitness-streaks/ ; https://help.finchcare.com/hc/en-us/articles/37780369483533-Sending-Good-Vibes ; https://www.onestreak.fit/ . Kein Code oder Design einer dieser Apps wurde kopiert.

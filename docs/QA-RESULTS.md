# QA – ZWEI v0.1.0 (27.12.2026)

Bei der letzten Abnahme ist der ursprüngliche lokal getestete Expo-/Express-Stand aus dem temporären Arbeitsverzeichnis verschwunden. Er konnte aus dem verfügbaren Backup nicht wiederhergestellt werden. Diese Architektur wurde daraufhin neu als mobile PWA mit Node/SQLite aufgebaut. Frühere Testergebnisse gelten **nicht** für diesen neu aufgebauten Quellstand. Folgende Ergebnisse beziehen sich auf die mit diesem Paket ausgelieferte Implementierung.

## Live-Abnahme im Chromium-Browser
Echte Anwendung, tatsächliche HTTP-Schnittstelle, temporäre Datenbank, zwei separate synthetische Konten. Smartphone-Breiten 320, 390 und 430 CSS-Pixel. Keine persönlichen Gesundheitsdaten.

- Anmeldung, Kontowechsel, zeitlich begrenzte Einladung und Partnerverbindung.
- Konto A: 18 Minuten privat und 88,5 kg privat. Konto B: 37 Minuten geteilt, anschließend 13 privat. A sieht 18, B sieht 50 persönliche Minuten und **beide sehen 37 gemeinsame Minuten**; B sieht A's Gewicht nicht.
- 8-Wochen-Grafik mit exakt 37 Minuten in aktueller Woche und zugänglicher Textalternative.
- Sport-Date erstellt, angenommen, Bereitschaft und die unabhängigen Abschlüsse beider Konten. Lokaler Countdown Start/Pause/Reset. Keine automatische Bewegungsgutschrift.
- Koch-Date mit gemeinsamer Einkaufsnotiz. A und B markieren getrennt „Gekocht“, beide Zustände sichtbar. Ermutigung wird im anderen Konto angezeigt.
- Live-Ansichten bei 320/390/430 px; Status-Label bei 320 px als Regression korrigiert.
- Zweite vollständige Live-Runde: private Routine, ausdrückliche Freigabe zweier verschiedener Routinen; gemeinsames Ziel zeigt 1 von 3 plus „Heute verbunden!“, Widerruf → sofort 0 von 3. Persönliches 100-Minuten-Ziel nur im eigenen Konto.
- Vorlage Telefon-Spaziergang, Vorschlag 18:00/20 Min., Annahme, Änderung auf 19:30/30 Min., erneute Bestätigung durch andere Person, Countdown 30:00. Kalendereintrag in tatsächlichem Browser als ICS heruntergeladen; UTC 18:30–19:00, keine Teilnehmenden. Eigener JSON-Export tatsächlich heruntergeladen und auf private Eigendaten geprüft.
- Passwortfalsche Kontolöschung im Browser abgewiesen, korrekte Löschung erfolgreich; überlebendes Konto ist unverändert und die frühere Routine privat.

## Automatisierte Tests
`npm run check` führt Syntaxprüfung sowie Node-Test-Runner aus. Backend echte HTTP-Tests mit frisch erzeugten DBs; Authentifizierung, Sitzung, Paarbindung, private/geteilte Daten, Export, Freigabe und Widerruf, Konto löschen, Produktionsrichtlinien, Fremd-Origin und fehlerhafte Eingaben. Zusätzlich Zeit-/Fortschrittslogik und Backup-Snapshot-Test. 15 automatisierte Tests bestanden (mehrere umfangreiche HTTP-Szenarien in den Tests), inklusive Wachstumstest mit >500 Einträgen, Migrations- und Backup-Test. Formatierung und Syntaxprüfung bestanden.

## Nicht geprüft
Physische iPhone-/Android-Installation, echter mobiler Safari, Betrieb hinter produktivem TLS-Reverse-Proxy, öffentlicher Fernzugriff, Langzeitbetrieb unter hoher Last. Keine App-Store-Binärdatei. Native Expo-Bundle-Tests des verloren gegangenen Stands werden nicht als Tests dieser PWA gezählt.

## Abnahme aus dem tatsächlichen Release-Archiv
- Frische Extraktion einer generierten ZIP in separates Verzeichnis. CRC, SHA256-Manifest (alle 39 Dateien) und kein Datenbank-/Geheimnisinhalt bestätigt. `npm ci`: eine Entwicklungsabhängigkeit installiert. `npm run check`: formatierter Code, Syntax in 24 JS-Dateien, alle 15 Tests erfolgreich.
- Aus dem entpackten Release (nicht dem Entwicklungscheckout) per lokaler Testvorschau gestartet. Zwei neue synthetische Konten, Einladung und Paarbindung erfolgreich. Symbolischer Weg zum Wiedersehen mit Ziel 100 Min.; 32 explizit geteilte Minuten → 32/100 bei beiden Konten. Koch-Date eingerichtet und beide getrennten Teilnahmen bestätigt. 320px-Layout mit sichtbarer Erfolgsmeldung bei weit gescrolltem Formular. **PASS**.
- Nach diesem Test wurde ausschließlich Dokumentation ergänzt bzw. präzisiert; Anwendungscode unverändert.

# ZWEI · Gemeinsam fit

**Zwei Städte. Ein Team.** Eine mobile App für Paare in Fernbeziehungen, die gemeinsam aktiv bleiben möchten, ohne dabei den persönlichen Fortschritt miteinander vergleichen zu müssen.

## Starten

Voraussetzung: Node.js 24+. Keine externen Laufzeitpakete erforderlich; Prettier dient nur der reproduzierbaren Entwicklungsprüfung.

```sh
npm ci
npm run check
npm start
```

Öffne **http://127.0.0.1:3000**. In Windows PowerShell kann `npm.cmd` anstelle von `npm` nötig sein. Für den lokalen Test der Paarfunktion zwei Browserprofile oder ein normales und ein privates Fenster öffnen und je ein neues Testkonto erstellen. Einladungs-Code im Profil erzeugen und im zweiten Konto eingeben. Keine realen Gewichts- oder Gesundheitsdaten im unsicheren Entwicklerbetrieb erfassen.

## Auf iPhone und Android

ZWEI ist in diesem Paket eine installierbare Progressive Web App mit echter serverseitiger Datenspeicherung, kein rein visueller Prototyp. Auf eurem gemeinsamen HTTPS-Host könnt ihr die App in Safari/Chrome öffnen und zum Home-Bildschirm hinzufügen. Zwei voneinander unabhängige Konten synchronisieren ihre ausdrücklich geteilten Inhalte über denselben Backend-Server. Die Verbindung über zwei Städte erfordert einen erreichbaren Server, nicht lediglich lokales WLAN.

## Funktionen

- Vier mobile Bereiche: Heute, Aktivität, Zusammen, Profil.
- Persönliches Trainingstagebuch mit Bearbeitung und Filtern für die aktuelle Woche sowie private/geteilte Einträge. Optionale private Gewichtsaufzeichnungen.
- Zwei separate Konten, Einladung über zeitlich begrenzten, einmaligen Code und Trennung der Paarverbindung.
- Gemeinsame Bewegungszeit, freiwilliges gemeinsames Wochenziel, gemeinsame Tage und Wiedersehens-Countdown. Symbolischer Weg zum Wiedersehen, nur bewusst freigegebene Minuten zählen.
- Kleine tägliche Routinen: Bewegung, bewusst essen, Erholung, mit freiwilliger separater Freigabe. Persönliches Wochenziel mit optionaler Freigabe des Zielwerts; private Bewegungsminuten bleiben privat.
- Freiwilliges, ausschließlich privates Gewichtsziel und bearbeitbarer Anzeigename im Profil.
- Sport-Dates mit Vorlagen, Vorschlag/erneuter Bestätigung nach Änderung, Bereitschaftssignal, getrenntem Abschluss, lokalem Timer und Kalenderdatei.
- Koch-Dates mit Rezept-/Einkaufsnotiz sowie separaten Teilnahmezuständen.
- Gemeinsame Check-ins und positive unterstützende Botschaften, mit direktem High Five auf der Startseite und Sendelimit.
- Datenschutz: geteilte Aktivitäten widerrufbar; kein Zugriff auf Gewicht des Partners; Datenexport des eigenen Kontos. Passwortbestätigte Kontolöschung.

## Server-Konfiguration

| Umgebungsvariable | Standard / Bedeutung |
|---|---|
| `HOST` | `127.0.0.1` (für lokalen Zugriff) |
| `PORT` | `3000` |
| `ZWEI_DB` | `data/zwei.sqlite` (sicheres persistentes lokales Verzeichnis) |
| `NODE_ENV` | `production` für produktive Nutzung |
| `ZWEI_ORIGIN` | Exakte öffentliche HTTPS-Origin in Produktion, z. B. `https://zwei.example.net` |
| `ZWEI_REGISTRATION_CODE` | Optional bei lokaler Entwicklung. In Produktion ohne Code neue Registrierungen geschlossen. Mindestens 16 Zeichen in Produktion; zufällige lange Zeichenfolge wählen und getrennt von Partner-Einladungscode behandeln. |

Die öffentlich erreichbare Origin muss TLS nutzen; der interne Node-Port bleibt privat und ist nur für Reverse Proxy/Host erreichbar. Keine Kosten, Serverkonten oder DNS-Einträge wurden angelegt. Siehe [DEPLOYMENT](docs/DEPLOYMENT.md).

## Projektstruktur

```text
server/       HTTP-Schnittstelle, Authentifizierung, Datenbank-/Domänenlogik, Integrationstests
web/          Mobile UI, API-Client, Domänenberechnungen, Installationsmanifest, statische Assets
scripts/      Syntaxprüfung, isolierte Smartphone-QA, SQLite-Backup, Release-Paket
tests/       Automatisierte zusätzliche Prüfungen
docs/        Architektur, API-Vertrag, Betrieb, Produktreferenz und QA-Ergebnisse
```

`npm run check` prüft Formatierung, JavaScript-Syntax und führt instrumentierte Tests aus. `npm run dev` startet ausschließlich den disponiblen synthetischen lokalen QA-Server mit Smartphone-Rahmen. Nicht öffentlich betreiben; Produktionsserver ist `npm start`. `npm run backup --` siehe Betriebshandbuch. `npm run package` erzeugt eine neue ZIP mit SHA256-Manifest (Linux/macOS mit zip/unzip).

## Status und Grenzen

Private Beta, keine medizinische Beratung, keine App-Store-Veröffentlichung, keine Zertifizierung. Benachrichtigungen, Gerätesynchronisierung mit HealthKit/Health Connect, E-Mail-Verifizierung, Passwortwiederherstellung und vollständig offline synchronisierte Daten sind nicht enthalten. Vor einer produktiven Nutzung sind tatsächliche Geräteabnahme, erreichbares HTTPS-Hosting, gesicherte Datenbank, Zugriffsschutz und eine weitere Sicherheitsprüfung nötig. ZWEI ist bewusst so strukturiert, dass diese Funktionen in eigenen, getesteten Schritten ergänzt werden können.

Das konkrete Testprotokoll der **gelieferten** Version steht in `docs/QA-RESULTS.md`.

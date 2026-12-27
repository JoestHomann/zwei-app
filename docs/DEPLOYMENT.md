# Installation und privates Hosting

## Lokal ausprobieren
Node.js 24 oder neuer installieren. In Windows PowerShell bei Skriptbeschränkung stattdessen `npm.cmd` verwenden. Im Verzeichnis mit `package.json`:

```sh
npm ci
npm run check
npm run dev
```

Öffne http://127.0.0.1:4173/__qa-mobile.html (oder den konfigurierten Port). Das synthetische Testpostfach unter http://127.0.0.1:4173/__qa-mail.html zeigt lokale Bestätigungs- und Wiederherstellungsmails. Es versendet keine E-Mails und ist ausschließlich im lokalen QA-Server mit disponibler Datenbank verfügbar. Erstelle zwei separate Testkonten, z. B. in normalen und privaten Browserfenstern. Auf einem Gerät kann eine private Sitzung nicht wie eine dauerhaft separate zweite PWA installiert werden; echte Partner verwenden jeweils ihr eigenes Konto und Gerät.

## Von Stuttgart und einer anderen Stadt gemeinsam nutzen
Dafür muss derselbe Server für beide erreichbar sein. Eine lokale Entwickleradresse über das Heim-WLAN genügt nicht. Empfohlen: ein privater eigener Host mit festem HTTPS-Namen, geschlossenem Anmeldezugang und privatem persistentem Datenverzeichnis. Niemals Port 3000/uneingeschränktes HTTP mit Gesundheitsdaten im Internet freigeben. Ein Reverse Proxy mit TLS soll die öffentliche HTTPS-Origin an den lokalen Node-Prozess leiten. Beispiel für einen bestehenden privaten Linux-Host (die Domain muss euch gehören; Platzhalter ersetzen):

```sh
export NODE_ENV=production
export HOST=127.0.0.1
export PORT=3000
export ZWEI_ORIGIN=https://zwei.example.net
export ZWEI_DB=/privater/persistenter/pfad/zwei.sqlite
# Aus einem privaten Geheimnisspeicher laden, mindestens 16 Zeichen:
export ZWEI_REGISTRATION_CODE='<zufälliger-langer-privater-Code>'
export ZWEI_SMTP_HOST=smtp.example.net
export ZWEI_SMTP_PORT=587
export ZWEI_SMTP_USER='<smtp-benutzer>'
export ZWEI_SMTP_PASSWORD='<aus-geheimnisspeicher>'
export ZWEI_MAIL_FROM='zwei@example.net'
npm ci --omit=dev
npm start
```

Beispiel Caddy-Konfiguration (nicht live getestet):

```caddyfile
zwei.example.net {
  reverse_proxy 127.0.0.1:3000
}
```

Nach Erstellung und E-Mail-Bestätigung eurer zwei Konten `ZWEI_REGISTRATION_CODE` entfernen, Server neu starten und damit Registrierungen schließen. Die SMTP-Konfiguration bleibt für Bestätigungen und Passwortwiederherstellung aktiv. Weitere Konfiguration siehe README und API-Vertrag. Nicht in mehreren Prozessen auf dieselbe Datei schreiben. Der Server wurde nicht öffentlich bereitgestellt, es ist kein Hosting-Abo gebucht.

## E-Mail-Versand und bestehende Konten

- Der SMTP-Dienst muss die konfigurierte Absenderadresse zum Versand zulassen. Port 587 erfordert STARTTLS; Port 465 verwendet TLS direkt. Zertifikatsprüfung ist aktiv. SMTP-Zugangsdaten ausschließlich im Geheimnisspeicher des Hosts verwalten.
- `ZWEI_ORIGIN` ist die tatsächliche öffentliche HTTPS-Adresse und erzeugt alle Kontolinks. Nach dem Einrichten des Dienstes mit einem eigenen Testkonto sowohl Bestätigung als auch Passwortwiederherstellung und Zustellung der Änderungsbenachrichtigung testen.
- Beim ersten Start nach diesem Update werden bestehende Konten als noch unbestätigt übernommen und ihre alten Sitzungen beendet. Alle persönlichen Daten und Paarbindungen bleiben erhalten. Die nächste Anmeldung mit dem bisherigen Passwort veranlasst die E-Mail-Bestätigung. Automatische Passwortwiederherstellung setzt eine zuvor bestätigte Adresse voraus. Sichere ein Backup vor dem ersten Start.
- Ein fehlgeschlagener SMTP-Versand erzeugt eine generische Servermeldung ohne Adresse und Token. Bei Zustellproblemen SMTP-Konfiguration und Maildienst prüfen. Ein erneuter Versuch ist innerhalb der Sendelimits möglich; unerledigte Links verfallen automatisch.

## Auf dem Smartphone installieren
- iPhone: HTTPS-URL in Safari öffnen, Teilen → Zum Home-Bildschirm. Danach über das Symbol starten.
- Android: HTTPS-URL in Chrome öffnen, Menü → App installieren bzw. Zum Startbildschirm hinzufügen.
- Mit je eigenem Konto anmelden, im Profil Code erzeugen und dem Partner manuell mitteilen. Die Einladung ist keine automatische Nachricht.

Die Installation über den Home-Bildschirm ist keine App-Store-Veröffentlichung und kein signiertes IPA oder APK. Physische Geräte müssen separat abgenommen werden, insbesondere Safari-Eingabefelder, sichere Sitzungen, Home-Bildschirm-Verhalten, Tastatur, Safe Areas, Netzwerkunterbrechung und Uhrzeit.

## Backups
Datenbankverzeichnis auf regelmäßig gesichertem, verschlüsseltem Speicher und nur für den Serverbenutzer zugänglich halten. Zielverzeichnis vorher sicher anlegen. Nicht einzelne SQLite-WAL-Dateien manuell kopieren. Der mitgelieferte Backup-Befehl erstellt konsistenten, separaten SQLite-Snapshot und verweigert Überschreiben:

```sh
npm run backup -- backup /pfad/zur/live.sqlite /privates/backup-2026-12-27.sqlite
npm run backup -- verify /privates/backup-2026-12-27.sqlite
```

Restore: zuerst isolierten Testserver mit einer **Kopie** des Snapshots starten, Integrität und Kontozugriff prüfen. Für echten Restore Server stoppen, ursprüngliche Datenbank und eventuell vorhandene Seitendateien sicher weglegen, getesteten Snapshot in neues Datenverzeichnis übernehmen und Server bewusst neu starten. Backups verschlüsseln, Zugriff beschränken, alte Kopien gemäß einer vereinbarten Aufbewahrungsfrist löschen. Keine Sicherung als öffentliche ZIP verteilen.

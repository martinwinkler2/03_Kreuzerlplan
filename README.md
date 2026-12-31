# Kreuzerlplan

Web-App zum Zeichnen von Schaltprogrammen (Kreuzerlplänen) für Nockenschalter. Sie läuft lokal für einen Benutzer, speichert in PostgreSQL und gibt den Plan als A4-PDF aus.

## Starten (Windows)

Voraussetzung: Node.js ab Version 20.12 und eine laufende PostgreSQL-Datenbank.

1. `Kreuzerlplan starten.cmd` doppelklicken.
2. Beim ersten Mal öffnet sich die Datei `.env`. Dort hinter `PGPASSWORD=` das Datenbankpasswort eintragen und speichern.
3. Der Browser öffnet http://localhost:5210. Zum Beenden das Startfenster schließen.

Auf anderen Systemen: `.env.example` als `.env` kopieren, dann `npm ci` und `npm start`.

Die Datei `.env` mit dem Passwort bleibt lokal und ist in `.gitignore` eingetragen. Das Schema `MWI01` und die Tabelle `kreuzerlplaene` legt die App beim ersten Start an. Ein vorhandenes Schema wird auch als `mwi01` erkannt.

## Bedienung

| Eintrag | So geht es |
|---|---|
| Kreuz | In ein Feld klicken, nochmals klicken entfernt es |
| Unterbrechungsfreie Verbindung | Senkrecht über die Felder ziehen, oder Werkzeug „Verbindung“ und zwei Felder klicken |
| Brücke | Zwei Klemmen nacheinander klicken. Zwischen oberer und unterer Reihe entsteht ein Querverweis |
| Rückzug | In der Spalte „Rückzug“ die Stellung klicken, die zurückfedert, dann die Zielstellung |
| Schlüssel abziehbar | In die Spalte „Schlüssel abziehbar“ klicken |

Zwischenzeilen (Leerzeilen zwischen zwei Stellungen, etwa für Wischkontakte) gibt es bei 20° und 30°.

## Aufbau

- `oeffentlich/modell.js`: Datenmodell und Prüfung, gemeinsam für Browser und Server
- `oeffentlich/zeichnung.js`: zeichnet den Plan für Bildschirm und PDF aus derselben Formenliste
- `oeffentlich/app.js`: Bedienung
- `server/`: HTTP-Server (nur auf dem eigenen Rechner erreichbar) und Datenbankzugriff

Tests: `npm test`. Der Datenbanktest läuft nur mit `TEST_DB=1` und gesetzten `PG…`-Variablen einer Testdatenbank.

Noch nicht enthalten: die Sonderregeln der DK-Reihe (zwei Pläne, normal und gedrückt).

Mitgeliefert: jsPDF (MIT) und IBM Plex Sans Condensed (SIL OFL 1.1), Lizenzen in `oeffentlich/vendor/`.

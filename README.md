# Kreuzerlplan

Web-App zum Zeichnen, Speichern und Ausgeben von Kreuzerlplänen für Nockenschalter. Läuft lokal im Browser, für einen Benutzer, ohne Anmeldung und ohne Internet.

## Starten

Doppelklick auf `Kreuzerlplan starten.cmd`. Das schwarze Fenster offen lassen, Schließen beendet die App. Benötigt Node.js ab Version 18 und eine laufende PostgreSQL-Datenbank.

Die Zugangsdaten stehen in `Postgre Datenbank.txt` im übergeordneten Ordner. Nur diese Datei gilt, sie gehört nicht ins Repository:

```
Host: localhost
Port: 5432
User: …
Passwort: …
Datenbank: …
SCHEMA: …
```

Schema und Tabelle `kreuzerlplaene` legt die App bei Bedarf selbst an. Fehlt `node_modules` (etwa nach einem frischen Klon), holt die Startdatei die Abhängigkeit `pg` einmalig aus dem Internet.

## Aufbau

- `public/plan.js`: Regeln und Daten eines Plans, gemeinsam für Browser und Server
- `public/zeichnung.js`: Zeichnung in Millimetern und Trefferprüfung für Mausklicks
- `public/ausgabe.js`: gibt dieselbe Zeichnung als SVG (Bildschirm) oder PDF aus
- `public/app.js`: Bedienung
- `server/`: lokaler Webserver (nur 127.0.0.1, ab Port 5230) und Datenbankzugriff
- `werkzeug/schriften.py`: erzeugt Schriften und Breitentabelle neu, nur bei einem Schriftwechsel nötig

## Tests

`npm test`. Die Datenbankprüfung läuft nur, wenn `KREUZERLPLAN_TESTZUGANG` auf eine Zugangsdatei für eine Testdatenbank zeigt.

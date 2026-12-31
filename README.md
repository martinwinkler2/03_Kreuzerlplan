# Kreuzerlplan

Web-App zum Zeichnen, Speichern und Ausgeben von Kreuzerlplänen für Nockenschalter. Läuft lokal im Browser, mit Anmeldung und ohne Internet.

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

Schema und die Tabellen `kreuzerlplaene` und `benutzer` legt die App bei Bedarf selbst an. Fehlt `node_modules` (etwa nach einem frischen Klon), holt die Startdatei die Abhängigkeit `pg` einmalig aus dem Internet.

## Benutzer

- Beim ersten Start legt die App den ersten Benutzer an. Er ist Verwalter und bekommt alle Pläne, die noch keinen Besitzer haben.
- Weitere Benutzer registrieren sich auf der Anmeldeseite selbst, immer ohne Verwalterrechte.
- Verwalter legen ebenfalls Benutzer an, setzen Passwörter neu und sperren Benutzer (Klick auf den eigenen Namen, „Benutzer verwalten“).
- Jeder Benutzer sieht nur seine eigenen Pläne, auch Verwalter. Die Trennung gilt in der App: Wer die Zugangsdaten der Datenbank kennt, kann dort alles lesen.
- Nach dem Login erscheint eine Übersicht der eigenen Pläne, sofern es schon welche gibt.
- Passwörter stehen nur als scrypt-Hash in der Tabelle. Hat der einzige Verwalter sein Passwort vergessen, setzt `node server/passwort.js "Benutzername"` ein neues.

## Aufbau

- `public/plan.js`: Regeln und Daten eines Plans, gemeinsam für Browser und Server
- `public/zeichnung.js`: Zeichnung in Millimetern und Trefferprüfung für Mausklicks
- `public/ausgabe.js`: gibt dieselbe Zeichnung als SVG (Bildschirm) oder PDF aus
- `public/app.js`: Bedienung
- `server/`: lokaler Webserver (nur 127.0.0.1, ab Port 5230) und Datenbankzugriff
- `server/anmeldung.js`: Passwortprüfung und Sitzungen (nur im Speicher, 12 Stunden ohne Aktivität)
- `werkzeug/schriften.py`: erzeugt Schriften und Breitentabelle neu, nur bei einem Schriftwechsel nötig

## Tests

`npm test`. Die Datenbankprüfung läuft nur, wenn `KREUZERLPLAN_TESTZUGANG` auf eine Zugangsdatei für eine Testdatenbank zeigt.

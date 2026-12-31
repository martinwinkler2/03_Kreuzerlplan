// Notfall, wenn niemand mehr Benutzer verwalten kann:  node server/passwort.js "Benutzername"
// Setzt ein neues Zufallspasswort und hebt eine Sperre auf.
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { Datenbank } from './datenbank.js';
import { verschluesseln } from './anmeldung.js';
import { DATEINAME } from './zugang.js';

const db = new Datenbank(process.env.KREUZERLPLAN_ZUGANG || fileURLToPath(new URL(`../../${DATEINAME}`, import.meta.url)));
try {
  const b = await db.benutzerNachName(process.argv[2] || '');
  if (!b) {
    console.log(`Diesen Benutzer gibt es nicht. Vorhanden: ${(await db.benutzerListe()).map((x) => x.name).join(', ') || 'noch keiner'}`);
    process.exitCode = 1;
  } else {
    const passwort = randomBytes(9).toString('base64url');
    await db.benutzerAendern(b.id, { passwort: await verschluesseln(passwort), gesperrt: false });
    console.log(`Neues Passwort für ${b.name}: ${passwort}\nBitte nach der Anmeldung unter dem Benutzernamen ändern.`);
  }
} catch (e) { console.error(e.message); process.exitCode = 1; } finally { await db.schliessen(); }

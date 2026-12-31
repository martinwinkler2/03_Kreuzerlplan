// Liest die Zugangsdaten aus „Postgre Datenbank.txt“. Nur diese Datei gilt.
import { readFile } from 'node:fs/promises';

export const DATEINAME = 'Postgre Datenbank.txt';
export class Meldung extends Error {} // Fehlertext, der so angezeigt werden darf

const FELDER = { host: 'host', port: 'port', user: 'user', benutzer: 'user', passwort: 'password', password: 'password', datenbank: 'database', database: 'database', schema: 'schema' };

export function lesen(text) {
  const z = {};
  for (const zeile of text.replace(/^\uFEFF/, '').split(/\r?\n/)) {
    const m = /^\s*([^:=]+?)\s*[:=]\s*(.*?)\s*$/.exec(zeile);
    const feld = m && FELDER[m[1].toLowerCase()];
    if (feld && m[2]) z[feld] = m[2];
  }
  const fehlend = Object.entries({ host: 'Host', port: 'Port', user: 'User', password: 'Passwort', database: 'Datenbank', schema: 'SCHEMA' }).filter(([f]) => !z[f]).map(([, n]) => n);
  if (fehlend.length) throw new Meldung(`In „${DATEINAME}“ fehlt: ${fehlend.join(', ')}.`);
  z.port = Number(z.port);
  if (!Number.isInteger(z.port) || z.port < 1 || z.port > 65535) throw new Meldung(`Der Port in „${DATEINAME}“ ist keine gültige Zahl.`);
  return z;
}

export async function zugangLaden(pfad) {
  let roh;
  try { roh = await readFile(pfad); } catch { throw new Meldung(`Die Datei „${DATEINAME}“ fehlt. Sie muss im selben Ordner liegen wie der Ordner „Kreuzerlplan“.`); }
  let text = roh.toString('utf8');
  if (text.includes('\uFFFD')) text = roh.toString('latin1');
  return lesen(text);
}

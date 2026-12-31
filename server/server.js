import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pruefen } from '../public/plan.js';
import { Meldung } from './zugang.js';
import { kopieName } from './datenbank.js';
import { Sitzungen, passwortStimmt, verschluesseln } from './anmeldung.js';

const OEFFENTLICH = fileURLToPath(new URL('../public/', import.meta.url));
const TYPEN = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.ttf': 'font/ttf', '.txt': 'text/plain; charset=utf-8', '.svg': 'image/svg+xml' };
export const KENNUNG = 'kreuzerlplan-3';

class Anfragefehler extends Meldung { constructor(status, text) { super(text); this.status = status; } }

async function koerper(req) {
  const teile = []; let n = 0;
  for await (const t of req) { n += t.length; if (n > 1e6) throw new Anfragefehler(413, 'Der Plan ist zu groß.'); teile.push(t); }
  try { return JSON.parse(Buffer.concat(teile).toString('utf8')); } catch { throw new Anfragefehler(400, 'Die Anfrage ist unlesbar.'); }
}
function planAus(daten) {
  let plan;
  try { plan = pruefen(daten?.plan); } catch (e) { throw new Anfragefehler(400, e.message); }
  if (!plan.bezeichnung) throw new Anfragefehler(400, 'Bitte eine Bezeichnung eintragen.');
  return plan;
}
const gefunden = (p) => { if (!p) throw new Anfragefehler(404, 'Diesen Plan gibt es in der Datenbank nicht.'); return p; };

function nameAus(daten) {
  const n = typeof daten?.name === 'string' ? daten.name.trim().normalize('NFC') : '';
  if (!n || n.length > 60 || /[\u0000-\u001f]/.test(n)) throw new Anfragefehler(400, 'Bitte einen Benutzernamen mit höchstens 60 Zeichen eintragen.');
  return n;
}
function neuesPasswort(p) {
  if (typeof p !== 'string' || p.length < 8 || p.length > 200) throw new Anfragefehler(400, 'Das Passwort muss mindestens 8 Zeichen lang sein.');
  return verschluesseln(p);
}
const nachAussen = ({ id, name, verwalter }) => ({ id, name, verwalter });

async function api(db, sitzungen, req, res, pfad) {
  const ist = (methode, p) => req.method === methode && pfad === p;
  if (ist('GET', '/api/app')) return { kennung: KENNUNG };

  // ---------- Ohne Anmeldung ----------
  const sitzung = sitzungen.lesen(req);
  const ich = sitzung && await db.benutzerZurSitzung(sitzung);
  const anmelden = (b) => { sitzungen.beenden(req); res.setHeader('Set-Cookie', sitzungen.beginnen(b)); return { benutzer: nachAussen(b) }; };
  if (ist('GET', '/api/sitzung')) return ich ? { benutzer: nachAussen(ich) } : { benutzer: null, einrichten: !(await db.gibtBenutzer()) };
  if (ist('POST', '/api/einrichten')) {
    const daten = await koerper(req), n = nameAus(daten);
    const b = await db.ersterBenutzer(n, await neuesPasswort(daten.passwort));
    if (!b) throw new Anfragefehler(409, 'Es gibt schon einen Benutzer. Bitte die Seite neu laden und anmelden.');
    return anmelden(b);
  }
  if (ist('POST', '/api/registrieren')) {
    const daten = await koerper(req), n = nameAus(daten);
    if (!(await db.gibtBenutzer())) throw new Anfragefehler(409, 'Es gibt noch keinen Benutzer. Bitte die Seite neu laden und den ersten anlegen.');
    return anmelden(await db.benutzerAnlegen(n, await neuesPasswort(daten.passwort), false));
  }
  if (ist('POST', '/api/sitzung')) {
    const daten = await koerper(req), n = nameAus(daten);
    if (sitzungen.gebremst(n)) throw new Anfragefehler(429, 'Zu viele falsche Versuche. Bitte 30 Sekunden warten.');
    const b = await db.benutzerNachName(n);
    if (!(await passwortStimmt(String(daten.passwort ?? '').slice(0, 200), b?.passwort))) { sitzungen.fehlversuch(n); throw new Anfragefehler(403, 'Benutzer oder Passwort ist falsch.'); }
    if (b.gesperrt) throw new Anfragefehler(403, 'Dieser Benutzer ist gesperrt.');
    sitzungen.gelungen(n);
    return anmelden(b);
  }
  if (ist('DELETE', '/api/sitzung')) { res.setHeader('Set-Cookie', sitzungen.beenden(req)); return {}; }

  // ---------- Nur angemeldet ----------
  // Die Seite nennt ihren Benutzer: Meldet sich in einem anderen Fenster jemand anders an, landet nichts beim Falschen.
  const seite = req.headers['x-benutzer'];
  if (!ich || (seite && seite !== ich.id)) throw new Anfragefehler(401, 'Bitte zuerst anmelden. Dazu die App in einem neuen Fenster öffnen und dieses Fenster offen lassen.');
  if (ist('PUT', '/api/passwort')) {
    const daten = await koerper(req);
    if (sitzungen.gebremst(ich.name)) throw new Anfragefehler(429, 'Zu viele falsche Versuche. Bitte 30 Sekunden warten.');
    const b = await db.benutzerNachName(ich.name);
    if (!(await passwortStimmt(String(daten?.alt ?? '').slice(0, 200), b?.passwort))) { sitzungen.fehlversuch(ich.name); throw new Anfragefehler(403, 'Das bisherige Passwort ist falsch.'); }
    await db.benutzerAendern(ich.id, { passwort: await neuesPasswort(daten.neu) });
    sitzungen.alleBeenden(ich.id, req);
    return {};
  }
  if (pfad.startsWith('/api/benutzer')) {
    if (!ich.verwalter) throw new Anfragefehler(403, 'Nur Verwalter dürfen Benutzer verwalten.');
    if (ist('GET', '/api/benutzer')) return db.benutzerListe();
    if (ist('POST', '/api/benutzer')) {
      const daten = await koerper(req), n = nameAus(daten);
      return db.benutzerAnlegen(n, await neuesPasswort(daten.passwort), daten.verwalter === true);
    }
    const nr = /^\/api\/benutzer\/(\d{1,18})$/.exec(pfad)?.[1];
    if (nr && req.method === 'PUT') {
      const daten = await koerper(req);
      if (nr === ich.id) throw new Anfragefehler(400, 'Den eigenen Benutzer bitte über „Passwort ändern“ bearbeiten.');
      const aenderung = { ...(daten?.passwort !== undefined && { passwort: await neuesPasswort(daten.passwort) }), ...(typeof daten?.gesperrt === 'boolean' && { gesperrt: daten.gesperrt }) };
      const b = await db.benutzerAendern(nr, aenderung);
      if (!b) throw new Anfragefehler(404, 'Diesen Benutzer gibt es nicht.');
      if (aenderung.passwort || aenderung.gesperrt) sitzungen.alleBeenden(b.id);
      return b;
    }
  }

  if (pfad === '/api/plaene' && req.method === 'GET') return db.liste(ich.id);
  if (pfad === '/api/plaene' && req.method === 'POST') return db.anlegen(ich.id, planAus(await koerper(req)));
  const m = /^\/api\/plaene\/(\d{1,18})(\/kopie)?$/.exec(pfad);
  if (m && !m[2] && req.method === 'GET') return gefunden(await db.lesen(ich.id, m[1]));
  if (m && !m[2] && req.method === 'PUT') {
    const daten = await koerper(req), plan = planAus(daten);
    if (!Number.isInteger(daten.fassung)) throw new Anfragefehler(400, 'Die Anfrage ist unvollständig.');
    const p = await db.aendern(ich.id, m[1], daten.fassung, plan);
    if (p) return p;
    gefunden(await db.lesen(ich.id, m[1]));
    throw new Anfragefehler(409, 'Dieser Plan wurde inzwischen in einem anderen Fenster geändert.');
  }
  if (m && m[2] && req.method === 'POST') {
    const plan = pruefen(gefunden(await db.lesen(ich.id, m[1])).inhalt);
    plan.bezeichnung = kopieName(plan.bezeichnung);
    return db.anlegen(ich.id, plan);
  }
  throw new Anfragefehler(404, 'Unbekannte Anfrage.');
}

export function erstelleServer(db) {
  const sitzungen = new Sitzungen();
  return http.createServer(async (req, res) => {
    const senden = (status, typ, inhalt) => {
      res.writeHead(status, {
        'Content-Type': typ, 'Cache-Control': 'no-cache', 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'no-referrer',
        'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; frame-ancestors 'none'",
      });
      res.end(inhalt);
    };
    const json = (status, o) => senden(status, 'application/json; charset=utf-8', JSON.stringify(o));
    try {
      // Nur eigene Seiten dieses Rechners dürfen zugreifen
      const eigene = [`127.0.0.1:${req.socket.localPort}`, `localhost:${req.socket.localPort}`];
      if (!eigene.includes(req.headers.host)) return json(403, { fehler: 'Zugriff nicht erlaubt.' });
      if (req.headers.origin && !eigene.includes(req.headers.origin.replace(/^http:\/\//, ''))) return json(403, { fehler: 'Zugriff nicht erlaubt.' });
      const pfad = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
      if (pfad.startsWith('/api/')) return json(200, await api(db, sitzungen, req, res, pfad));
      if (req.method !== 'GET' && req.method !== 'HEAD') return json(405, { fehler: 'Nicht erlaubt.' });
      const datei = normalize(join(OEFFENTLICH, pfad === '/' ? 'index.html' : pfad));
      const typ = TYPEN[extname(datei)];
      if (!datei.startsWith(OEFFENTLICH) || !typ) return senden(404, TYPEN['.txt'], 'Nicht gefunden');
      let inhalt;
      try { inhalt = await readFile(datei); } catch { return senden(404, TYPEN['.txt'], 'Nicht gefunden'); }
      return senden(200, typ, inhalt);
    } catch (e) {
      if (e instanceof URIError) return json(400, { fehler: 'Ungültige Adresse.' });
      if (e instanceof Meldung) return json(e.status || 503, { fehler: e.message });
      console.error(e);
      return json(500, { fehler: 'Unerwarteter Fehler in der App. Näheres steht im Fenster „Kreuzerlplan starten“.' });
    }
  });
}

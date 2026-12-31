import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { pruefen } from '../public/plan.js';
import { Meldung } from './zugang.js';
import { kopieName } from './datenbank.js';

const OEFFENTLICH = fileURLToPath(new URL('../public/', import.meta.url));
const TYPEN = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.ttf': 'font/ttf', '.txt': 'text/plain; charset=utf-8', '.svg': 'image/svg+xml' };
export const KENNUNG = 'kreuzerlplan-2';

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

async function api(db, req, pfad) {
  if (pfad === '/api/app' && req.method === 'GET') return { kennung: KENNUNG };
  if (pfad === '/api/plaene' && req.method === 'GET') return db.liste();
  if (pfad === '/api/plaene' && req.method === 'POST') return db.anlegen(planAus(await koerper(req)));
  const m = /^\/api\/plaene\/(\d{1,18})(\/kopie)?$/.exec(pfad);
  if (m && !m[2] && req.method === 'GET') return gefunden(await db.lesen(m[1]));
  if (m && !m[2] && req.method === 'PUT') {
    const daten = await koerper(req), plan = planAus(daten);
    if (!Number.isInteger(daten.fassung)) throw new Anfragefehler(400, 'Die Anfrage ist unvollständig.');
    const p = await db.aendern(m[1], daten.fassung, plan);
    if (p) return p;
    gefunden(await db.lesen(m[1]));
    throw new Anfragefehler(409, 'Dieser Plan wurde inzwischen in einem anderen Fenster geändert.');
  }
  if (m && m[2] && req.method === 'POST') {
    const plan = pruefen(gefunden(await db.lesen(m[1])).inhalt);
    plan.bezeichnung = kopieName(plan.bezeichnung);
    return db.anlegen(plan);
  }
  throw new Anfragefehler(404, 'Unbekannte Anfrage.');
}

export function erstelleServer(db) {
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
      if (pfad.startsWith('/api/')) return json(200, await api(db, req, pfad));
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

import http from 'node:http';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { pruefePlan } from '../oeffentlich/modell.js';
import { Konflikt } from './datenbank.js';

const WURZEL = fileURLToPath(new URL('../oeffentlich/', import.meta.url));
const TYPEN = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.ttf': 'font/ttf', '.txt': 'text/plain; charset=utf-8', '.svg': 'image/svg+xml' };

class HttpFehler extends Error { constructor(status, text) { super(text); this.status = status; } }

async function lies(req) {
  if (!(req.headers['content-type'] ?? '').startsWith('application/json')) throw new HttpFehler(415, 'JSON erwartet.');
  const teile = []; let n = 0;
  for await (const t of req) { n += t.length; if (n > 1e6) throw new HttpFehler(413, 'Der Plan ist zu groß.'); teile.push(t); }
  try { return JSON.parse(Buffer.concat(teile).toString('utf8')); } catch { throw new HttpFehler(400, 'Ungültiges JSON.'); }
}

function plan(roh) {
  let p;
  try { p = pruefePlan(roh); } catch (e) { throw new HttpFehler(400, e.message); }
  if (!p.bezeichnung.trim()) throw new HttpFehler(400, 'Bitte eine Bezeichnung für den Plan eingeben.');
  return p;
}

function dbMeldung(e) {
  if (e.code === 'ECONNREFUSED' || /timeout|ENOTFOUND/i.test(`${e.code} ${e.message}`)) return 'PostgreSQL ist nicht erreichbar. Läuft die Datenbank (Docker-Container)?';
  if (e.code === '28P01' || /password must be a string|no password/i.test(e.message)) return 'PostgreSQL lehnt die Anmeldung ab. Bitte PGPASSWORD in der Datei .env prüfen.';
  if (e.code === '42501') return 'Der Datenbankbenutzer darf das Schema oder die Tabelle nicht anlegen.';
  return null;
}

export function erstelleServer(db) {
  async function api(req, teile) {
    if (teile[0] !== 'plaene' || teile.length > 2) throw new HttpFehler(404, 'Nicht gefunden.');
    if (teile.length === 1) {
      if (req.method === 'GET') return [200, await db.liste()];
      if (req.method === 'POST') return [201, await db.anlegen(plan((await lies(req)).plan))];
    } else {
      const id = Number(teile[1]);
      if (!Number.isInteger(id) || id < 1 || id > 2147483647) throw new HttpFehler(404, 'Diesen Plan gibt es nicht.');
      let r;
      if (req.method === 'GET') r = await db.lade(id);
      else if (req.method === 'PUT') {
        const k = await lies(req);
        if (!Number.isInteger(k.version)) throw new HttpFehler(400, 'Version fehlt.');
        r = await db.aendern(id, k.version, plan(k.plan));
      } else throw new HttpFehler(405, 'Nicht erlaubt.');
      if (!r) throw new HttpFehler(404, 'Diesen Plan gibt es nicht.');
      return [200, r];
    }
    throw new HttpFehler(405, 'Nicht erlaubt.');
  }

  return http.createServer(async (req, res) => {
    const json = (status, o) => { res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(JSON.stringify(o)); };
    try {
      // Die App hat keine Anmeldung: nur Aufrufe über den eigenen Rechnernamen annehmen,
      // damit fremde Webseiten im Browser nicht an die Daten kommen.
      if (!/^(localhost|127\.0\.0\.1)(:\d+)?$/.test(req.headers.host ?? '')) throw new HttpFehler(403, 'Nur lokaler Zugriff.');
      const pfad = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
      if (pfad.startsWith('/api/')) { json(...await api(req, pfad.slice(5).split('/'))); return; }
      const datei = path.join(WURZEL, pfad === '/' ? 'index.html' : pfad);
      if (!datei.startsWith(WURZEL)) throw new HttpFehler(404, 'Nicht gefunden.');
      const inhalt = await readFile(datei).catch(() => { throw new HttpFehler(404, 'Nicht gefunden.'); });
      res.writeHead(200, { 'content-type': TYPEN[path.extname(datei)] ?? 'application/octet-stream', 'cache-control': 'no-cache', 'x-content-type-options': 'nosniff' });
      res.end(inhalt);
    } catch (e) {
      if (e instanceof HttpFehler) json(e.status, { fehler: e.message });
      else if (e instanceof Konflikt) json(409, { fehler: e.message });
      else if (e instanceof URIError) json(400, { fehler: 'Ungültige Adresse.' });
      else { console.error(e.message || e.code || e); const m = dbMeldung(e); json(m ? 503 : 500, { fehler: m ?? 'Unerwarteter Fehler. Details stehen im Startfenster.' }); }
    }
  });
}

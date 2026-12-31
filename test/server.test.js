import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { lesen, zugangLaden } from '../server/zugang.js';
import { erstelleServer } from '../server/server.js';
import { Datenbank, kopieName } from '../server/datenbank.js';
import { neuerPlan } from '../public/plan.js';

const datei = (o = '') => `\uFEFFPostgre Datenbank:\r\nHost: localhost\r\nPort: 5432\r\nUser: postgres\r\nPasswort: a:b=$1 #\r\nDatenbank: DB1\r\nSCHEMA: Mein$Schema\r\n${o}`;

test('Zugangsdaten: Sonderzeichen im Passwort und Schreibweise bleiben erhalten', () => {
  assert.deepEqual(lesen(datei()), { host: 'localhost', port: 5432, user: 'postgres', password: 'a:b=$1 #', database: 'DB1', schema: 'Mein$Schema' });
  assert.throws(() => lesen('Host: x'), /fehlt: Port, User, Passwort, Datenbank, SCHEMA/);
});
test('Fehlende Zugangsdatei ergibt eine verständliche Meldung', () => assert.rejects(zugangLaden('/gibt/es/nicht.txt'), /fehlt/));
test('Kopiename bleibt in der erlaubten Länge', () => assert.ok(kopieName('x'.repeat(120)).length <= 120 && kopieName('A') === 'A (Kopie)'));

function anfrage(port, pfad, { methode = 'GET', kopf = {}, daten } = {}) {
  return new Promise((ok, fehler) => {
    const r = http.request({ port, host: '127.0.0.1', path: pfad, method: methode, headers: kopf }, (a) => { let t = ''; a.on('data', (x) => { t += x; }).on('end', () => ok({ status: a.statusCode, text: t })); });
    r.on('error', fehler); r.end(daten && JSON.stringify(daten));
  });
}
async function mitServer(db, arbeit) {
  const s = erstelleServer(db); await new Promise((ok) => s.listen(0, '127.0.0.1', ok));
  try { await arbeit(s.address().port); } finally { s.closeAllConnections(); s.close(); }
}

test('Server: nur dieser Rechner, nur öffentliche Dateien, nur gültige Pläne', () => mitServer({ anlegen: async (p) => p }, async (port) => {
  assert.equal((await anfrage(port, '/')).status, 200);
  assert.equal((await anfrage(port, '/', { kopf: { host: 'boese.example' } })).status, 403);
  assert.equal((await anfrage(port, '/api/app', { kopf: { origin: 'http://boese.example' } })).status, 403);
  for (const p of ['/../server/zugang.js', '/%2e%2e/package.json', '/..%5cpackage.json']) assert.equal((await anfrage(port, p)).status, 404);
  assert.match((await anfrage(port, '/api/plaene', { methode: 'POST', daten: { plan: neuerPlan() } })).text, /Bezeichnung/);
  assert.equal((await anfrage(port, '/api/plaene', { methode: 'POST', daten: { plan: { ...neuerPlan(), bezeichnung: 'A' } } })).status, 200);
}));

// Mit echter Datenbank: KREUZERLPLAN_TESTZUGANG zeigt auf eine Zugangsdatei für eine Testdatenbank.
const testzugang = process.env.KREUZERLPLAN_TESTZUGANG;
test('Datenbank: anlegen, ändern, kopieren, Konflikt', { skip: !testzugang }, async () => {
  const db = new Datenbank(testzugang);
  try {
    await mitServer(db, async (port) => {
      const ruf = async (pfad, methode, daten) => { const a = await anfrage(port, `/api/plaene${pfad}`, { methode, daten }); return { status: a.status, ...JSON.parse(a.text) }; };
      const plan = { ...neuerPlan(), bezeichnung: "Prüfung 'x'; Ω" };
      const a = await ruf('', 'POST', { plan });
      assert.deepEqual((await ruf(`/${a.id}`)).inhalt, plan);
      const k = await ruf(`/${a.id}/kopie`, 'POST');
      assert.equal(k.inhalt.bezeichnung, `${plan.bezeichnung} (Kopie)`);
      const n = await ruf(`/${k.id}`, 'PUT', { plan: { ...plan, bezeichnung: 'Neu' }, fassung: 1 });
      assert.equal(n.fassung, 2);
      assert.equal((await ruf(`/${k.id}`, 'PUT', { plan, fassung: 1 })).status, 409);
      assert.deepEqual((await ruf(`/${a.id}`)).inhalt, plan);
      assert.equal((await ruf('/999999')).status, 404);
    });
  } finally { await db.schliessen(); }
});

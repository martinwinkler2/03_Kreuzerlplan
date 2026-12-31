import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import pg from 'pg';
import { lesen, zugangLaden } from '../server/zugang.js';
import { erstelleServer } from '../server/server.js';
import { Datenbank, kopieName } from '../server/datenbank.js';
import { passwortStimmt, verschluesseln } from '../server/anmeldung.js';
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
    const r = http.request({ port, host: '127.0.0.1', path: pfad, method: methode, headers: kopf }, (a) => { let t = ''; a.on('data', (x) => { t += x; }).on('end', () => ok({ status: a.statusCode, text: t, cookie: a.headers['set-cookie'] })); });
    r.on('error', fehler); r.end(daten && JSON.stringify(daten));
  });
}
async function mitServer(db, arbeit) {
  const s = erstelleServer(db); await new Promise((ok) => s.listen(0, '127.0.0.1', ok));
  try { await arbeit(s.address().port); } finally { s.closeAllConnections(); s.close(); }
}

const cookie = (a) => a.cookie?.[0].split(';')[0];
const anna = { id: '1', name: 'Anna', verwalter: true, gesperrt: false };
const falscheDb = async () => {
  const passwort = await verschluesseln('geheim-1');
  return { anlegen: async (b, p) => p, benutzerNachName: async (n) => (n.toLowerCase() === 'anna' ? { ...anna, passwort } : undefined), benutzerZurSitzung: async (s) => (s.id === '1' ? anna : undefined), gibtBenutzer: async () => true };
};

test('Passwort: gespeichert wird nur ein Hash', async () => {
  const h = await verschluesseln('Größe Ω 1');
  assert.ok(!h.includes('Größe') && h !== await verschluesseln('Größe Ω 1'));
  assert.ok(await passwortStimmt('Größe Ω 1', h));
  assert.ok(!(await passwortStimmt('Größe Ω 2', h)) && !(await passwortStimmt('', undefined)));
});

test('Server: nur dieser Rechner, nur öffentliche Dateien, nur gültige Pläne', async () => mitServer(await falscheDb(), async (port) => {
  assert.equal((await anfrage(port, '/')).status, 200);
  assert.equal((await anfrage(port, '/', { kopf: { host: 'boese.example' } })).status, 403);
  assert.equal((await anfrage(port, '/api/app', { kopf: { origin: 'http://boese.example' } })).status, 403);
  for (const p of ['/../server/zugang.js', '/%2e%2e/package.json', '/..%5cpackage.json']) assert.equal((await anfrage(port, p)).status, 404);
  const kopf = { cookie: cookie(await anfrage(port, '/api/sitzung', { methode: 'POST', daten: { name: 'anna', passwort: 'geheim-1' } })) };
  assert.match((await anfrage(port, '/api/plaene', { methode: 'POST', kopf, daten: { plan: neuerPlan() } })).text, /Bezeichnung/);
  assert.equal((await anfrage(port, '/api/plaene', { methode: 'POST', kopf, daten: { plan: { ...neuerPlan(), bezeichnung: 'A' } } })).status, 200);
}));

test('Server: ohne Anmeldung kein Zugriff, falsche Passwörter werden gebremst', async () => mitServer(await falscheDb(), async (port) => {
  for (const [methode, p] of [['GET', '/plaene'], ['POST', '/plaene'], ['GET', '/plaene/1'], ['PUT', '/plaene/1'], ['POST', '/plaene/1/kopie'], ['GET', '/benutzer'], ['POST', '/benutzer'], ['PUT', '/benutzer/1'], ['PUT', '/passwort']]) {
    assert.equal((await anfrage(port, `/api${p}`, { methode, kopf: { cookie: 'kreuzerlplan_sitzung=erfunden' } })).status, 401, `${methode} ${p}`);
  }
  const an = (name, passwort) => anfrage(port, '/api/sitzung', { methode: 'POST', daten: { name, passwort } });
  const gut = await an('Anna', 'geheim-1'), kopf = { cookie: cookie(gut) };
  assert.match(gut.cookie[0], /HttpOnly; SameSite=Strict/);
  assert.ok(!gut.text.includes('scrypt'));
  assert.equal((await anfrage(port, '/api/plaene', { methode: 'POST', kopf: { ...kopf, 'x-benutzer': '2' }, daten: {} })).status, 401);
  await anfrage(port, '/api/sitzung', { methode: 'DELETE', kopf });
  assert.equal((await anfrage(port, '/api/plaene', { methode: 'POST', kopf, daten: {} })).status, 401);
  for (let i = 0; i < 5; i++) assert.equal((await an('Anna', 'falsch')).status, 403);
  assert.equal((await an('Anna', 'geheim-1')).status, 429);
}));

// Mit echter Datenbank: KREUZERLPLAN_TESTZUGANG zeigt auf eine Zugangsdatei für eine Testdatenbank. Das Schema dort wird geleert.
const testzugang = process.env.KREUZERLPLAN_TESTZUGANG;
test('Datenbank: Umstellung, eigene Pläne, Benutzer verwalten', { skip: !testzugang }, async () => {
  const { schema, ...zugang } = await zugangLaden(testzugang), s = `"${schema}"`;
  const pool = new pg.Pool(zugang), db = new Datenbank(testzugang);
  try {
    // Stand vor der Anmeldung: Tabelle ohne Besitzer, ein Plan
    const plan = { ...neuerPlan(), bezeichnung: "Prüfung 'x'; Ω" };
    await pool.query(`CREATE SCHEMA IF NOT EXISTS ${s}; DROP TABLE IF EXISTS ${s}.kreuzerlplaene, ${s}.benutzer`);
    await pool.query(`CREATE TABLE ${s}.kreuzerlplaene (id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, bezeichnung text NOT NULL, schaltertype text NOT NULL DEFAULT '', kunde text NOT NULL DEFAULT '',
      inhalt jsonb NOT NULL, fassung integer NOT NULL DEFAULT 1, erstellt_am timestamptz NOT NULL DEFAULT now(), geaendert_am timestamptz NOT NULL DEFAULT now())`);
    await pool.query(`INSERT INTO ${s}.kreuzerlplaene (bezeichnung, inhalt) VALUES ('Alt', $1)`, [plan]);
    await mitServer(db, async (port) => {
      const als = (kopf) => async (pfad, methode, daten) => { const a = await anfrage(port, `/api${pfad}`, { methode, daten, kopf }); return { status: a.status, kopf: { cookie: cookie(a) }, daten: JSON.parse(a.text) }; };
      const gast = als({}), an = (name, passwort) => gast('/sitzung', 'POST', { name, passwort });
      assert.deepEqual((await gast('/sitzung')).daten, { benutzer: null, einrichten: true });
      assert.equal((await gast('/einrichten', 'POST', { name: 'Anna', passwort: 'kurz' })).status, 400);
      assert.equal((await gast('/registrieren', 'POST', { name: 'Frueh', passwort: 'geheim-1' })).status, 409);
      // Zwei gleichzeitige Einrichtungen: Nur eine gelingt
      const versuche = await Promise.all(['Anna', 'Eva'].map((name) => gast('/einrichten', 'POST', { name, passwort: 'geheim-1' })));
      assert.deepEqual(versuche.map((v) => v.status).sort(), [200, 409]);
      const erste = versuche.find((v) => v.status === 200), verwalter = als(erste.kopf), chef = erste.daten.benutzer.name;

      // Alter Plan gehört dem ersten Benutzer und ist unverändert
      const alt = (await verwalter('/plaene')).daten;
      assert.deepEqual(alt.map((p) => p.bezeichnung), ['Alt']);
      assert.deepEqual((await verwalter(`/plaene/${alt[0].id}`)).daten.inhalt, plan);

      assert.equal((await verwalter('/benutzer', 'POST', { name: 'Bernd', passwort: 'geheim-2' })).status, 200);
      assert.equal((await verwalter('/benutzer', 'POST', { name: 'bernd', passwort: 'geheim-3' })).status, 409);
      const b = await an('BERND', 'geheim-2'), bernd = als(b.kopf);
      assert.equal(b.daten.benutzer.verwalter, false);
      for (const [p, m] of [['/benutzer'], ['/benutzer', 'POST'], [`/benutzer/${erste.daten.benutzer.id}`, 'PUT']]) assert.equal((await bernd(p, m, m && {})).status, 403);

      // Fremde Pläne sind unsichtbar, in beide Richtungen
      assert.deepEqual((await bernd('/plaene')).daten, []);
      assert.equal((await bernd(`/plaene/${alt[0].id}`)).status, 404);
      assert.equal((await bernd(`/plaene/${alt[0].id}`, 'PUT', { plan, fassung: 1 })).status, 404);
      assert.equal((await bernd(`/plaene/${alt[0].id}/kopie`, 'POST')).status, 404);
      const a = (await bernd('/plaene', 'POST', { plan })).daten;
      assert.equal((await verwalter(`/plaene/${a.id}`)).status, 404);
      assert.equal((await verwalter('/plaene')).daten.length, 1);

      const k = (await bernd(`/plaene/${a.id}/kopie`, 'POST')).daten;
      assert.equal(k.inhalt.bezeichnung, `${plan.bezeichnung} (Kopie)`);
      assert.equal((await bernd(`/plaene/${k.id}`, 'PUT', { plan: { ...plan, bezeichnung: 'Neu' }, fassung: 1 })).daten.fassung, 2);
      assert.equal((await bernd(`/plaene/${k.id}`, 'PUT', { plan, fassung: 1 })).status, 409);
      assert.deepEqual((await bernd(`/plaene/${a.id}`)).daten.inhalt, plan);
      assert.equal((await bernd('/plaene/999999')).status, 404);

      // Selbst registrieren: sofort angemeldet, nie Verwalter, nur eigene Pläne
      const r = await gast('/registrieren', 'POST', { name: ' Clara ', passwort: 'geheim-6', verwalter: true }), clara = als(r.kopf);
      assert.deepEqual([r.status, r.daten.benutzer.name, r.daten.benutzer.verwalter], [200, 'Clara', false]);
      assert.deepEqual((await clara('/plaene')).daten, []);
      assert.equal((await clara(`/plaene/${a.id}`)).status, 404);
      assert.equal((await clara('/benutzer')).status, 403);
      assert.equal((await gast('/registrieren', 'POST', { name: 'CLARA', passwort: 'geheim-7' })).status, 409);
      assert.equal((await gast('/registrieren', 'POST', { name: 'Dora', passwort: 'kurz' })).status, 400);

      // Passwort ändern, neu setzen, sperren
      assert.equal((await bernd('/passwort', 'PUT', { alt: 'falsch', neu: 'geheim-4' })).status, 403);
      assert.equal((await bernd('/passwort', 'PUT', { alt: 'geheim-2', neu: 'geheim-4' })).status, 200);
      assert.equal((await bernd('/plaene')).status, 200);
      assert.equal((await an('Bernd', 'geheim-2')).status, 403);
      const nr = b.daten.benutzer.id;
      assert.equal((await verwalter(`/benutzer/${nr}`, 'PUT', { passwort: 'geheim-5' })).status, 200);
      assert.equal((await bernd('/plaene')).status, 401);
      const neu = als((await an('Bernd', 'geheim-5')).kopf);
      assert.equal((await neu('/plaene')).daten.length, 2);
      await verwalter(`/benutzer/${nr}`, 'PUT', { gesperrt: true });
      assert.equal((await neu('/plaene')).status, 401);
      assert.match((await an('Bernd', 'geheim-5')).daten.fehler, /gesperrt/);
      assert.equal((await verwalter(`/benutzer/${erste.daten.benutzer.id}`, 'PUT', { gesperrt: true })).status, 400);
      assert.ok(!JSON.stringify((await verwalter('/benutzer')).daten).includes('scrypt') && chef);
    });
    // Neustart: Aufbau bleibt, nichts wechselt den Besitzer
    const db2 = new Datenbank(testzugang);
    await db2.pruefen(); await db2.schliessen();
    assert.deepEqual((await pool.query(`SELECT benutzer_id, count(*)::int AS n FROM ${s}.kreuzerlplaene GROUP BY 1 ORDER BY 2`)).rows.map((r) => r.n), [1, 2]);
  } finally { await db.schliessen(); await pool.end(); }
});

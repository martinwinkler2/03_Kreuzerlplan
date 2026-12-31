// Braucht eine PostgreSQL-Testdatenbank: PGHOST, PGPORT, PGUSER, PGPASSWORD setzen und TEST_DB=1.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import pg from 'pg';
import { oeffneDatenbank } from '../server/datenbank.js';
import { erstelleServer } from '../server/server.js';
import { neuerPlan } from '../oeffentlich/modell.js';

const starte = async (db) => { const s = erstelleServer(db); await new Promise((r) => s.listen(0, '127.0.0.1', r)); return [s, `http://127.0.0.1:${s.address().port}`]; };
const ruf = async (url, method = 'GET', body) => { const r = await fetch(url, { method, headers: body && { 'content-type': 'application/json' }, body: body && JSON.stringify(body) }); return [r.status, await r.json()]; };

test('Ohne Datenbank kommt eine verständliche Meldung; fremder Host und Pfadausbruch sind gesperrt', async (t) => {
  const db = oeffneDatenbank({ host: '127.0.0.1', port: 1, password: 'x' });
  const [s, u] = await starte(db); t.after(() => { s.close(); return db.schliessen(); });
  const [st, j] = await ruf(`${u}/api/plaene`);
  assert.equal(st, 503); assert.match(j.fehler, /nicht erreichbar/);
  assert.equal((await ruf(`${u}/..%2f.env`))[0], 404);
  assert.equal((await ruf(`${u}/..%2fpackage.json`))[0], 404);
  const status = await new Promise((r) => http.get(`${u}/`, { headers: { host: 'boese.example' } }, (a) => { a.resume(); r(a.statusCode); }));
  assert.equal(status, 403);
});

test('Anlegen, Öffnen, Ändern, Konflikt', { skip: !process.env.TEST_DB }, async (t) => {
  const pool = new pg.Pool(), schema = `Test_${process.pid}`;
  // Vorhandenes Schema in anderer Schreibweise wird verwendet, nicht verdoppelt.
  await pool.query(`CREATE SCHEMA ${schema}`);
  const db = oeffneDatenbank({ schema });
  const [s, u] = await starte(db);
  t.after(async () => { s.close(); await db.schliessen(); await pool.query(`DROP SCHEMA ${schema} CASCADE`); await pool.end(); });
  const plan = { ...neuerPlan('2026-12-31'), bezeichnung: 'Prüfplan ÄÖÜ', kreuze: [{ k: 1, grad: 300 }] };
  assert.equal((await ruf(`${u}/api/plaene`, 'POST', { plan: { ...plan, bezeichnung: ' ' } }))[0], 400);
  const [st, neu] = await ruf(`${u}/api/plaene`, 'POST', { plan });
  assert.equal(st, 201);
  const [, da] = await ruf(`${u}/api/plaene/${neu.id}`);
  assert.deepEqual(da.plan, plan);
  const [, ge] = await ruf(`${u}/api/plaene/${neu.id}`, 'PUT', { version: 1, plan: { ...plan, kunde: 'Neu' } });
  assert.equal(ge.version, 2);
  assert.equal((await ruf(`${u}/api/plaene/${neu.id}`, 'PUT', { version: 1, plan }))[0], 409);
  assert.equal((await ruf(`${u}/api/plaene/999`, 'PUT', { version: 1, plan }))[0], 404);
  assert.equal((await ruf(`${u}/api/plaene`))[1][0].kunde, 'Neu');
  assert.equal((await pool.query('SELECT count(*)::int n FROM pg_namespace WHERE lower(nspname)=lower($1)', [schema])).rows[0].n, 1);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import * as m from '../oeffentlich/modell.js';
import { zeichneSeite, geometrie, zeichneVerbindung, LAYOUT_SCHIRM } from '../oeffentlich/zeichnung.js';

const messen = (s, g) => s.length * g * 0.5;

test('Zeilen folgen Startwert und Schrittweite', () => {
  for (const [s, n] of [[10, 36], [15, 24], [20, 18], [30, 12]]) {
    const z = m.zeilen({ schrittweite: s, startwert: 0, zwischenzeilen: false });
    assert.equal(z.length, n);
    assert.equal(new Set(z.map((r) => r.grad)).size, n);
  }
  const z = m.zeilen({ schrittweite: 30, startwert: 270, zwischenzeilen: true });
  assert.deepEqual(z.slice(0, 7).map((r) => r.grad), [270, 285, 300, 315, 330, 345, 0]);
  assert.deepEqual([m.zeilen({ schrittweite: 30, startwert: 360 })[0].grad, m.zeilen({ schrittweite: 30, startwert: 360 })[0].text], [0, '360']);
});

test('Startwert reicht von 0 bis 360 in Vielfachen der Schrittweite', () => {
  assert.deepEqual(m.startwerte(30), [0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330, 360]);
  assert.equal(m.startwerte(20).includes(270), false);
});

test('Verbindung setzt Endkreuze, entferntes Endkreuz löst Verbindung', () => {
  const p = m.neuerPlan();
  m.verbindungUmschalten(p, 3, 300, 60);
  assert.equal(p.kreuze.length, 2);
  m.kreuzUmschalten(p, 3, 60);
  assert.equal(p.verbindungen.length, 0);
});

test('Brücke 2 nach 3 ist ein Querverweis, 2 nach 4 ein Bogen', () => {
  const p = m.neuerPlan();
  m.brueckeUmschalten(p, 3, 2); m.brueckeUmschalten(p, 2, 4);
  assert.deepEqual(p.bruecken.map(m.istQuerverweis), [true, false]);
  const t = zeichneSeite(p, messen).filter((f) => f.obj?.startsWith('quer') && f.t === 'text').map((f) => [f.obj, f.s]);
  assert.deepEqual(t, [['quer:2', '3'], ['quer:3', '2']]);
});

test('Rasterwechsel meldet, was entfällt', () => {
  const p = m.neuerPlan();
  m.kreuzUmschalten(p, 1, 285); m.kreuzUmschalten(p, 24, 300); p.beschriftungen[270] = 'AUS';
  assert.equal(m.rasterAendern(p, { schrittweite: 15 }).entfallen, 0);
  assert.equal(m.rasterAendern(p, { zwischenzeilen: false }).entfallen, 1);
  assert.equal(m.rasterAendern(p, { kontakte: 12 }).entfallen, 1);
  const r = m.rasterAendern(p, { schrittweite: 20 });
  assert.equal(r.plan.startwert % 20, 0);
  assert.equal(r.entfallen, 2); // 285 und 270; 300 bleibt
  m.pruefePlan(r.plan);
});

test('Verbindung über den Tabellenrand wird geteilt', () => {
  const p = { ...m.neuerPlan(), startwert: 0 };
  const G = geometrie(p, LAYOUT_SCHIRM);
  assert.equal(zeichneVerbindung(G, { k: 1, von: 300, bis: 60 }).filter((f) => f.t === 'linie').length, 2);
});

test('Prüfung lehnt Ungültiges ab', () => {
  const p = m.neuerPlan('2026-12-31');
  assert.deepEqual(m.pruefePlan(p), p);
  for (const f of [{ schrittweite: 25 }, { startwert: 275 }, { startwert: 390 }, { kontakte: 25 }, { kreuze: [{ k: 1, grad: 7 }] },
    { bruecken: [{ a: 1, b: 49 }] }, { kunde: 5 }, { beschriftungen: { 270: 'x'.repeat(99) } }]) assert.throws(() => m.pruefePlan({ ...p, ...f }));
});

test('Alles bleibt innerhalb der A4-Seite', () => {
  for (const s of m.SCHRITTWEITEN) {
    const p = { ...m.neuerPlan('2026-12-31'), schrittweite: s, startwert: 0 };
    for (const f of zeichneSeite(p, messen)) for (const k of ['y', 'y1', 'y2']) if (k in f) assert.ok(f[k] + (f.h ?? 0) <= 290, `${s}° ${f.t}`);
  }
});

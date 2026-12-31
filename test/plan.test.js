import test from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../public/plan.js';

const mit = (aenderung) => ({ ...P.neuerPlan(), ...aenderung });

test('Zeilen: volle Umdrehung ab Startwert, Zwischenzeilen nur bei 20° und 30°', () => {
  for (const [schritt, haupt, alle] of [[10, 36, 36], [15, 24, 24], [20, 18, 36], [30, 12, 24]]) {
    const z = P.zeilen(mit({ schritt, start: 0 }));
    assert.equal(z.filter((x) => x.haupt).length, haupt);
    assert.equal(z.length, alle);
    assert.equal(new Set(z.map((x) => x.g)).size, alle);
  }
  assert.deepEqual(P.zeilen(mit({ zwischenzeilen: false })).map((z) => z.text).slice(0, 5), ['270', '300', '330', '0', '30']);
  assert.deepEqual(P.zeilen(mit({ start: 360, zwischenzeilen: false })).map((z) => z.text).slice(0, 2), ['360', '30']);
});

test('Verbindung ergänzt Kreuze, ist richtungsunabhängig und überdeckt keine andere', () => {
  const { plan } = P.verbindungSetzen(P.neuerPlan(), 3, 60, 300);
  assert.deepEqual(plan.verbindungen, [{ k: 3, von: 300, bis: 60 }]);
  assert.equal(plan.kreuze.length, 2);
  assert.ok(P.verbindungSetzen(plan, 3, 0, 30).fehler);
  assert.ok(P.verbindungSetzen(plan, 3, 60, 90).plan);
  assert.equal(P.kreuzUmschalten(plan, 3, 60).plan.verbindungen.length, 0);
});

test('Brücken: Querverweise stehen an beiden Klemmen, sortiert', () => {
  let p = P.neuerPlan();
  for (const [a, b] of [[2, 11], [3, 2], [2, 4]]) p = P.brueckeSetzen(p, a, b).plan;
  assert.deepEqual([...P.verweise(p)], [[2, [3, 11]], [11, [2]], [3, [2]]]);
  assert.ok(P.brueckeSetzen(p, 4, 2).fehler);
});

test('Jede Stellung hat höchstens einen Rückzug', () => {
  let p = P.rueckzugSetzen(P.neuerPlan(), 270, 300).plan;
  p = P.rueckzugSetzen(p, 270, 330).plan;
  assert.deepEqual(p.rueckzuege, [{ von: 270, nach: 330, ab: true }]);
});

test('Einstellen nennt genau, was nicht mehr passt', () => {
  let p = P.verbindungSetzen(P.neuerPlan(), 24, 300, 60).plan;
  p = P.kreuzUmschalten(p, 1, 285).plan;
  p = P.brueckeSetzen(p, 46, 48).plan;
  p = P.rueckzugSetzen(p, 330, 0).plan;
  p = P.schluesselUmschalten(P.beschriften(p, 0, 'AUS').plan, 0).plan;
  assert.deepEqual(P.einstellen(p, { schritt: 15 }).entfernt, []);
  assert.deepEqual(P.einstellen(p, { zwischenzeilen: false }).entfernt, ['Kreuz 1/2 bei 285°']);
  assert.deepEqual(P.einstellen(p, { start: 0 }).entfernt, ['Verbindung 47/48 von 300° bis 60°', 'Rückzug von 330° nach 0°']);
  assert.equal(P.einstellen(p, { kontakte: 23 }).entfernt.length, 4);
  assert.equal(P.einstellen(p, { schritt: 20 }).plan.start, 260);
  assert.equal(p.start, 270);
});

test('Kontaktbezeichnungen: kürzen, entfernen, ältere Pläne ohne dieses Feld', () => {
  let p = P.kontaktBenennen(P.neuerPlan(), 24, `  ${'x'.repeat(30)}`).plan;
  assert.equal(p.kontaktnamen[24].length, P.LAENGE.kontaktname);
  assert.deepEqual(P.einstellen(p, { kontakte: 23 }).entfernt, [`Bezeichnung „${p.kontaktnamen[24]}“ am Kontakt 47/48`]);
  assert.deepEqual(P.pruefen(p).kontaktnamen, p.kontaktnamen);
  assert.deepEqual(P.loeschen(p, { art: 'kontaktname', k: 24 }).plan.kontaktnamen, {});
  assert.deepEqual(P.kontaktBenennen(p, 24, ' ').plan.kontaktnamen, {});
  const { kontaktnamen, ...alt } = p;
  assert.deepEqual(P.pruefen(alt).kontaktnamen, {});
});

test('Bezeichnungen im unteren Kästchen sind von den oberen unabhängig', () => {
  const oben = P.kontaktBenennen(P.neuerPlan(), 24, 'oben').plan, p = P.kontaktBenennen(oben, 24, ' unten ', true).plan;
  assert.deepEqual([p.kontaktnamen, p.kontaktnamenUnten], [{ 24: 'oben' }, { 24: 'unten' }]);
  assert.deepEqual(P.pruefen(JSON.parse(JSON.stringify(p))), p);
  assert.deepEqual(P.einstellen(p, { kontakte: 23 }).entfernt, ['Bezeichnung „oben“ am Kontakt 47/48', 'Bezeichnung „unten“ unten am Kontakt 47/48']);
  assert.deepEqual(P.loeschen(p, { art: 'kontaktname', k: 24, unten: true }).plan, oben);
  assert.deepEqual(P.loeschen(p, { art: 'kontaktname', k: 24, unten: false }).plan.kontaktnamenUnten, { 24: 'unten' });
  const { kontaktnamenUnten, ...alt } = oben; // Plan aus der Fassung nur mit oberen Bezeichnungen
  assert.deepEqual(P.pruefen(alt), oben);
});

test('Prüfen verwirft Unsinn und behält gültige Pläne unverändert', () => {
  const p = P.brueckeSetzen(P.verbindungSetzen(mit({ bezeichnung: 'Ä' }), 2, 300, 0).plan, 1, 2).plan;
  assert.deepEqual(P.pruefen(JSON.parse(JSON.stringify(p))), p);
  assert.throws(() => P.pruefen(null));
  assert.throws(() => P.pruefen(mit({ schritt: 7 })));
  assert.throws(() => P.pruefen(mit({ start: 45 })));
  assert.equal(P.pruefen({ ...p, kreuze: [{ k: 99, g: 0 }, { k: 1, g: 7 }, 'x', null] }).kreuze.length, 0);
});

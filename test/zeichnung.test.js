import test from 'node:test';
import assert from 'node:assert/strict';
import * as P from '../public/plan.js';
import * as Z from '../public/zeichnung.js';

/** Eckpunkte eines Textes. Die Höhe entspricht den Großbuchstaben, der Rand ist etwas verkleinert. */
function kasten(f) {
  const w = f.winkel * Math.PI / 180, c = Math.cos(w), s = Math.sin(w);
  return [[0.05, -0.05], [f.b - 0.05, -0.05], [f.b - 0.05, -f.groesse * 0.68], [0.05, -f.groesse * 0.68]].map(([x, y]) => [f.x + x * c - y * s, f.y + x * s + y * c]);
}
function ueberdeckt(a, b) {
  for (const q of [a, b]) for (let i = 0; i < 2; i++) {
    const nx = q[i + 1][1] - q[i][1], ny = q[i][0] - q[i + 1][0];
    const pa = a.map(([x, y]) => x * nx + y * ny), pb = b.map(([x, y]) => x * nx + y * ny);
    if (Math.max(...pa) <= Math.min(...pb) || Math.max(...pb) <= Math.min(...pa)) return false;
  }
  return true;
}
function pruefeSeite(p, name) {
  const texte = Z.zeichneSeite(p).filter((f) => f.art === 'text').map((f) => ({ f, k: kasten(f) }));
  for (const { f, k } of texte) for (const [x, y] of k) assert.ok(x >= 14.9 && x <= 195.1 && y >= 9 && y <= 291, `${name}: „${f.text}“ liegt außerhalb (${x.toFixed(1)}, ${y.toFixed(1)})`);
  for (let i = 0; i < texte.length; i++) for (let j = 0; j < i; j++) assert.ok(!ueberdeckt(texte[i].k, texte[j].k), `${name}: „${texte[i].f.text}“ überdeckt „${texte[j].f.text}“`);
}
export function voll(schritt, start, text = 'VORLAUF RECHTS') {
  let p = P.einstellen({ ...P.neuerPlan(), bezeichnung: 'Sehr lange Bezeichnung '.repeat(5) }, { schritt, start }).plan;
  for (const f of P.SCHALTERFELDER) p.schalter[f] = 'Größe Ω≥5 Überlänge '.repeat(15).slice(0, P.LAENGE[f]);
  for (const f of P.KUNDENFELDER) if (f !== 'datum') p.kunde[f] = 'WWWÄÖÜ-lang '.repeat(15).slice(0, P.LAENGE[f]);
  const z = P.zeilen(p).filter((x) => x.haupt);
  z.forEach((x, i) => { p = P.beschriften(p, x.g, `${text} ${i}`).plan; p = P.schluesselUmschalten(p, x.g).plan; if (i) p = P.rueckzugSetzen(p, x.g, z[i - 1].g).plan; });
  for (let k = 1; k < 24; k += 1) p = P.verbindungSetzen(p, k, z[k % 5].g, z[k % 5 + 1 + k % 6].g).plan;
  for (const b of [[2, 4], [2, 48], [6, 8], [6, 10], [10, 12], [4, 20], [1, 3], [1, 47], [5, 9], [2, 3], [2, 5], [2, 47], [2, 41], [7, 10], [9, 10], [11, 10], [13, 24], [15, 24]]) p = P.brueckeSetzen(p, ...b).plan;
  for (let k = 1; k <= 24; k++) p = P.kontaktBenennen(p, k, ['K1', 'Motor', 'HAUPTSCHÜTZ LINKS WW', 'Ω≥5 lang mit Wort'][k % 4]).plan;
  for (let k = 1; k <= 24; k++) p = P.kontaktBenennen(p, k, ['Pumpe', 'X2:14', 'NOTBELEUCHTUNG WWWWW', 'Lüfter Halle 3'][k % 4], true).plan;
  return p;
}

test('Kein Text überdeckt einen anderen oder verlässt die Seite', () => {
  for (const schritt of P.SCHRITTE) for (const start of [0, 180, 360]) {
    pruefeSeite(voll(schritt, start), `${schritt}° ab ${start}°, voll`);
    pruefeSeite(P.einstellen(P.neuerPlan(), { schritt, start }).plan, `${schritt}° ab ${start}°, leer`);
  }
  for (const schritt of P.SCHRITTE) pruefeSeite(P.kontaktBenennen(P.einstellen(P.neuerPlan(), { schritt }).plan, 5, 'WWWWWWWWWWWWWWWWWWWW').plan, `${schritt}° mit Kontaktname`);
  for (const kontakte of [1, 5, 12]) pruefeSeite(P.einstellen(P.neuerPlan(), { kontakte, zwischenzeilen: false }).plan, `${kontakte} Kontakte`);
});

test('Frontschild: benachbarte Beschriftungen überdecken sich an keiner Stelle', () => {
  for (const schritt of P.SCHRITTE) for (let g = 0; g < 360; g += schritt) {
    let p = P.einstellen(P.neuerPlan(), { schritt }).plan;
    for (let i = 0; i < 5; i++) p = P.beschriften(p, (g + i * schritt) % 360, 'HANDBETRIEB LINKS').plan;
    pruefeSeite(p, `${schritt}° bei ${g}°`);
  }
});

test('Bögen, die sich überdecken, liegen auf verschiedenen Ebenen', () => {
  const { unten } = Z.aufteilung(voll(30, 270));
  for (const a of unten.boegen) for (const b of unten.boegen) if (a !== b && a.x1 < b.x2 - 0.01 && a.x2 > b.x1 + 0.01) assert.notEqual(a.tiefe, b.tiefe);
});

test('Trefferprüfung findet Felder, Klemmen und Einträge', () => {
  let p = P.verbindungSetzen(P.neuerPlan(), 3, 300, 60).plan;
  p = P.brueckeSetzen(P.brueckeSetzen(p, 6, 10).plan, 6, 8).plan;
  p = P.rueckzugSetzen(p, 270, 300).plan;
  const l = Z.aufteilung(p), y = (g) => l.zu.get(g).my;
  assert.deepEqual([Z.treffer(p, l, l.xk(24), y(0)).k, Z.treffer(p, l, l.xk(1), y(255)).zeile.g], [24, 255]);
  assert.equal(Z.treffer(p, l, l.xk(2), l.symbol + 3).klemme, 3);
  assert.equal(Z.treffer(p, l, l.xk(2), l.symbolEnde - 3).klemme, 4);
  assert.deepEqual(Z.eintraegeBei(p, l, l.xk(3), y(0)), [{ art: 'verbindung', nr: 0 }]);
  const tief = l.unten.boegen.find((a) => a.nr === 0);
  assert.deepEqual(Z.eintraegeBei(p, l, l.xk(4), l.symbolEnde + tief.tiefe), [{ art: 'bruecke', nr: 0 }]);
  assert.equal(Z.eintraegeBei(p, l, l.xk(3), l.symbolEnde - 3).length, 2);
  assert.deepEqual(Z.eintraegeBei(p, l, l.rueckzuege[0].x, y(285)), [{ art: 'rueckzug', nr: 0 }]);
});

test('Kontaktbezeichnungen bleiben im Feld bei der Klemmennummer und sind dort zu treffen', () => {
  const namen = ['', 'K1', 'Motor 1', 'Hauptschütz links', 'W'.repeat(20)];
  for (const oben of namen) for (const unten of namen) {
    let p = P.brueckeSetzen(P.neuerPlan(), 5, 6).plan;
    p = P.kontaktBenennen(P.kontaktBenennen(p, 3, oben).plan, 3, unten, true).plan;
    const l = Z.aufteilung(p), x = l.xk(3);
    const formen = Z.zeichneSchaltprogramm(p, l).filter((f) => f.art === 'text' && f.farbe === '#a51e22');
    for (const [name, n, istUnten] of [[oben, l.namen, false], [unten, l.namenUnten, true]]) {
      const texte = formen.filter((f) => f.y > l.symbol && f.y < l.symbolEnde && (f.y > l.mitte) === istUnten);
      assert.equal(texte.length > 0, name !== '');
      for (const f of texte) for (const [a, b] of kasten(f)) assert.ok(a > x - l.halb && a < x + l.halb && b > n.y && b < n.y + n.feld, `„${f.text}“ ragt aus dem Feld`);
      assert.deepEqual(Z.eintraegeBei(p, l, x, n.y + n.feld / 2), [name ? { art: 'kontaktname', k: 3, unten: istUnten } : { art: 'bruecke', nr: 0, b: [5, 6] }]);
      const t = Z.treffer(p, l, x, istUnten ? n.y - 1 : n.y + n.feld + 1); // auf der Klemmennummer
      assert.deepEqual([t.klemme, t.namensfeld], [istUnten ? 6 : 5, false]);
    }
  }
});

test('Einpassen: Text bleibt im Feld, Sonderzeichen bleiben erhalten', () => {
  const e = Z.einpassen('W'.repeat(200), 30, 6, 3, 1.5);
  assert.ok(e.gekuerzt && e.zeilen.every((z) => Z.textBreite(z, e.groesse) <= 30.01) && e.zeilen.length * e.groesse * 1.15 <= 6.01);
  assert.deepEqual(Z.einpassen('Größe Ω≥5', 60, 6, 3, 1.5).zeilen, ['Größe Ω≥5']);
});

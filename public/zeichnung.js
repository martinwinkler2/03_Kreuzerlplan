// Zeichnet den Plan als Liste einfacher Formen in Millimetern auf einer A4-Seite.
// Bildschirm (SVG) und PDF geben dieselbe Liste aus und sehen deshalb gleich aus.
import { BREITEN } from './schriftdaten.js';
import { zeilen, verweise, gleicheReihe, obereReihe, datumText, hatZwischenzeilen, namensliste } from './plan.js';

export const SEITE = { b: 210, h: 297 };
const X0 = 15, X1 = 195, RAND_UNTEN = 288;
const ROT = '#a51e22', BLAU = '#6f8fca', GRAU = '#656565', FELD = '#e6e6e4', SCHWARZ = '#000000', WEISS = '#ffffff';

// ---------- Text ----------
const tabelle = Object.fromEntries(Object.entries(BREITEN).map(([s, bloecke]) => [s, new Map(bloecke.flatMap(([c, w]) => w.map((b, i) => [c + i, b])))]));

/** Zerlegt Text in Abschnitte je Schrift. Fehlt ein Zeichen in Jost, kommt es aus DejaVu Sans, sonst steht ein Ersatzkästchen. */
function abschnitte(text, schrift) {
  const erg = [];
  for (const roh of text) {
    let z = roh, c = roh.codePointAt(0), s = schrift;
    if (c === 0xFE0F || c === 0x200D) continue;
    if (!tabelle[s].has(c) || (c >= 0x370 && c <= 0x3FF)) { // Griechisch ist in Jost zu klein gezeichnet
      s = 'f'; if (!tabelle.f.has(c)) { z = '□'; c = 0x25A1; } }
    const letzter = erg[erg.length - 1];
    if (letzter?.s === s) { letzter.t += z; letzter.b += tabelle[s].get(c); } else erg.push({ s, t: z, b: tabelle[s].get(c) });
  }
  return erg;
}
export const textBreite = (text, groesse, schrift = 'n') => abschnitte(text, schrift).reduce((n, a) => n + a.b, 0) * groesse / 1000;

function umbrechen(text, breite, groesse, schrift) {
  const zeilenListe = [];
  for (const absatz of text.split('\n')) {
    let zeile = '';
    // Trennstellen: nach Leerzeichen, Bindestrich, Schrägstrich, @ und Punkt
    for (let wort of absatz.match(/[^\s\-/@.]*[\-/@.]+|[^\s\-/@.]+|\s+/g) || []) {
      if (textBreite((zeile + wort).trimEnd(), groesse, schrift) <= breite) { zeile += wort; continue; }
      if (zeile.trim()) zeilenListe.push(zeile.trim());
      wort = wort.trimStart();
      while (textBreite(wort, groesse, schrift) > breite && [...wort].length > 1) {
        const zeichen = [...wort];
        let n = zeichen.length - 1;
        while (n > 1 && textBreite(zeichen.slice(0, n).join(''), groesse, schrift) > breite) n--;
        zeilenListe.push(zeichen.slice(0, n).join(''));
        wort = zeichen.slice(n).join('');
      }
      zeile = wort;
    }
    zeilenListe.push(zeile.trim());
  }
  return zeilenListe;
}

/** Größte Schrift, in der der Text ins Feld passt: möglichst einzeilig, dann umbrochen, zuletzt gekürzt mit „…“. */
export function einpassen(text, breite, hoehe, max, min, schrift = 'n') {
  const ZEILE = 1.15;
  const sauber = text.replace(/\n+$/, '');
  if (!sauber.includes('\n')) {
    const g = Math.min(max, hoehe / ZEILE, breite / Math.max(textBreite(sauber, 1, schrift), 0.001));
    if (g >= max * 0.72 && g >= min) return { groesse: g, zeilen: [sauber] };
  }
  for (let g = max; g >= min - 1e-9; g -= 0.1) {
    const z = umbrechen(sauber, breite, g, schrift);
    if (z.length * g * ZEILE <= hoehe) return { groesse: g, zeilen: z };
  }
  const platz = Math.max(1, Math.floor(hoehe / (min * ZEILE)));
  const z = umbrechen(sauber, breite, min, schrift);
  if (z.length <= platz) return { groesse: min, zeilen: z };
  let letzte = [...z[platz - 1]];
  while (letzte.length && textBreite(letzte.join('') + '…', min, schrift) > breite) letzte.pop();
  return { groesse: min, zeilen: [...z.slice(0, platz - 1), letzte.join('') + '…'], gekuerzt: true };
}

// ---------- Zeichenfläche ----------
class Blatt {
  formen = [];
  linie(x1, y1, x2, y2, farbe = SCHWARZ, staerke = 0.2, strich) { this.formen.push({ art: 'linie', x1, y1, x2, y2, farbe, staerke, strich }); }
  rechteck(x, y, b, h, { fuellung, farbe, staerke = 0.2, radius = 0, strich } = {}) { this.formen.push({ art: 'rechteck', x, y, b, h, fuellung, farbe, staerke, radius, strich }); }
  kreis(x, y, r, { fuellung, farbe = SCHWARZ, staerke = 0.2 } = {}) { this.formen.push({ art: 'kreis', x, y, r, fuellung, farbe, staerke }); }
  /** Zug aus [x,y] (Linie) und [x1,y1,x2,y2,x,y] (Kurve). */
  zug(punkte, { fuellung, farbe, staerke = 0.2 } = {}) { this.formen.push({ art: 'zug', punkte, fuellung, farbe, staerke }); }
  text(text, x, y, groesse, { farbe = SCHWARZ, schrift = 'n', anker = 'links', winkel = 0 } = {}) {
    if (!text) return;
    const teile = abschnitte(text, schrift);
    const breite = teile.reduce((n, a) => n + a.b, 0) * groesse / 1000;
    let weg = anker === 'mitte' ? -breite / 2 : anker === 'rechts' ? -breite : 0;
    const w = winkel * Math.PI / 180;
    for (const a of teile) {
      const b = a.b * groesse / 1000;
      this.formen.push({ art: 'text', text: a.t, x: x + weg * Math.cos(w), y: y + weg * Math.sin(w), b, groesse, farbe, schrift: a.s, winkel });
      weg += b;
    }
  }
  /** Text in ein Feld, senkrecht mittig. */
  feld(text, x, y, b, h, max, min, o = {}) {
    const e = einpassen(text, b, h, max, min, o.schrift);
    const zh = e.groesse * 1.15, oben = y + (h - zh * e.zeilen.length) / 2;
    const ax = o.anker === 'mitte' ? x + b / 2 : o.anker === 'rechts' ? x + b : x;
    e.zeilen.forEach((z, i) => this.text(z, ax, oben + zh * i + zh / 2 + e.groesse * 0.35, e.groesse, o));
    return e;
  }
  kreuz(x, y, b, h, farbe = ROT, staerke = 0.5) {
    this.linie(x - b, y - h, x + b, y + h, farbe, staerke);
    this.linie(x + b, y - h, x - b, y + h, farbe, staerke);
  }
  /** Pfeilspitze an (x,y), Richtung in Grad: 0 = rechts, 90 = unten. */
  spitze(x, y, richtung, laenge, breite, farbe = ROT) {
    const w = richtung * Math.PI / 180, c = Math.cos(w), s = Math.sin(w);
    this.zug([[x, y], [x - laenge * c - breite * s, y - laenge * s + breite * c], [x - laenge * c + breite * s, y - laenge * s - breite * c]], { fuellung: farbe });
  }
}

// ---------- Aufteilung des Schaltprogramms ----------
const SYMBOLHOEHE = 21.5, KOPF_OBEN = 92, BALKEN = 4.4;

/** Halbellipse als zwei Bézierkurven; nach: -1 = nach oben, 1 = nach unten. */
const K = 0.5522847;
const bogenzug = ({ x1, x2, y, tiefe, nach }) => {
  const m = (x1 + x2) / 2, a = (x2 - x1) / 2, t = tiefe * nach;
  return [[x1, y], [x1, y + K * t, m - K * a, y + t, m, y + t], [m + K * a, y + t, x2, y + K * t, x2, y]];
};
const bogenpunkte = (b) => Array.from({ length: 41 }, (_, i) => {
  const w = Math.PI * i / 40;
  return [(b.x1 + b.x2) / 2 - Math.cos(w) * (b.x2 - b.x1) / 2, b.y + Math.sin(w) * b.tiefe * b.nach];
});

/** Bögen und Querverweise einer Klemmenreihe, zunächst relativ zu y = 0 und nach unten gerechnet. */
function klemmenreihe(p, oben, xk) {
  const x = (klemme) => xk(Math.ceil(klemme / 2));
  const boegen = p.bruecken.map((b, nr) => ({ b, nr })).filter(({ b }) => gleicheReihe(b) && obereReihe(b[0]) === oben)
    .map(({ b, nr }) => ({ nr, b, x1: x(b[0]), x2: x(b[1]) }))
    .sort((a, b) => (a.x2 - a.x1) - (b.x2 - b.x1) || a.x1 - b.x1);
  boegen.forEach((a, i) => {
    // Bögen, die sich überdecken, bekommen verschiedene Tiefen; der weitere liegt immer außen.
    a.ebene = 1 + Math.max(0, ...boegen.slice(0, i).filter((c) => c.x1 < a.x2 - 0.01 && c.x2 > a.x1 + 0.01).map((c) => c.ebene));
  });
  const ebenen = Math.max(0, ...boegen.map((a) => a.ebene));
  const stufe = Math.min(2.6, 22 / Math.max(1, ebenen));
  for (const a of boegen) Object.assign(a, { y: 0, nach: 1, tiefe: stufe * a.ebene + Math.min(0.6, stufe / 3) });

  const kd = xk(2) - xk(1);
  // Tiefe eines Bogens an der Stelle u, null außerhalb
  const tiefeBei = (a, u) => { const q = (2 * u - a.x1 - a.x2) / (a.x2 - a.x1); return Math.abs(q) <= 1 ? a.tiefe * Math.sqrt(1 - q * q) : null; };
  const pfeile = [...verweise(p)].filter(([k]) => obereReihe(k) === oben).map(([klemme, ziele]) => {
    const text = ziele.join(', ');
    const g = 2.3, quer = textBreite(text, g) > kd - 0.7;
    const zl = quer ? einpassen(text, 13, kd - 0.9, g, 1.45) : { groesse: g, zeilen: [text] };
    const lang = Math.max(...zl.zeilen.map((z) => textBreite(z, zl.groesse)));
    const h = quer ? lang + 0.4 : g * 0.8, b = quer ? zl.zeilen.length * zl.groesse * 1.15 : lang;
    const px = x(klemme);
    // Kürzester Pfeil, bei dem die Nummer keinen Bogen berührt
    let d = 3.6;
    const rand = b / 2 + 0.3;
    const beruehrt = (a) => {
      const t = [-rand, -rand / 2, 0, rand / 2, rand].map((u) => tiefeBei(a, px + u)).filter((v) => v !== null);
      return t.length > 0 && Math.max(...t) > d - 0.2 && Math.min(...t) < d + h + 0.4;
    };
    while (d < 24 && boegen.some(beruehrt)) d += 0.4;
    return { klemme, ziele, x: px, laenge: d, quer, ...zl, b, h };
  });
  const bedarf = Math.max(0, ...boegen.map((a) => a.tiefe), ...pfeile.map((f) => f.laenge + f.h + 0.4));
  return { boegen, pfeile, hoehe: Math.max(8.5, bedarf + 1.8) };
}

/**
 * Bezeichnungen der Kontakte im Feld über der oberen oder unter der unteren Klemmennummer. Kurze stehen
 * waagrecht, lange senkrecht; dafür werden die Kästchen dieser Reihe bei allen Kontakten höher.
 */
function kontaktnamen(namen, breite) {
  const FELD = 4.7, HOECHSTENS = 15;
  const liste = Object.entries(namen).map(([k, text]) => ({ k: +k, text, quer: textBreite(text, 1.7) > breite }));
  const feld = Math.min(HOECHSTENS, Math.max(FELD, ...liste.filter((n) => n.quer).map((n) => textBreite(n.text, 2.2) + 0.9)));
  for (const n of liste) Object.assign(n, n.quer ? einpassen(n.text, feld - 0.8, breite, 2.2, 1.45) : einpassen(n.text, breite, FELD - 0.4, 2.4, 1.6));
  return { liste, feld, mehr: feld - FELD };
}

/** Alle Maße des Schaltprogramms. Dient der Zeichnung und der Trefferprüfung. */
export function aufteilung(p) {
  const s = { rueck: X0, schluessel: X0 + 9, text: X0 + 14.5, grad: X0 + 39, kontakte: X0 + 47.5 };
  const kb = Math.min(7.5, (X1 - s.kontakte) / p.kontakte);
  const xk = (k) => s.kontakte + kb * (k - 0.5);
  const rechts = s.kontakte + kb * p.kontakte;
  const oben = klemmenreihe(p, true, xk), unten = klemmenreihe(p, false, xk);
  const kopf = KOPF_OBEN + BALKEN;
  const halb = Math.min(2.2, kb * 0.4), namen = kontaktnamen(p.kontaktnamen, 2 * halb - 0.5), namenUnten = kontaktnamen(p.kontaktnamenUnten, 2 * halb - 0.5);
  const symbol = kopf + Math.max(oben.hoehe, 9), symbolEnde = symbol + SYMBOLHOEHE + namen.mehr + namenUnten.mehr;
  const mitte = symbolEnde - namenUnten.mehr - SYMBOLHOEHE / 2; // zwischen oberer und unterer Klemme
  namen.y = symbol + 1.3; namenUnten.y = symbolEnde - 1.3 - namenUnten.feld;
  const tabelleOben = symbolEnde + unten.hoehe;
  const z = zeilen(p);
  const zh = Math.min(6, (RAND_UNTEN - 21 - tabelleOben) / z.length);
  for (const a of oben.boegen) Object.assign(a, { y: symbol, nach: -1 });
  for (const a of unten.boegen) a.y = symbolEnde;
  z.forEach((r) => { r.y = tabelleOben + zh * r.i; r.my = r.y + zh / 2; });

  // Rückzug: überlappende Pfeile liegen nebeneinander
  const zu = new Map(z.map((r) => [r.g, r]));
  const pfeile = p.rueckzuege.map((r, nr) => ({ nr, ...r, a: zu.get(r.von), z: zu.get(r.nach) }))
    .map((r) => ({ ...r, o: Math.min(r.a.i, r.z.i), u: Math.max(r.a.i, r.z.i) })).sort((a, b) => (a.u - a.o) - (b.u - b.o) || a.o - b.o);
  pfeile.forEach((r, i) => {
    const belegt = new Set(pfeile.slice(0, i).filter((q) => q.o <= r.u && q.u >= r.o).map((q) => q.spur));
    r.spur = 0; while (belegt.has(r.spur)) r.spur++;
  });
  const spuren = Math.max(1, ...pfeile.map((r) => r.spur + 1));
  const schritt = Math.min(1.8, 5.2 / spuren);
  for (const r of pfeile) {
    const trifft = (g, ende) => pfeile.some((q) => (ende === 'nach' ? q.nach : q.von) === g);
    const ab = r.z.i > r.a.i ? 1 : -1;
    r.x1 = s.schluessel - 0.7;
    r.x = r.x1 - 2.6 - schritt * r.spur;
    // Kommt an derselben Stellung auch ein Pfeil an, rücken Anfang und Spitze auseinander
    r.ya = r.a.my + (trifft(r.von, 'nach') ? ab * zh * 0.24 : 0);
    r.yz = r.z.my - (trifft(r.nach, 'von') ? ab * zh * 0.24 : 0);
  }
  return { s, kb, xk, rechts, kopf, symbol, symbolEnde, mitte, halb, namen, namenUnten, tabelleOben, tabelleUnten: tabelleOben + zh * z.length, zh, zeilen: z, zu, oben, unten, rueckzuege: pfeile, spurBreite: schritt };
}

function zeichneRueckzug(b, r, farbe = ROT, strich) {
  b.linie(r.x1, r.ya, r.x, r.ya, farbe, 0.35, strich);
  b.linie(r.x, r.ya, r.x, r.yz, farbe, 0.35, strich);
  b.linie(r.x, r.yz, r.x1 - 1, r.yz, farbe, 0.35, strich);
  b.spitze(r.x1, r.yz, 0, 1.7, 0.75, farbe);
}
function zeichneVerbindung(b, x, y1, y2, zh, farbe = ROT, strich) {
  const ein = Math.min(0.9, zh * 0.2), l = Math.min(1.5, (y2 - y1) * 0.3);
  b.linie(x, y1 + ein + l * 0.8, x, y2 - ein - l * 0.8, farbe, 0.55, strich);
  b.spitze(x, y1 + ein, -90, l, 0.75, farbe);
  b.spitze(x, y2 - ein, 90, l, 0.75, farbe);
}

function balken(b, x, y, breite, text) {
  b.rechteck(x, y, breite, BALKEN, { fuellung: GRAU });
  b.text(text, x + 2, y + BALKEN / 2 + 1, 2.8, { farbe: WEISS, schrift: 'b' });
}

function zeichneProgramm(b, p, l) {
  const { s, kb, xk, rechts, kopf, symbol, symbolEnde, tabelleOben: to, tabelleUnten: tu, zh } = l;
  balken(b, X0, KOPF_OBEN, X1 - X0, 'Schaltprogramm / elektrische Funktion');

  // Spaltenköpfe, senkrecht geschrieben
  const kopftext = (t, x) => b.text(t, x + 0.85, to - 2, 2.5, { winkel: -90 });
  kopftext('Rückzug', (s.rueck + s.schluessel) / 2);
  kopftext('Schlüssel abziehbar', (s.schluessel + s.text) / 2);
  kopftext('Stellung / Beschriftung', (s.text + s.grad) / 2);
  kopftext('Grad', (s.grad + s.kontakte) / 2);

  // Klemmen und Kontakte wie in der Vorlage
  const { halb, namen, namenUnten } = l, kastOben = 7 + namen.mehr, kastUnten = 7 + namenUnten.mehr, r = 0.4;
  for (let k = 1; k <= p.kontakte; k++) {
    const x = xk(k), o = symbol + 1.3, u = symbolEnde - 1.3 - kastUnten;
    if (k > 1) { b.linie(x - kb / 2, kopf, x - kb / 2, kopf + 2.2); b.linie(x - kb / 2, to - 2.2, x - kb / 2, to); }
    b.linie(x, symbol + r, x, o); b.linie(x, symbolEnde - r, x, symbolEnde - 1.3);
    b.kreis(x, symbol, r); b.kreis(x, symbolEnde, r);
    b.rechteck(x - halb, o, 2 * halb, kastOben, { farbe: SCHWARZ, radius: 0.8 });
    b.rechteck(x - halb, u, 2 * halb, kastUnten, { farbe: SCHWARZ, radius: 0.8 });
    b.linie(x - halb, o + kastOben - 2.3, x + halb, o + kastOben - 2.3); b.linie(x - halb, u + 2.3, x + halb, u + 2.3);
    b.text(String(2 * k - 1), x, o + kastOben - 0.45, 2.1, { anker: 'mitte' });
    b.text(String(2 * k), x, u + 1.85, 2.1, { anker: 'mitte' });
    const a = o + kastOben + 0.9, e = u - 0.9;
    b.linie(x, o + kastOben, x, a - r); b.linie(x, u, x, e + r);
    b.kreis(x, a, r); b.kreis(x, e, r);
    b.linie(x - 0.9, a + 0.5, x, e - r);
  }

  for (const reihe of [namen, namenUnten]) for (const n of reihe.liste) {
    const x = xk(n.k), my = reihe.y + reihe.feld / 2, zl = n.groesse * 1.15;
    n.zeilen.forEach((t, i) => {
      const weg = (i - (n.zeilen.length - 1) / 2) * zl + n.groesse * 0.35;
      if (n.quer) b.text(t, x + weg, my, n.groesse, { farbe: ROT, anker: 'mitte', winkel: -90 });
      else b.text(t, x, my + weg, n.groesse, { farbe: ROT, anker: 'mitte' });
    });
  }

  // Brücken
  for (const reihe of [l.oben, l.unten]) for (const a of reihe.boegen) b.zug(bogenzug(a), { farbe: ROT, staerke: 0.35 });
  for (const [reihe, y, nach] of [[l.oben, symbol, -1], [l.unten, symbolEnde, 1]]) {
    for (const f of reihe.pfeile) {
      b.linie(f.x, y + 0.4 * nach, f.x, y + (f.laenge - 1.5) * nach, ROT, 0.35);
      b.spitze(f.x, y + (f.laenge - 0.3) * nach, 90 * nach, 1.5, 0.65);
      const anfang = y + f.laenge * nach;
      if (f.quer) {
        const zl = f.groesse * 1.15;
        f.zeilen.forEach((t, i) => b.text(t, f.x + (i - (f.zeilen.length - 1) / 2) * zl + f.groesse * 0.35, anfang + (nach > 0 ? f.h : 0) - 0.1 * nach, f.groesse, { farbe: ROT, winkel: -90 }));
      } else b.text(f.zeilen[0], f.x, anfang + (nach > 0 ? f.groesse * 0.8 : -0.1), f.groesse, { farbe: ROT, anker: 'mitte' });
    }
  }

  // Tabelle
  for (const z of l.zeilen) {
    b.linie(X0, z.y, rechts, z.y, SCHWARZ, z.haupt ? 0.2 : 0.1);
    if (!z.haupt) continue;
    const g = Math.min(2.9, zh * 0.8);
    b.text(z.text, s.grad + 1.2, z.my + g * 0.35, g, { farbe: BLAU });
    const t = p.beschriftungen[z.g];
    if (t) b.feld(t, s.text + 1, z.y + 0.1, s.grad - s.text - 1.8, zh - 0.2, g, Math.min(1.5, zh * 0.8), { farbe: ROT });
  }
  for (const x of [s.schluessel, s.text, s.grad]) b.linie(x, kopf, x, tu);
  for (let k = 1; k < p.kontakte; k++) b.linie(s.kontakte + k * kb, to, s.kontakte + k * kb, tu, SCHWARZ, 0.15);
  b.linie(s.kontakte, kopf, s.kontakte, tu, SCHWARZ, 0.4);
  b.linie(X0, kopf, X0, tu, SCHWARZ, 0.4); b.linie(rechts, kopf, rechts, tu, SCHWARZ, 0.4);
  b.linie(X0, tu, rechts, tu, SCHWARZ, 0.3);

  // Einträge
  const kx = Math.min(1.25, kb * 0.3), ky = Math.min(1.55, zh * 0.4);
  for (const v of p.verbindungen) zeichneVerbindung(b, xk(v.k), l.zu.get(v.von).my, l.zu.get(v.bis).my, zh);
  for (const x of p.kreuze) b.kreuz(xk(x.k), l.zu.get(x.g).my, kx, ky);
  for (const g of p.schluessel) b.kreuz((s.schluessel + s.text) / 2, l.zu.get(g).my, kx, ky);
  for (const r of l.rueckzuege) zeichneRueckzug(b, r);

  zeichneLegende(b, tu + 1.8);
}

function zeichneLegende(b, y) {
  const spalten = [X0 + 5, X0 + 58, X0 + 124], t = 2.6, F = BLAU;
  const text = (s, z, inhalt) => b.text(inhalt, spalten[s] + 6, y + 3.2 + z * 6.8 + 0.9, t);
  const m = (z) => y + 3.2 + z * 6.8;
  b.kreuz(spalten[0], m(0), 1.25, 1.55, F); text(0, 0, 'Kontakt geschlossen');
  b.kreuz(spalten[1], m(0) - 1.7, 1.1, 1.2, F, 0.4); b.kreuz(spalten[1], m(0) + 1.7, 1.1, 1.2, F, 0.4);
  zeichneVerbindung(b, spalten[1], m(0) - 1.7, m(0) + 1.7, 3.4, F); text(1, 0, 'Kontakt öffnet beim Umschalten nicht');
  b.zug(bogenzug({ x1: spalten[2] - 2.7, x2: spalten[2] + 2.7, y: m(0) + 1.2, tiefe: 2.7, nach: -1 }), { farbe: F, staerke: 0.35 }); text(2, 0, 'Brücke');
  zeichneRueckzug(b, { x: spalten[0] - 1.6, x1: spalten[0] + 1.6, ya: m(1) - 1.5, yz: m(1) + 1.5 }, F); text(0, 1, 'Rückzug (Stellung federt zurück)');
  b.kreuz(spalten[1], m(1), 1.25, 1.55, F); text(1, 1, 'in Spalte „Schlüssel abziehbar“: abziehbar');
  b.linie(spalten[2] - 0.9, m(1) - 1.9, spalten[2] - 0.9, m(1) + 0.4, F, 0.35); b.spitze(spalten[2] - 0.9, m(1) + 1.6, 90, 1.5, 0.65, F);
  b.text('3', spalten[2] + 0.4, m(1) + 1.1, 2.6, { farbe: F }); text(2, 1, 'Brücke zur Klemme der anderen Reihe');
  b.linie(X0, m(1) + 3.6, X1, m(1) + 3.6, GRAU, 0.15, [0.3, 0.6]);
  b.text('Die Reihenfolge der Kontakte, die Anschlussklemmenbezeichnung und der Schaltwinkel können aus technischen Gründen abgeändert werden.', (X0 + X1) / 2, m(1) + 6.8, 2.35, { anker: 'mitte' });
}

// ---------- Frontschild ----------
export const SCHILD = { x: X0 + 0.5, y: 24, b: 73, h: 64 };

function zeichneFrontschild(b, p) {
  const { x, y, b: br, h } = SCHILD;
  const cx = x + br / 2, cy = y + h / 2, r = 16.5;
  const punkt = (g, rad) => [cx + rad * Math.sin(g * Math.PI / 180), cy - rad * Math.cos(g * Math.PI / 180)];
  b.rechteck(x, y, br, h, { farbe: SCHWARZ, staerke: 0.5 });
  b.kreis(cx, cy, r, { staerke: 0.45 });

  const n = 360 / p.schritt;
  const schrift = { 30: 2.9, 20: 2.5, 15: 2.4, 10: 1.95 }[p.schritt];
  for (let i = 0; i < n; i++) {
    const g = i * p.schritt;
    b.linie(...punkt(g, r - 1.3), ...punkt(g, r + 1.3), SCHWARZ, 0.25);
    if (hatZwischenzeilen(p)) b.linie(...punkt(g + p.schritt / 2, r - 0.8), ...punkt(g + p.schritt / 2, r + 0.8), SCHWARZ, 0.15);
    if (p.schritt <= 15) { // eng: Zahlen strahlenförmig
      const [tx, ty] = punkt(g, r - 1.7 - textBreite('000', schrift) / 2);
      const w = g < 180 ? g - 90 : g + 90, q = w * Math.PI / 180;
      b.text(String(g), tx - Math.sin(q) * schrift * 0.35, ty + Math.cos(q) * schrift * 0.35, schrift, { farbe: BLAU, anker: 'mitte', winkel: w });
    } else {
      const [tx, ty] = punkt(g, r - (p.schritt === 30 ? 4.1 : 3.7));
      b.text(String(g), tx, ty + schrift * 0.35, schrift, { farbe: BLAU, anker: 'mitte' });
    }
  }

  // Beschriftungen: 0° und 180° oben und unten, die übrigen links und rechts gleichmäßig verteilt
  const eintraege = Object.entries(p.beschriftungen).map(([g, t]) => ({ g: +g, t }));
  const spalte = 15.5, oben = y + 1, unten = y + h - 1;
  let randOben = false, randUnten = false;
  for (const seite of [-1, 1]) {
    const liste = eintraege.filter((e) => e.g % 180 && (e.g < 180) === (seite > 0)).map((e) => ({ ...e, wunsch: cy - (r + 5) * Math.cos(e.g * Math.PI / 180) })).sort((a, c) => a.wunsch - c.wunsch);
    if (!liste.length) continue;
    const fach = Math.min(7.5, (unten - oben) / liste.length);
    let grenze = oben;
    for (const e of liste) { e.y = Math.max(e.wunsch - fach / 2, grenze); grenze = e.y + fach; }
    grenze = unten;
    for (const e of [...liste].reverse()) { e.y = Math.min(e.y, grenze - fach); grenze = e.y; }
    const aussen = seite < 0 ? x + 0.8 : x + br - 0.8, innen = aussen - seite * spalte;
    for (const e of liste) {
      const strich = e.y + fach - 0.35;
      b.zug([punkt(e.g, r + 1.3), [innen, strich], [aussen, strich]], { farbe: SCHWARZ, staerke: 0.2 });
      b.feld(e.t, Math.min(aussen, innen) + 0.3, e.y + 0.15, spalte - 0.6, fach - 0.7, 3.3, 1.5, { farbe: ROT, anker: 'mitte' });
      if (strich < cy - r - 2) randOben = true;
      if (e.y > cy + r + 1) randUnten = true;
    }
  }
  for (const e of eintraege.filter((q) => q.g % 180 === 0)) {
    const auf = e.g === 0, breite = (auf ? randOben : randUnten) ? 15 : 38, hoehe = 7.5;
    const strich = auf ? cy - r - 4.5 : cy + r + 4.5;
    const top = auf ? strich - hoehe - 0.4 : strich + 0.4;
    b.linie(...punkt(e.g, r + 1.3), cx, strich);
    b.linie(cx - breite / 2, strich, cx + breite / 2, strich);
    b.feld(e.t, cx - breite / 2 + 0.3, top, breite - 0.6, hoehe, 3.8, 1.5, { farbe: ROT, anker: 'mitte' });
  }
}

// ---------- Kopfdaten ----------
function zeichneKopf(b, p) {
  b.rechteck(X0, 10, X1 - X0, 6.4, { fuellung: BLAU });
  b.feld(p.bezeichnung ? `Kreuzerlplan: ${p.bezeichnung}` : 'Kreuzerlplan', X0 + 2, 10.3, X1 - X0 - 4, 5.8, 3.9, 2.2, { farbe: WEISS, schrift: 'b' });
  const x2 = 89.5, x3 = 139, y = 19;
  balken(b, X0, y, x2 - X0 - 0.4, 'Frontschild');
  balken(b, x2, y, x3 - x2 - 0.4, 'Schaltertype / Ausstattung');
  balken(b, x3, y, X1 - x3, 'Kundendaten');
  b.linie(x2 - 0.2, y, x2 - 0.2, 89.5); b.linie(x3 - 0.2, y, x3 - 0.2, 89.5);
  b.linie(X0, 89.5, X1, 89.5, SCHWARZ, 0.3);
  const feld = (name, wert, x, zy, lb, vb, h = 6.4) => {
    b.feld(name, x + 1.6, zy, lb - 2, 6.4, 2.45, 1.8);
    b.rechteck(x + lb, zy, vb, h, { fuellung: FELD });
    b.feld(wert, x + lb + 1.2, zy + 0.3, vb - 2.4, h - 0.6, 3.1, 1.5, { farbe: ROT });
  };
  const b2 = x3 - x2 - 0.4, b3 = X1 - x3;
  [['Schaltertype:', 'type'], ['Bauform:', 'bauform'], ['Frontschild:', 'frontschild'], ['Zusatzeinrichtung:', 'zusatz']]
    .forEach(([n, f], i) => feld(n, p.schalter[f], x2, 25.5 + i * 8.9, 20.5, b2 - 20.5));
  b.text('Bemerkung:', x2 + 1.6, 64.2, 2.45);
  b.rechteck(x2, 66, b2, 21.7, { fuellung: FELD });
  const bem = einpassen(p.schalter.bemerkung, b2 - 3.2, 20.5, 2.9, 1.5);
  bem.zeilen.forEach((z, i) => b.text(z, x2 + 1.6, 66.6 + bem.groesse * (1.15 * i + 0.92), bem.groesse, { farbe: ROT }));
  [['Kundennummer:', p.kunde.nummer], ['Name:', p.kunde.name], ['Straße:', p.kunde.strasse], ['Ort:', p.kunde.ort], ['Telefon:', p.kunde.telefon], ['E-Mail:', p.kunde.email], ['Datum:', datumText(p.kunde.datum)]]
    .forEach(([n, w], i) => feld(n, w, x3, 25.5 + i * 8.9, 19.5, b3 - 19.5));
}

/** Vorschau eines noch nicht fertigen Eintrags. */
function zeichneVorschau(b, p, l, v) {
  if (v.art === 'verbindung') {
    const [a, c] = [l.zeilen[v.von], l.zeilen[v.bis]].sort((q, w) => q.i - w.i);
    if (a !== c) zeichneVerbindung(b, l.xk(v.k), a.my, c.my, l.zh, BLAU);
  } else if (v.art === 'rueckzug') {
    const a = l.zeilen[v.von], z = l.zeilen[v.nach];
    if (a !== z) zeichneRueckzug(b, { x: l.s.schluessel - 3.3, x1: l.s.schluessel - 0.7, ya: a.my, yz: z.my }, BLAU);
  } else if (v.art === 'bruecke') {
    const y = (k) => (obereReihe(k) ? l.symbol : l.symbolEnde), x = (k) => l.xk(Math.ceil(k / 2));
    if (v.a === v.b) return;
    if (gleicheReihe([v.a, v.b])) b.zug(bogenzug({ x1: Math.min(x(v.a), x(v.b)), x2: Math.max(x(v.a), x(v.b)), y: y(v.a), tiefe: 5, nach: obereReihe(v.a) ? -1 : 1 }), { farbe: BLAU, staerke: 0.4 });
    else b.linie(x(v.a), y(v.a), x(v.b), y(v.b), BLAU, 0.4, [1, 0.8]);
  }
}

export const zeichneSeite = (p) => { const b = new Blatt(); zeichneKopf(b, p); zeichneFrontschild(b, p); zeichneProgramm(b, p, aufteilung(p)); return b.formen; };
export const zeichneSchild = (p) => { const b = new Blatt(); zeichneFrontschild(b, p); return b.formen; };
export const zeichneSchaltprogramm = (p, l) => { const b = new Blatt(); zeichneProgramm(b, p, l); return b.formen; };
export const zeichneEntwurf = (p, l, v) => { const b = new Blatt(); zeichneVorschau(b, p, l, v); return b.formen; };

// ---------- Trefferprüfung ----------
/** Was liegt am Punkt (mm)? { bereich: 'feld'|'klemme'|'rueckzug'|'schluessel'|'text'|'grad', … } oder null. */
export function treffer(p, l, x, y) {
  const { s } = l;
  if (x < X0 || x > l.rechts || y < l.kopf || y >= l.tabelleUnten) return null;
  const k = x >= s.kontakte ? Math.min(p.kontakte, Math.floor((x - s.kontakte) / l.kb) + 1) : 0;
  if (y < l.tabelleOben) {
    if (!k) return null;
    const unten = y >= l.mitte, n = unten ? l.namenUnten : l.namen;
    return { bereich: 'klemme', k, unten, klemme: unten ? 2 * k : 2 * k - 1, namensfeld: y > n.y && y < n.y + n.feld };
  }
  const zeile = l.zeilen[Math.min(l.zeilen.length - 1, Math.floor((y - l.tabelleOben) / l.zh))];
  if (k) return { bereich: 'feld', k, zeile };
  return { bereich: x < s.schluessel ? 'rueckzug' : x < s.text ? 'schluessel' : x < s.grad ? 'text' : 'grad', zeile };
}

const abstand = (px, py, [x1, y1], [x2, y2]) => {
  const dx = x2 - x1, dy = y2 - y1, t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(px - x1 - t * dx, py - y1 - t * dy);
};

/** Löschbare Einträge am Punkt. Mehrere nur bei Klemmen mit mehreren Brücken. */
export function eintraegeBei(p, l, x, y) {
  const t = treffer(p, l, x, y);
  if (!t) return [];
  if (t.bereich === 'klemme') {
    if (t.namensfeld && p[namensliste(t.unten)][t.k]) return [{ art: 'kontaktname', k: t.k, unten: t.unten }];
    const naechster = [...l.oben.boegen, ...l.unten.boegen].map((a) => {
      const pk = bogenpunkte(a);
      return { a, d: Math.min(...pk.slice(1).map((q, i) => abstand(x, y, pk[i], q))) };
    }).sort((q, w) => q.d - w.d)[0];
    const amKasten = y > l.symbol - 0.8 && y < l.symbolEnde + 0.8;
    if (!amKasten && naechster?.d < 0.9) return [{ art: 'bruecke', nr: naechster.a.nr }];
    return p.bruecken.map((b, nr) => ({ art: 'bruecke', nr, b })).filter((e) => e.b.includes(t.klemme) && (amKasten || !gleicheReihe(e.b)));
  }
  const g = t.zeile.g;
  if (t.bereich === 'feld') {
    const i = t.zeile.i;
    const nr = p.verbindungen.findIndex((v) => v.k === t.k && l.zu.get(v.von).i <= i && l.zu.get(v.bis).i >= i);
    const innen = nr >= 0 && l.zu.get(p.verbindungen[nr].von).i < i && l.zu.get(p.verbindungen[nr].bis).i > i;
    const kreuz = p.kreuze.some((q) => q.k === t.k && q.g === g);
    if (nr >= 0 && !(innen && kreuz)) return [{ art: 'verbindung', nr }];
    return kreuz ? [{ art: 'kreuz', k: t.k, g }] : [];
  }
  if (t.bereich === 'rueckzug') {
    const nah = l.rueckzuege.map((r) => ({ r, d: Math.min(abstand(x, y, [r.x1, r.ya], [r.x, r.ya]), abstand(x, y, [r.x, r.ya], [r.x, r.yz]), abstand(x, y, [r.x, r.yz], [r.x1, r.yz])) })).sort((a, b) => a.d - b.d)[0];
    if (nah?.d < 1) return [{ art: 'rueckzug', nr: nah.r.nr }];
    const nr = p.rueckzuege.findIndex((r) => r.von === g);
    return nr >= 0 ? [{ art: 'rueckzug', nr }] : [];
  }
  if (t.bereich === 'schluessel') return p.schluessel.includes(g) ? [{ art: 'schluessel', g }] : [];
  return p.beschriftungen[g] ? [{ art: 'beschriftung', g }] : [];
}

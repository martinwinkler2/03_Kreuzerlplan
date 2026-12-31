// Zeichnet den Plan als Liste einfacher Formen in Millimetern. Bildschirm (SVG) und PDF
// benutzen dieselbe Liste, deshalb sieht der Ausdruck aus wie die Bearbeitung.
import { zeilen, istOben, istQuerverweis, kontaktVon } from './modell.js';

export const FARBE = { linie: '#3a3f45', fein: '#a9afb6', text: '#1d2125', grau: '#6b737c', eintrag: '#b01e28', balken: '#4a5058', feld: '#eef0f2' };

const linie = (x1, y1, x2, y2, c = FARBE.linie, w = 0.18, obj) => ({ t: 'linie', x1, y1, x2, y2, c, w, obj });
const text = (x, y, s, g, o = {}) => ({ t: 'text', x, y, s: String(s), g, c: FARBE.text, a: 'start', rot: 0, ...o });
const kreuz = (x, y, r, obj) => [
  linie(x - r * 0.8, y - r, x + r * 0.8, y + r, FARBE.eintrag, 0.42, obj),
  linie(x - r * 0.8, y + r, x + r * 0.8, y - r, FARBE.eintrag, 0.42, obj)];
/** Pfeilspitze in (x,y), Richtung dx/dy als Einheitsvektor. */
const spitze = (x, y, dx, dy, l, obj) => ({
  t: 'flaeche', c: FARBE.eintrag, obj,
  p: [[x, y], [x - dx * l - dy * l * 0.45, y - dy * l + dx * l * 0.45], [x - dx * l + dy * l * 0.45, y - dy * l - dx * l * 0.45]],
});

export const LAYOUT_SCHIRM = { x: 0.3, y: 0.3, wRueck: 14, wKey: 6.5, wLabel: 32, wGrad: 9.5, wK: 6.1, hZeile: 4.9, zBogen: 6.5, zQuer: 6.5 };
export const LAYOUT_PDF = { wRueck: 11, wKey: 5.5, wLabel: 27.5, wGrad: 9.2, wK: 5.7, zBogen: 7, zQuer: 7 };
const H_KLEMMEN = 21;

export function geometrie(plan, L) {
  const z = zeilen(plan);
  const xKey = L.x + L.wRueck, xLabel = xKey + L.wKey, xGrad = xLabel + L.wLabel, xK = xGrad + L.wGrad;
  const yKlemmen = L.y + L.zQuer + L.zBogen;
  const yTab = yKlemmen + H_KLEMMEN + L.zBogen + L.zQuer;
  return {
    ...L, z, xKey, xLabel, xGrad, xK, yKlemmen, yTab,
    xEnde: xK + plan.kontakte * L.wK, yEnde: yTab + z.length * L.hZeile,
    kx: (k) => xK + (k - 0.5) * L.wK,
    zy: (i) => yTab + (i + 0.5) * L.hZeile,
    index: new Map(z.map((r, i) => [r.grad, i])),
    klemmeY: (kl) => (istOben(kl) ? yKlemmen : yKlemmen + H_KLEMMEN),
  };
}

/** Ordnet Intervallen Ebenen zu, sodass sich überlappende nicht aufeinander liegen. Kurze zuerst. */
function ebenen(liste) {
  const fertig = [];
  for (const e of [...liste].sort((p, q) => (p.bis - p.von) - (q.bis - q.von))) {
    const stoerend = fertig.filter((f) => f.von < e.bis && e.von < f.bis);
    e.ebene = 1 + Math.max(0, ...stoerend.map((f) => f.ebene));
    fertig.push(e);
  }
  return Math.max(1, ...fertig.map((e) => e.ebene));
}

/** Teilstücke von Zeile i nach j; läuft der Weg über den Tabellenrand, entstehen zwei. */
function stuecke(G, i, j, abwaerts) {
  const direkt = abwaerts ? j > i : j < i;
  if (direkt) return [[G.zy(i), G.zy(j)]];
  return abwaerts ? [[G.zy(i), G.yEnde], [G.yTab, G.zy(j)]] : [[G.zy(i), G.yTab], [G.yEnde, G.zy(j)]];
}

export function zeichneRueckzug(G, r, x, obj) {
  const i = G.index.get(r.von), j = G.index.get(r.nach);
  const rechts = G.xKey - 0.8;
  const f = stuecke(G, i, j, r.uhr).map(([a, b]) => linie(x, a, x, b, FARBE.eintrag, 0.42, obj));
  f.push(linie(x, G.zy(i), rechts, G.zy(i), FARBE.eintrag, 0.42, obj));
  f.push(linie(x, G.zy(j), rechts - 1.5, G.zy(j), FARBE.eintrag, 0.42, obj));
  f.push(spitze(rechts, G.zy(j), 1, 0, 2.1, obj));
  return f;
}

export function zeichneVerbindung(G, v, obj) {
  const x = G.kx(v.k), i = G.index.get(v.von), j = G.index.get(v.bis);
  const f = stuecke(G, i, j, true).map(([a, b]) => linie(x, a, x, b, FARBE.eintrag, 0.42, obj));
  const l = Math.min(1.9, G.hZeile * 0.42);
  f.push(spitze(x, G.zy(i), 0, -1, l, obj), spitze(x, G.zy(j), 0, 1, l, obj));
  return f;
}

export function zeichneBogen(G, a, b, tiefe, obj) {
  const x1 = G.kx(kontaktVon(a)), x2 = G.kx(kontaktVon(b));
  const d = istOben(a) ? -1 : 1, y = G.klemmeY(a) + d * 0.7, m = (x1 + x2) / 2, h = tiefe * d, q = 0.5523;
  const r = (x2 - x1) / 2;
  return { t: 'bogen', c: FARBE.eintrag, w: 0.42, obj, p: [[x1, y], [x1, y + h * q], [m - r * q, y + h], [m, y + h], [m + r * q, y + h], [x2, y + h * q], [x2, y]] };
}

export function zeichneSchaltprogramm(plan, G, messen, { leer = false } = {}) {
  const f = [], unten = G.yEnde, oben = G.y;
  // Raster
  G.z.forEach((r, i) => {
    const y = G.yTab + i * G.hZeile;
    if (r.haupt && r.text !== '') f.push({ t: 'rechteck', x: G.xGrad, y, b: G.wGrad, h: G.hZeile, fuell: FARBE.feld });
  });
  for (let i = 0; i <= G.z.length; i++) {
    const y = G.yTab + i * G.hZeile;
    f.push(linie(G.x, y, G.xEnde, y, i === 0 || i === G.z.length ? FARBE.linie : FARBE.fein, i === 0 ? 0.35 : 0.15));
  }
  for (const x of [G.x, G.xKey, G.xLabel, G.xGrad, G.xK]) f.push(linie(x, oben, x, unten, FARBE.linie, 0.25));
  for (let k = 1; k <= plan.kontakte; k++) f.push(linie(G.xK + k * G.wK, G.yTab, G.xK + k * G.wK, unten, k === plan.kontakte ? FARBE.linie : FARBE.fein, k === plan.kontakte ? 0.25 : 0.15));
  f.push(linie(G.x, oben, G.xEnde, oben), linie(G.xEnde, oben, G.xEnde, G.yTab, FARBE.linie, 0.25));

  // Spaltenköpfe
  const yK = G.yTab - 1.5;
  f.push(text(G.x + G.wRueck / 2 + 1, yK, 'Rückzug', 2.9, { rot: -90 }));
  f.push(text(G.xKey + G.wKey / 2 + 1, yK, 'Schlüssel abziehbar', 2.9, { rot: -90 }));
  f.push(text(G.xLabel + 1.2, yK, 'Stellung / Beschriftung', einpassen(messen, 'Stellung / Beschriftung', 2.9, G.wLabel - 2.2)));
  f.push(text(G.xGrad + G.wGrad / 2 + 1, yK, 'Grad', 2.9, { rot: -90 }));

  // Kontaktsymbole
  const y0 = G.yKlemmen, yU = y0 + H_KLEMMEN, kb = Math.min(4.4, G.wK - 1.1);
  for (let k = 1; k <= plan.kontakte; k++) {
    const x = G.kx(k);
    for (const [kl, yb] of [[2 * k - 1, y0 + 1.6], [2 * k, yU - 7.6]]) {
      f.push({ t: 'rechteck', x: x - kb / 2, y: yb, b: kb, h: 6, r: 0.8, c: FARBE.linie, w: 0.2 });
      f.push(text(x, yb + 4.05, kl, 2.9, { a: 'middle' }));
    }
    f.push(linie(x, y0 + 0.7, x, y0 + 1.6), linie(x, yU - 1.6, x, yU - 0.7));
    f.push(linie(x, y0 + 7.6, x, y0 + 8.1), linie(x, yU - 8.1, x, yU - 7.6));
    f.push(linie(x, yU - 9.3, x - 1.3, y0 + 8.9));
    for (const y of [y0, y0 + 8.6, yU - 8.6, yU]) f.push({ t: 'kreis', x, y, r: 0.55, c: FARBE.linie, w: 0.2, fuell: '#ffffff' });
  }

  // Gradzahlen und Beschriftungen
  G.z.forEach((r, i) => {
    const y = G.zy(i) + 1.05;
    if (r.haupt) f.push(text(G.xGrad + G.wGrad / 2, y, r.text, 3, { a: 'middle', c: FARBE.grau }));
    const b = plan.beschriftungen[r.grad];
    if (r.haupt && b && !leer) f.push(text(G.xLabel + 1.2, y, b, einpassen(messen, b, 3.2, G.wLabel - 2.2), { c: FARBE.eintrag }));
  });

  // Einträge
  for (const g of plan.schluessel) f.push(...kreuz(G.xKey + G.wKey / 2, G.zy(G.index.get(g)), Math.min(1.5, G.hZeile * 0.36), `schluessel:${g}`));
  const wege = plan.rueckzuege.map((r) => {
    const i = G.index.get(r.von), j = G.index.get(r.nach), direkt = r.uhr ? j > i : j < i;
    return { r, von: direkt ? Math.min(i, j) : -1, bis: direkt ? Math.max(i, j) : G.z.length };
  });
  const eb = ebenen(wege), abst = Math.min(2, (G.wRueck - 5.5) / Math.max(1, eb - 1));
  for (const w of wege) f.push(...zeichneRueckzug(G, w.r, G.xKey - 4.2 - (w.ebene - 1) * abst, `rueckzug:${w.r.von}`));
  for (const x of plan.kreuze) f.push(...kreuz(G.kx(x.k), G.zy(G.index.get(x.grad)), Math.min(1.6, G.hZeile * 0.38), `kreuz:${x.k}:${x.grad}`));
  for (const v of plan.verbindungen) f.push(...zeichneVerbindung(G, v, `verbindung:${v.k}:${v.von}:${v.bis}`));

  // Brücken: gleiche Reihe als Bogen, zwischen den Reihen als Querverweis
  const quer = new Map();
  for (const seite of [true, false]) {
    const l = plan.bruecken.filter((b) => !istQuerverweis(b) && istOben(b.a) === seite).map((b) => ({ b, von: kontaktVon(b.a), bis: kontaktVon(b.b) }));
    const n = ebenen(l);
    for (const e of l) f.push(zeichneBogen(G, e.b.a, e.b.b, (G.zBogen - 1.2) * (n === 1 ? 0.6 : 0.35 + 0.65 * (e.ebene - 1) / (n - 1)), `bruecke:${e.b.a}:${e.b.b}`));
  }
  for (const b of plan.bruecken.filter(istQuerverweis)) for (const [p, q] of [[b.a, b.b], [b.b, b.a]]) quer.set(p, [...(quer.get(p) ?? []), q]);
  for (const [kl, ziele] of quer) {
    const x = G.kx(kontaktVon(kl)), d = istOben(kl) ? -1 : 1, y = G.klemmeY(kl);
    const belegt = plan.bruecken.some((b) => !istQuerverweis(b) && istOben(b.a) === istOben(kl)
      && kontaktVon(b.a) <= kontaktVon(kl) && kontaktVon(b.b) >= kontaktVon(kl));
    const yP = y + d * (belegt ? G.zBogen + 0.6 : 3);
    const obj = `quer:${kl}`;
    f.push(linie(x, y + d * 0.7, x, yP, FARBE.eintrag, 0.42, obj), spitze(x, yP + d * 0.4, 0, d, 1.6, obj));
    const s = ziele.sort((p, q) => p - q).join(', ');
    const platz = Math.abs((d < 0 ? G.y : G.yTab) - yP) - 1.6;
    const g = einpassen(messen, s, 2.9, platz, true);
    // Kurze Ziele stehen waagrecht, mehrere hochkant.
    if (ziele.length === 1) f.push(text(x, d < 0 ? yP - 1.1 : yP + 3.2, s, 2.9, { a: 'middle', c: FARBE.eintrag, fett: true, obj }));
    else f.push(text(x + g * 0.35, d < 0 ? yP - 1 : yP + 1 + messen(s, g, true), s, g, { rot: -90, c: FARBE.eintrag, fett: true, obj }));
  }
  return f;
}

function einpassen(messen, s, g, breite, fett = false) {
  const b = messen(s, g, fett);
  return b > breite ? (g * breite) / b : g;
}

/** Teilt lange Schildtexte an Leerzeichen, Bindestrich oder Schrägstrich in höchstens zwei Zeilen. */
function umbruch(messen, s, g, breite) {
  if (messen(s, g, true) <= breite) return [s];
  let best = null;
  for (let i = 1; i < s.length; i++) {
    if (!/[\s\-/]/.test(s[i - 1])) continue;
    const t = [s.slice(0, i).trim(), s.slice(i).trim()];
    if (!t[0] || !t[1]) continue;
    const b = Math.max(messen(t[0], g, true), messen(t[1], g, true));
    if (!best || b < best.b) best = { b, t };
  }
  return best ? best.t : [s];
}

/** Rundes Frontschild, aus den beschrifteten Stellungen. x/y/b/h ist der Schildrahmen. */
export function zeichneFrontschild(plan, x, y, b, h, messen) {
  const f = [{ t: 'rechteck', x, y, b, h, c: FARBE.linie, w: 0.45 }];
  const mx = x + b / 2, my = y + h / 2, r = Math.min(b, h) * 0.285;
  const punkt = (g, rad) => [mx + rad * Math.sin((g * Math.PI) / 180), my - rad * Math.cos((g * Math.PI) / 180)];
  f.push({ t: 'kreis', x: mx, y: my, r, c: FARBE.linie, w: 0.35 });
  const haupt = zeilen(plan).filter((z) => z.haupt);
  const gz = Math.min(3, ((2 * Math.PI * r * 0.8) / haupt.length) * 0.62);
  for (const z of haupt) {
    const da = plan.beschriftungen[z.grad]?.trim();
    f.push(linie(...punkt(z.grad, r - (da ? 1.6 : 1)), ...punkt(z.grad, r + (da ? 1.6 : 0.6)), FARBE.linie, da ? 0.35 : 0.18));
    const [tx, ty] = punkt(z.grad, r - 1.6 - gz);
    f.push(text(tx, ty + gz * 0.35, z.text, gz, { a: 'middle', c: da ? FARBE.text : FARBE.grau, fett: !!da }));
  }
  const besch = haupt.filter((z) => plan.beschriftungen[z.grad]?.trim()).map((z) => ({ g: z.grad, s: plan.beschriftungen[z.grad].trim() }));
  const breit = b / 2 - 3;
  // Halbe Breite der Beschriftung bei 0° und 180°; dicht daneben beschriftete Stellungen machen sie schmaler.
  const mitte = new Map(besch.filter((e) => e.g % 180 === 0).map(({ g }) => {
    const nah = Math.min(...besch.filter((e) => e.g !== g).map((e) => Math.min(Math.abs(e.g - g), 360 - Math.abs(e.g - g))));
    return [g, nah <= 20 ? 6 : nah <= 30 ? 9 : 12];
  }));
  for (const { g, s } of besch.filter((e) => e.g % 180 === 0)) {
    const d = g === 0 ? -1 : 1, yl = my + d * (r + 5), hb = mitte.get(g);
    f.push(linie(mx, my + d * (r + 1.6), mx, yl, FARBE.linie, 0.2), linie(mx - hb, yl, mx + hb, yl, FARBE.linie, 0.2));
    f.push(text(mx, g === 0 ? yl - 1.1 : yl + 3.7, s, einpassen(messen, s, 3.8, hb === 12 ? b - 6 : 2 * hb, true), { a: 'middle', c: FARBE.eintrag, fett: true }));
  }
  for (const seite of [1, -1]) {
    const l = besch.filter((e) => e.g % 180 !== 0 && (e.g < 180) === (seite === 1))
      .map((e) => ({ ...e, p: punkt(e.g, r + 1.6), q: punkt(e.g, r + 4) })).sort((p, q) => p.q[1] - q.q[1]);
    if (!l.length) continue;
    // Beschriftungen mit Mindestabstand verteilen
    const yMin = y + 5.5, yMax = y + h - 1.5;
    const abst = Math.min(6.2, (yMax - yMin) / Math.max(1, l.length - 1));
    l.forEach((e, i) => { e.y = Math.max(e.q[1], i ? l[i - 1].y + abst : yMin); });
    for (let i = l.length - 1, grenze = yMax; i >= 0; i--) { l[i].y = Math.min(l[i].y, grenze); grenze = l[i].y - abst; }
    const aussen = mx + seite * (b / 2 - 1.5);
    for (const e of l) {
      // Knick liegt außerhalb des Kreises, damit die Linie nicht hineinläuft
      const dy = Math.abs(e.y - my), rr = r + 3;
      const kreisX = dy < rr ? Math.sqrt(rr * rr - dy * dy) : 0;
      const hb = dy > r + 1 ? mitte.get(e.y < my ? 0 : 180) : undefined;
      const knick = mx + seite * Math.max(Math.abs(e.q[0] - mx), kreisX, hb ? hb + 3 : 0);
      const platz = Math.abs(aussen - knick);
      const g0 = Math.min(3.6, abst * 0.8);
      const t = abst >= 6 ? umbruch(messen, e.s, g0, platz) : [e.s];
      const gr = Math.min(...t.map((s) => einpassen(messen, s, g0, platz, true)));
      f.push({ t: 'zug', c: FARBE.linie, w: 0.2, p: [e.p, [knick, e.y], [aussen, e.y]] });
      f.push(text((knick + aussen) / 2, e.y - 0.8, t[0], gr, { a: 'middle', c: FARBE.eintrag, fett: true }));
      if (t[1]) f.push(text((knick + aussen) / 2, e.y + gr * 0.8 + 0.3, t[1], gr, { a: 'middle', c: FARBE.eintrag, fett: true }));
    }
  }
  return f;
}

/** Ganze A4-Seite, 210 × 297 mm. */
export function zeichneSeite(plan, messen) {
  const X = 10, B = 190, f = [];
  const balken = (x, y, b, s) => { f.push({ t: 'rechteck', x, y, b, h: 5, fuell: FARBE.balken }, text(x + 2, y + 3.6, s, 3.3, { c: '#ffffff', fett: true })); };
  f.push(text(X, 15, 'Kreuzerlplan für Nockenschalter', 5.2, { fett: true }));
  if (plan.bezeichnung) f.push(text(X + B, 15, plan.bezeichnung, einpassen(messen, plan.bezeichnung, 4, 105), { a: 'end', c: FARBE.eintrag }));

  const y = 19, xS = X + 68, xD = xS + 62, bS = 60, bD = X + B - xD;
  balken(X, y, 66, 'Frontschild'); balken(xS, y, bS, 'Schaltertype / Ausstattung'); balken(xD, y, bD, 'Kundendaten');
  f.push(...zeichneFrontschild(plan, X, y + 6, 66, 62, messen));
  const feld = (x, yy, b, name, wert, wName) => {
    f.push(text(x, yy + 4.2, name, 2.9), { t: 'rechteck', x: x + wName, y: yy, b: b - wName, h: 6.2, fuell: FARBE.feld });
    if (wert) f.push(text(x + wName + 1.2, yy + 4.3, wert, einpassen(messen, wert, 3.4, b - wName - 2.4), { c: FARBE.eintrag }));
  };
  [['Schaltertype', 'schaltertype'], ['Bauform', 'bauform'], ['Frontschild', 'frontschild'], ['Zusatzeinrichtung', 'zusatzeinrichtung']]
    .forEach(([n, k], i) => feld(xS, y + 7 + i * 8.6, bS, n, plan[k], 23));
  f.push(text(xS, y + 45, 'Bemerkung', 2.9));
  const woerter = plan.bemerkung.split(/\s+/).filter(Boolean), zl = [''];
  for (const w of woerter) {
    const n = zl.at(-1) ? `${zl.at(-1)} ${w}` : w;
    if (messen(n, 3.4) <= bS - 2.4 || !zl.at(-1)) zl[zl.length - 1] = n; else zl.push(w);
  }
  f.push({ t: 'rechteck', x: xS, y: y + 46.5, b: bS, h: 21.5, fuell: FARBE.feld });
  zl.forEach((s, i) => f.push(text(xS + 1.2, y + 51 + i * 4.3, s, einpassen(messen, s, 3.4, bS - 2.4), { c: FARBE.eintrag })));
  const [j, m, t] = plan.datum.split('-');
  const datum = t ? `${t}.${m}.${j}` : plan.datum;
  [['Kundennummer', plan.kundennummer], ['Name', plan.kunde], ['Straße', plan.strasse], ['Ort', plan.ort], ['Telefon', plan.telefon], ['E-Mail', plan.email], ['Datum', datum]]
    .forEach(([n, w], i) => feld(xD, y + 7 + i * 8.6, bD, n, w, 20.5));

  const yP = y + 71;
  balken(X, yP, B, 'Schaltprogramm / elektrische Funktion');
  const L = { ...LAYOUT_PDF, x: X, y: yP + 5 };
  const kopf = 2 * (L.zBogen + L.zQuer) + H_KLEMMEN;
  L.hZeile = Math.min(5, (280 - L.y - kopf) / zeilen(plan).length);
  const G = geometrie(plan, L);
  f.push(...zeichneSchaltprogramm(plan, G, messen));

  // Legende
  const yL = 286;
  let x = X;
  const eintrag = (breite, formen, s) => { f.push(...formen(x), text(x + breite + 1.5, yL + 1, s, 2.8)); x += breite + 1.5 + messen(s, 2.8) + 6; };
  eintrag(2.6, (a) => kreuz(a + 1.3, yL, 1.5), 'Kontakt geschlossen');
  eintrag(2.6, (a) => [linie(a + 1.3, yL - 2.6, a + 1.3, yL + 2.6, FARBE.eintrag, 0.42), spitze(a + 1.3, yL - 2.8, 0, -1, 1.7), spitze(a + 1.3, yL + 2.8, 0, 1, 1.7)], 'öffnet beim Umschalten nicht');
  eintrag(6, (a) => [{ t: 'bogen', c: FARBE.eintrag, w: 0.42, p: [[a, yL - 1], [a, yL + 1.4], [a + 6, yL + 1.4], [a + 6, yL - 1]] }], 'Brücke');
  eintrag(2.6, (a) => [linie(a + 1.3, yL - 2, a + 1.3, yL + 1, FARBE.eintrag, 0.42), spitze(a + 1.3, yL + 1.8, 0, 1, 1.7)], 'Brücke zur Klemme (Querverweis)');
  eintrag(4, (a) => [{ t: 'zug', c: FARBE.eintrag, w: 0.42, p: [[a + 4, yL - 1.8], [a, yL - 1.8], [a, yL + 1.4], [a + 2.5, yL + 1.4]] }, spitze(a + 4, yL + 1.4, 1, 0, 1.8)], 'Rückzug');
  return f;
}

// ---- Ausgabe ----

const esc = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const n = (v) => Math.round(v * 1000) / 1000;

/** Formen als SVG-Markup. Mit `treffer` bekommt jeder Eintrag eine breite unsichtbare Klickfläche. */
export function alsSvg(formen, { treffer = false } = {}) {
  const strich = (f) => `stroke="${f.c ?? 'none'}" stroke-width="${n(f.w ?? 0)}" fill="${f.fuell ?? 'none'}"`;
  const pfad = (f) => (f.t === 'linie' ? `M${n(f.x1)} ${n(f.y1)}L${n(f.x2)} ${n(f.y2)}`
    : f.t === 'bogen' ? `M${f.p[0].map(n).join(' ')}C${f.p.slice(1).map((p) => p.map(n).join(' ')).join(' ')}`
      : `M${f.p.map((p) => p.map(n).join(' ')).join('L')}`);
  return formen.map((f) => {
    let s;
    if (f.t === 'rechteck') s = `<rect x="${n(f.x)}" y="${n(f.y)}" width="${n(f.b)}" height="${n(f.h)}" rx="${f.r ?? 0}" ${strich(f)}/>`;
    else if (f.t === 'kreis') s = `<circle cx="${n(f.x)}" cy="${n(f.y)}" r="${n(f.r)}" ${strich(f)}/>`;
    else if (f.t === 'text') s = `<text x="${n(f.x)}" y="${n(f.y)}" font-size="${n(f.g)}" fill="${f.c}" text-anchor="${f.a}"${f.fett ? ' font-weight="600"' : ''}${f.rot ? ` transform="rotate(${f.rot} ${n(f.x)} ${n(f.y)})"` : ''}>${esc(f.s)}</text>`;
    else if (f.t === 'flaeche') s = `<path d="${pfad(f)}Z" fill="${f.c}"/>`;
    else s = `<path d="${pfad(f)}" ${strich(f)} stroke-linejoin="round" stroke-linecap="round"/>`;
    if (!treffer || !f.obj) return s;
    const weit = f.t === 'linie' || f.t === 'bogen' ? `<path d="${pfad(f)}" stroke="transparent" stroke-width="2.4" fill="none"/>` : '';
    return `<g data-obj="${f.obj}">${s}${weit}</g>`;
  }).join('');
}

/** Formen in ein jsPDF-Dokument (Einheit mm) mit eingebetteter Schrift „Plex“. */
export function inPdf(formen, doc, messen) {
  const PT = 72 / 25.4;
  doc.setLineCap('round'); doc.setLineJoin('round');
  const stil = (f) => {
    if (f.c) { doc.setDrawColor(f.c); doc.setLineWidth(f.w); }
    if (f.fuell) doc.setFillColor(f.fuell);
    return f.c && f.fuell ? 'FD' : f.fuell ? 'F' : 'S';
  };
  const rel = (p) => p.slice(1).map((q, i) => [q[0] - p[i][0], q[1] - p[i][1]]);
  for (const f of formen) {
    if (f.t === 'text') {
      doc.setFont('Plex', f.fett ? 'bold' : 'normal'); doc.setFontSize(f.g * PT); doc.setTextColor(f.c);
      const v = f.a === 'start' ? 0 : messen(f.s, f.g, f.fett) * (f.a === 'middle' ? 0.5 : 1), w = (f.rot * Math.PI) / 180;
      doc.text(f.s, f.x - v * Math.cos(w), f.y - v * Math.sin(w), { angle: -f.rot });
    } else if (f.t === 'linie') { stil(f); doc.line(f.x1, f.y1, f.x2, f.y2); }
    else if (f.t === 'rechteck') { const s = stil(f); if (f.r) doc.roundedRect(f.x, f.y, f.b, f.h, f.r, f.r, s); else doc.rect(f.x, f.y, f.b, f.h, s); }
    else if (f.t === 'kreis') doc.circle(f.x, f.y, f.r, stil(f));
    else if (f.t === 'zug') { stil(f); doc.lines(rel(f.p), f.p[0][0], f.p[0][1], [1, 1], 'S', false); }
    else if (f.t === 'flaeche') { doc.setFillColor(f.c); doc.lines(rel(f.p), f.p[0][0], f.p[0][1], [1, 1], 'F', true); }
    else if (f.t === 'bogen') {
      stil(f);
      const seg = [];
      for (let i = 0; i + 3 < f.p.length; i += 3) seg.push([1, 2, 3].flatMap((o) => [f.p[i + o][0] - f.p[i][0], f.p[i + o][1] - f.p[i][1]]));
      doc.lines(seg, f.p[0][0], f.p[0][1], [1, 1], 'S', false);
    }
  }
}


// Gibt die Formen aus zeichnung.js als SVG oder PDF aus.
import { SEITE } from './zeichnung.js';

const FAMILIE = { n: 'KP Jost', b: 'KP Jost Halbfett', f: 'KP DejaVu' };
const z = (n) => String(Math.round(n * 1000) / 1000);
const sicher = (t) => t.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export function alsSvg(formen) {
  const strich = (f) => `fill="${f.fuellung || 'none'}"${f.farbe ? ` stroke="${f.farbe}" stroke-width="${f.staerke}"` : ''}${f.strich ? ` stroke-dasharray="${f.strich.join(' ')}"` : ''}`;
  return formen.map((f) => {
    if (f.art === 'linie') return `<line x1="${z(f.x1)}" y1="${z(f.y1)}" x2="${z(f.x2)}" y2="${z(f.y2)}" ${strich(f)}/>`;
    if (f.art === 'rechteck') return `<rect x="${z(f.x)}" y="${z(f.y)}" width="${z(f.b)}" height="${z(f.h)}" rx="${f.radius}" ${strich(f)}/>`;
    if (f.art === 'kreis') return `<circle cx="${z(f.x)}" cy="${z(f.y)}" r="${f.r}" ${strich(f)}/>`;
    if (f.art === 'zug') return `<path d="${f.punkte.map((p, i) => (i ? (p.length === 6 ? 'C' : 'L') : 'M') + p.map(z).join(' ')).join('')}${f.fuellung ? 'Z' : ''}" ${strich(f)}/>`;
    const dreh = f.winkel ? ` transform="rotate(${f.winkel} ${z(f.x)} ${z(f.y)})"` : '';
    return `<text x="${z(f.x)}" y="${z(f.y)}" font-family="${FAMILIE[f.schrift]}" font-size="${z(f.groesse)}" fill="${f.farbe}"${dreh}>${sicher(f.text)}</text>`;
  }).join('');
}

let vorbereitet;
function laden() {
  vorbereitet ??= (async () => {
    if (!window.jspdf) {
      await new Promise((ok, fehler) => {
        const s = document.createElement('script');
        s.src = 'vendor/jspdf.umd.min.js'; s.onload = ok; s.onerror = () => fehler(new Error('Die PDF-Ausgabe konnte nicht geladen werden.'));
        document.head.append(s);
      });
    }
    const schriften = {};
    await Promise.all(Object.entries({ n: 'Jost-Regular.ttf', b: 'Jost-SemiBold.ttf', f: 'DejaVuSans-Teil.ttf' }).map(async ([k, datei]) => {
      const antwort = await fetch(`fonts/${datei}`);
      if (!antwort.ok) throw new Error('Die Schriften für das PDF konnten nicht geladen werden.');
      const bytes = new Uint8Array(await antwort.arrayBuffer());
      let s = '';
      for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192));
      schriften[k] = { datei, inhalt: btoa(s) };
    }));
    return schriften;
  })().catch((e) => { vorbereitet = undefined; throw e; });
  return vorbereitet;
}

export async function alsPdf(formen, titel) {
  const schriften = await laden();
  const pdf = new window.jspdf.jsPDF({ unit: 'mm', format: [SEITE.b, SEITE.h], orientation: 'portrait', compress: true });
  pdf.setProperties({ title: titel, creator: 'Kreuzerlplan' });
  for (const k of new Set(formen.filter((f) => f.art === 'text').map((f) => f.schrift))) {
    pdf.addFileToVFS(schriften[k].datei, schriften[k].inhalt);
    pdf.addFont(schriften[k].datei, k, 'normal');
  }
  for (const f of formen) {
    if (f.art === 'text') {
      pdf.setFont(f.schrift, 'normal'); pdf.setFontSize(f.groesse * 72 / 25.4); pdf.setTextColor(f.farbe);
      pdf.text(f.text, f.x, f.y, { angle: -f.winkel });
      continue;
    }
    if (f.farbe) { pdf.setDrawColor(f.farbe); pdf.setLineWidth(f.staerke); }
    if (f.fuellung) pdf.setFillColor(f.fuellung);
    pdf.setLineDashPattern(f.strich || [], 0);
    const stil = f.fuellung && f.farbe ? 'FD' : f.fuellung ? 'F' : 'S';
    if (f.art === 'linie') pdf.line(f.x1, f.y1, f.x2, f.y2);
    else if (f.art === 'kreis') pdf.circle(f.x, f.y, f.r, stil);
    else if (f.art === 'rechteck') { if (f.radius) pdf.roundedRect(f.x, f.y, f.b, f.h, f.radius, f.radius, stil); else pdf.rect(f.x, f.y, f.b, f.h, stil); }
    else {
      const [[x0, y0], ...rest] = f.punkte;
      let [x, y] = [x0, y0];
      const deltas = rest.map((p) => { const d = p.map((w, i) => w - (i % 2 ? y : x)); [x, y] = p.slice(-2); return d; });
      pdf.lines(deltas, x0, y0, [1, 1], stil, Boolean(f.fuellung));
    }
  }
  return pdf.output('blob');
}

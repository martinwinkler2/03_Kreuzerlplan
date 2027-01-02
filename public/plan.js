// Modell eines Kreuzerlplans. Läuft im Browser und im Server, ohne Abhängigkeiten.
// Stellungen werden als Grad 0–359 gespeichert, Zwischenzeilen als Grad dazwischen (z. B. 285).

export const SCHRITTE = [10, 15, 20, 30];
export const MAX_KONTAKTE = 24;
export const LAENGE = {
  bezeichnung: 120, beschriftung: 24, kontaktname: 20,
  type: 60, bauform: 60, frontschild: 60, zusatz: 60, bemerkung: 300,
  nummer: 40, name: 80, strasse: 80, ort: 80, telefon: 40, email: 80, datum: 10,
};
export const SCHALTERFELDER = ['type', 'bauform', 'frontschild', 'zusatz', 'bemerkung'];
export const KUNDENFELDER = ['nummer', 'name', 'strasse', 'ort', 'telefon', 'email', 'datum'];

const norm = (g) => ((g % 360) + 360) % 360;
const kopie = (o) => JSON.parse(JSON.stringify(o));
const zweistellig = (n) => String(n).padStart(2, '0');
export const heute = (d = new Date()) => `${d.getFullYear()}-${zweistellig(d.getMonth() + 1)}-${zweistellig(d.getDate())}`;
export const datumText = (iso) => (/^\d{4}-\d\d-\d\d$/.test(iso) ? iso.split('-').reverse().join('.') : '');

export function neuerPlan() {
  return {
    bezeichnung: '',
    schalter: { type: '', bauform: '', frontschild: '', zusatz: '', bemerkung: '' },
    kunde: { nummer: '', name: '', strasse: '', ort: '', telefon: '', email: '', datum: heute() },
    schritt: 30, start: 270, kontakte: MAX_KONTAKTE, zwischenzeilen: true,
    beschriftungen: {}, // { "270": "VORLAUF" }
    kontaktnamen: {},   // { "1": "K1" }, Bezeichnung je Kontakt im oberen Kästchen
    kontaktnamenUnten: {}, // ebenso im unteren Kästchen
    kreuze: [],         // { k: Kontakt, g: Grad }
    verbindungen: [],   // { k, von, bis }  von steht in der Tabelle über bis
    bruecken: [],       // [kleinere Klemme, größere Klemme]
    rueckzuege: [],     // { von, nach, ab: true = nach unten }
    schluessel: [],     // Grad
  };
}

export const hatZwischenzeilen = (p) => p.zwischenzeilen && p.schritt >= 20;

/** Alle Tabellenzeilen von oben nach unten. */
export function zeilen(p) {
  const zwischen = hatZwischenzeilen(p);
  const erg = [];
  for (let n = 0; n < 360 / p.schritt; n++) {
    const g = norm(p.start + n * p.schritt);
    erg.push({ i: erg.length, g, haupt: true, text: String(n === 0 ? p.start : g) });
    if (zwischen) erg.push({ i: erg.length, g: norm(g + p.schritt / 2), haupt: false, text: '' });
  }
  return erg;
}
const zeilenIndex = (p) => new Map(zeilen(p).map((z) => [z.g, z]));

export const hatKreuz = (p, k, g) => p.kreuze.some((x) => x.k === k && x.g === g);
export const obereReihe = (klemme) => klemme % 2 === 1;
export const gleicheReihe = ([a, b]) => a % 2 === b % 2;
export const klemmen = (k) => `${2 * k - 1}/${2 * k}`;

/** Querverweise je Klemme: Map Klemme -> sortierte Zielklemmen. */
export function verweise(p) {
  const m = new Map();
  for (const b of p.bruecken.filter((x) => !gleicheReihe(x))) {
    for (const [von, nach] of [b, [b[1], b[0]]]) m.set(von, [...(m.get(von) || []), nach].sort((x, y) => x - y));
  }
  return m;
}

// Änderungen liefern { plan } oder { fehler }, dazu gegebenenfalls einen Hinweis. Das Original bleibt unberührt.

export function kreuzUmschalten(p, k, g) {
  const n = kopie(p);
  if (!hatKreuz(p, k, g)) { n.kreuze.push({ k, g }); return { plan: n }; }
  n.kreuze = n.kreuze.filter((x) => !(x.k === k && x.g === g));
  n.verbindungen = n.verbindungen.filter((v) => !(v.k === k && (v.von === g || v.bis === g)));
  return { plan: n, hinweis: n.verbindungen.length < p.verbindungen.length ? 'Die Verbindung an diesem Kreuz wurde mit entfernt.' : '' };
}

export function verbindungSetzen(p, k, g1, g2) {
  const idx = zeilenIndex(p);
  const a = idx.get(g1), b = idx.get(g2);
  if (a.i === b.i) return { fehler: 'Bitte zwei verschiedene Felder wählen.' };
  const [oben, unten] = a.i < b.i ? [a, b] : [b, a];
  if (p.verbindungen.some((v) => v.k === k && idx.get(v.von).i < unten.i && idx.get(v.bis).i > oben.i)) {
    return { fehler: `Am Kontakt ${klemmen(k)} verläuft hier schon eine Verbindung. Bitte diese zuerst löschen.` };
  }
  const n = kopie(p);
  for (const z of [oben, unten]) if (!hatKreuz(n, k, z.g)) n.kreuze.push({ k, g: z.g });
  n.verbindungen.push({ k, von: oben.g, bis: unten.g });
  return { plan: n };
}

export function brueckeSetzen(p, a, b) {
  if (a === b) return { fehler: 'Bitte zwei verschiedene Klemmen wählen.' };
  const paar = [Math.min(a, b), Math.max(a, b)];
  if (p.bruecken.some((x) => x[0] === paar[0] && x[1] === paar[1])) return { fehler: `Die Brücke ${paar[0]}–${paar[1]} gibt es schon.` };
  const n = kopie(p);
  n.bruecken.push(paar);
  return { plan: n };
}

export function rueckzugSetzen(p, von, nach) {
  if (von === nach) return { fehler: 'Bitte zwei verschiedene Stellungen wählen.' };
  const idx = zeilenIndex(p);
  const n = kopie(p);
  n.rueckzuege = n.rueckzuege.filter((r) => r.von !== von);
  const ersetzt = n.rueckzuege.length < p.rueckzuege.length;
  n.rueckzuege.push({ von, nach, ab: idx.get(nach).i > idx.get(von).i });
  return { plan: n, hinweis: ersetzt ? `Der bisherige Rückzug von ${von}° wurde ersetzt.` : '' };
}

export function schluesselUmschalten(p, g) {
  const n = kopie(p);
  n.schluessel = n.schluessel.includes(g) ? n.schluessel.filter((x) => x !== g) : [...n.schluessel, g];
  return { plan: n };
}

export function beschriften(p, g, text) {
  const n = kopie(p);
  const t = text.trim().slice(0, LAENGE.beschriftung);
  if (t) n.beschriftungen[g] = t; else delete n.beschriftungen[g];
  return { plan: n };
}

/** Feld des Plans mit den Bezeichnungen der oberen oder unteren Kästchen. */
export const namensliste = (unten) => (unten ? 'kontaktnamenUnten' : 'kontaktnamen');

export function kontaktBenennen(p, k, text, unten = false) {
  const n = kopie(p), namen = n[namensliste(unten)];
  const t = text.trim().slice(0, LAENGE.kontaktname);
  if (t) namen[k] = t; else delete namen[k];
  return { plan: n };
}

/** Löscht genau einen Eintrag, wie ihn die Trefferprüfung der Zeichnung liefert. */
export function loeschen(p, e) {
  const n = kopie(p);
  if (e.art === 'verbindung') n.verbindungen.splice(e.nr, 1);
  else if (e.art === 'bruecke') n.bruecken.splice(e.nr, 1);
  else if (e.art === 'rueckzug') n.rueckzuege.splice(e.nr, 1);
  else if (e.art === 'kreuz') return kreuzUmschalten(p, e.k, e.g);
  else if (e.art === 'schluessel') return schluesselUmschalten(p, e.g);
  else if (e.art === 'beschriftung') delete n.beschriftungen[e.g];
  else if (e.art === 'kontaktname') delete n[namensliste(e.unten)][e.k];
  return { plan: n };
}

/**
 * Ändert Schrittweite, Startwert, Kontaktzahl oder Zwischenzeilen.
 * `entfernt` nennt, was danach nicht mehr in den Plan passt. Die App fragt dann vor dem Übernehmen nach.
 */
export function einstellen(p, aenderung) {
  const n = Object.assign(kopie(p), aenderung);
  n.start = Math.floor(n.start / n.schritt) * n.schritt;
  const idx = zeilenIndex(n);
  const haupt = (g) => idx.get(g)?.haupt === true;
  const entfernt = [];
  const behalten = (liste, passt, name) => liste.filter((x) => passt(x) || (entfernt.push(name(x)), false));

  n.beschriftungen = Object.fromEntries(behalten(Object.entries(n.beschriftungen), ([g]) => haupt(+g), ([g, t]) => `Beschriftung „${t}“ bei ${g}°`));
  for (const unten of [false, true]) {
    const f = namensliste(unten);
    n[f] = Object.fromEntries(behalten(Object.entries(n[f]), ([k]) => +k <= n.kontakte, ([k, t]) => `Bezeichnung „${t}“ ${unten ? 'unten ' : ''}am Kontakt ${klemmen(+k)}`));
  }
  n.kreuze = behalten(n.kreuze, (x) => x.k <= n.kontakte && idx.has(x.g), (x) => `Kreuz ${klemmen(x.k)} bei ${x.g}°`);
  n.verbindungen = behalten(n.verbindungen, (v) => v.k <= n.kontakte && idx.has(v.von) && idx.has(v.bis) && idx.get(v.von).i < idx.get(v.bis).i,
    (v) => `Verbindung ${klemmen(v.k)} von ${v.von}° bis ${v.bis}°`);
  n.bruecken = behalten(n.bruecken, (b) => b[1] <= 2 * n.kontakte, (b) => `Brücke ${b[0]}–${b[1]}`);
  n.rueckzuege = behalten(n.rueckzuege, (r) => haupt(r.von) && haupt(r.nach) && (idx.get(r.nach).i > idx.get(r.von).i) === r.ab, (r) => `Rückzug von ${r.von}° nach ${r.nach}°`);
  n.schluessel = behalten(n.schluessel, haupt, (g) => `Schlüssel abziehbar bei ${g}°`);
  return { plan: n, entfernt };
}

/** Bringt fremde Daten in eine gültige Form. Wirft einen Fehler, wenn das kein Plan ist. */
export function pruefen(roh) {
  const objekt = (o) => o && typeof o === 'object' && !Array.isArray(o);
  if (!objekt(roh)) throw new Error('Das ist kein gültiger Kreuzerlplan.');
  const p = neuerPlan();
  const text = (v, max) => (typeof v === 'string' ? v.normalize('NFC').replace(/[\u0000-\u0009\u000B-\u001F\u007F]/g, ' ').slice(0, max) : '');
  p.bezeichnung = text(roh.bezeichnung, LAENGE.bezeichnung).trim();
  for (const f of SCHALTERFELDER) p.schalter[f] = text(roh.schalter?.[f], LAENGE[f]);
  for (const f of KUNDENFELDER) p.kunde[f] = text(roh.kunde?.[f], LAENGE[f]);
  if (p.kunde.datum && !datumText(p.kunde.datum)) p.kunde.datum = '';
  if (!SCHRITTE.includes(roh.schritt)) throw new Error('Die Schrittweite des Plans ist ungültig.');
  if (!Number.isInteger(roh.kontakte) || roh.kontakte < 1 || roh.kontakte > MAX_KONTAKTE) throw new Error('Die Kontaktzahl des Plans ist ungültig.');
  if (!Number.isInteger(roh.start) || roh.start < 0 || roh.start > 360 || roh.start % roh.schritt) throw new Error('Der Startwert des Plans ist ungültig.');
  Object.assign(p, { schritt: roh.schritt, kontakte: roh.kontakte, start: roh.start, zwischenzeilen: roh.zwischenzeilen !== false });

  const zahl = Number.isInteger;
  const liste = (v) => (Array.isArray(v) ? v : []);
  const einmal = (l, schluessel) => [...new Map(l.map((x) => [schluessel(x), x])).values()];
  if (objekt(roh.beschriftungen)) {
    for (const [g, t] of Object.entries(roh.beschriftungen)) if (/^\d{1,3}$/.test(g) && text(t, LAENGE.beschriftung).trim()) p.beschriftungen[g] = text(t, LAENGE.beschriftung).trim();
  }
  for (const f of [namensliste(false), namensliste(true)]) {
    if (!objekt(roh[f])) continue; // fehlt bei Plänen aus älteren Fassungen
    for (const [k, t] of Object.entries(roh[f])) if (/^[1-9]\d?$/.test(k) && text(t, LAENGE.kontaktname).trim()) p[f][k] = text(t, LAENGE.kontaktname).trim();
  }
  p.kreuze = einmal(liste(roh.kreuze).filter((x) => zahl(x?.k) && x.k > 0 && zahl(x.g)).map(({ k, g }) => ({ k, g })), (x) => `${x.k}:${x.g}`);
  p.verbindungen = einmal(liste(roh.verbindungen).filter((v) => zahl(v?.k) && v.k > 0 && zahl(v.von) && zahl(v.bis)).map(({ k, von, bis }) => ({ k, von, bis })), (v) => `${v.k}:${v.von}:${v.bis}`);
  p.bruecken = einmal(liste(roh.bruecken).filter((b) => Array.isArray(b) && b.length === 2 && b.every((x) => zahl(x) && x > 0) && b[0] < b[1]).map((b) => [...b]), String);
  p.rueckzuege = einmal(liste(roh.rueckzuege).filter((r) => zahl(r?.von) && zahl(r.nach) && r.von !== r.nach).map((r) => ({ von: r.von, nach: r.nach, ab: r.ab === true })), (r) => r.von);
  p.schluessel = [...new Set(liste(roh.schluessel).filter(zahl))];
  return einstellen(p, {}).plan;
}

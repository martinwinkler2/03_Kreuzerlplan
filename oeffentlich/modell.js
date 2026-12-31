// Datenmodell eines Kreuzerlplans. Läuft unverändert im Browser und im Server.

export const SCHRITTWEITEN = [10, 15, 20, 30];
export const MAX_KONTAKTE = 24;

/** Textfelder mit Höchstlänge. */
export const TEXTFELDER = {
  bezeichnung: 80, schaltertype: 40, bauform: 40, frontschild: 40, zusatzeinrichtung: 40, bemerkung: 90,
  kundennummer: 30, kunde: 60, strasse: 60, ort: 60, telefon: 40, email: 80, datum: 10,
};
export const MAX_BESCHRIFTUNG = 24;

export function neuerPlan(datum = '') {
  const plan = {
    schrittweite: 30, startwert: 270, zwischenzeilen: true, kontakte: MAX_KONTAKTE,
    beschriftungen: {},   // { "270": "VORLAUF" }
    kreuze: [],           // { k: Kontakt 1..24, grad }
    verbindungen: [],     // { k, von, bis } im Uhrzeigersinn von → bis
    bruecken: [],         // { a, b } Klemmennummern, a < b
    rueckzuege: [],       // { von, nach, uhr } uhr = Drehsinn im Uhrzeigersinn
    schluessel: [],       // Grad
  };
  for (const f of Object.keys(TEXTFELDER)) plan[f] = '';
  plan.datum = datum;
  return plan;
}

export const kopie = (o) => JSON.parse(JSON.stringify(o));
export const norm = (g) => ((g % 360) + 360) % 360;
export const kontaktVon = (klemme) => Math.ceil(klemme / 2);
export const istOben = (klemme) => klemme % 2 === 1;
export const istQuerverweis = (b) => istOben(b.a) !== istOben(b.b);
/** Zwischenzeilen gibt es nur bei groben Schritten, sonst passt der Plan nicht lesbar auf A4. */
export const zwischenMoeglich = (schrittweite) => schrittweite >= 20;

/** Zeilen in Planreihenfolge. `text` ist die Gradzahl, wie sie gezeigt wird. */
export function zeilen(plan) {
  const { schrittweite: s, startwert } = plan;
  const mitZwischen = plan.zwischenzeilen && zwischenMoeglich(s);
  const r = [];
  for (let i = 0; i < 360 / s; i++) {
    const g = startwert + i * s;
    r.push({ grad: norm(g), haupt: true, text: String(i === 0 ? startwert : norm(g)) });
    if (mitZwischen) r.push({ grad: norm(g + s / 2), haupt: false, text: '' });
  }
  return r;
}

export function startwerte(schrittweite) {
  const r = [];
  for (let g = 0; g <= 360; g += schrittweite) r.push(g);
  return r;
}

export const hatKreuz = (plan, k, grad) => plan.kreuze.some((x) => x.k === k && x.grad === grad);

export function kreuzUmschalten(plan, k, grad) {
  if (hatKreuz(plan, k, grad)) {
    plan.kreuze = plan.kreuze.filter((x) => !(x.k === k && x.grad === grad));
    // Eine Verbindung ohne Endkreuz wäre sinnlos.
    plan.verbindungen = plan.verbindungen.filter((v) => !(v.k === k && (v.von === grad || v.bis === grad)));
  } else plan.kreuze.push({ k, grad });
}

/** Zeichnet oder entfernt eine unterbrechungsfreie Verbindung; fehlende Endkreuze kommen dazu. */
export function verbindungUmschalten(plan, k, von, bis) {
  if (von === bis) return;
  const i = plan.verbindungen.findIndex((v) => v.k === k && v.von === von && v.bis === bis);
  if (i >= 0) { plan.verbindungen.splice(i, 1); return; }
  for (const g of [von, bis]) if (!hatKreuz(plan, k, g)) plan.kreuze.push({ k, grad: g });
  plan.verbindungen.push({ k, von, bis });
}

export function brueckeUmschalten(plan, x, y) {
  if (x === y) return;
  const a = Math.min(x, y), b = Math.max(x, y);
  const i = plan.bruecken.findIndex((v) => v.a === a && v.b === b);
  if (i >= 0) plan.bruecken.splice(i, 1);
  else plan.bruecken.push({ a, b });
}

/** Aus jeder Stellung gibt es höchstens einen Rückzug. */
export function rueckzugUmschalten(plan, von, nach, uhr) {
  if (von === nach) return;
  const gleich = plan.rueckzuege.some((r) => r.von === von && r.nach === nach && r.uhr === uhr);
  plan.rueckzuege = plan.rueckzuege.filter((r) => r.von !== von);
  if (!gleich) plan.rueckzuege.push({ von, nach, uhr });
}

export function schluesselUmschalten(plan, grad) {
  if (plan.schluessel.includes(grad)) plan.schluessel = plan.schluessel.filter((g) => g !== grad);
  else plan.schluessel.push(grad);
}

/**
 * Ändert Raster (Schrittweite, Startwert, Zwischenzeilen, Kontaktzahl) und entfernt,
 * was im neuen Raster keinen Platz hat. `entfallen` zählt das, damit die App vorher fragen kann.
 */
export function rasterAendern(alt, aenderung) {
  const plan = { ...kopie(alt), ...aenderung };
  const s = plan.schrittweite;
  plan.startwert = Math.min(360, Math.round(plan.startwert / s) * s);
  const alle = new Set(zeilen(plan).map((z) => z.grad));
  const haupt = new Set(zeilen(plan).filter((z) => z.haupt).map((z) => z.grad));
  const n = plan.kontakte;
  const zaehle = (p) => p.kreuze.length + p.verbindungen.length + p.bruecken.length + p.rueckzuege.length
    + p.schluessel.length + Object.keys(p.beschriftungen).length;
  const vorher = zaehle(plan);
  plan.kreuze = plan.kreuze.filter((x) => x.k <= n && alle.has(x.grad));
  plan.verbindungen = plan.verbindungen.filter((v) => v.k <= n && alle.has(v.von) && alle.has(v.bis));
  plan.bruecken = plan.bruecken.filter((b) => b.a <= 2 * n && b.b <= 2 * n);
  plan.rueckzuege = plan.rueckzuege.filter((r) => haupt.has(r.von) && haupt.has(r.nach));
  plan.schluessel = plan.schluessel.filter((g) => haupt.has(g));
  for (const g of Object.keys(plan.beschriftungen)) if (!haupt.has(Number(g))) delete plan.beschriftungen[g];
  return { plan, entfallen: vorher - zaehle(plan) };
}

/** Prüft einen Plan von außen und liefert eine bereinigte Fassung; wirft Error mit deutscher Meldung. */
export function pruefePlan(roh) {
  const fehler = (m) => { throw new Error(m); };
  if (!roh || typeof roh !== 'object' || Array.isArray(roh)) fehler('Der Plan hat kein gültiges Format.');
  const p = neuerPlan();
  for (const [f, max] of Object.entries(TEXTFELDER)) {
    const v = roh[f] ?? '';
    if (typeof v !== 'string') fehler(`Feld „${f}“ ist kein Text.`);
    if (v.length > max) fehler(`Feld „${f}“ ist zu lang (höchstens ${max} Zeichen).`);
    p[f] = v.replace(/[\u0000-\u001f]/g, ' ');
  }
  if (!SCHRITTWEITEN.includes(roh.schrittweite)) fehler('Die Schrittweite muss 10°, 15°, 20° oder 30° sein.');
  p.schrittweite = roh.schrittweite;
  if (!startwerte(p.schrittweite).includes(roh.startwert)) {
    fehler('Der Startwert muss zwischen 0° und 360° liegen und ein Vielfaches der Schrittweite sein.');
  }
  p.startwert = roh.startwert;
  p.zwischenzeilen = !!roh.zwischenzeilen;
  if (!Number.isInteger(roh.kontakte) || roh.kontakte < 1 || roh.kontakte > MAX_KONTAKTE) fehler('Es sind 1 bis 24 Kontakte möglich.');
  p.kontakte = roh.kontakte;

  const alle = new Set(zeilen(p).map((z) => z.grad));
  const haupt = new Set(zeilen(p).filter((z) => z.haupt).map((z) => z.grad));
  const liste = (name) => {
    const l = roh[name] ?? [];
    if (!Array.isArray(l) || l.length > 2000) fehler(`„${name}“ ist ungültig.`);
    return l;
  };
  const kontakt = (k) => Number.isInteger(k) && k >= 1 && k <= p.kontakte;
  const klemme = (k) => Number.isInteger(k) && k >= 1 && k <= 2 * p.kontakte;
  const eindeutig = (l) => [...new Map(l.map((x) => [JSON.stringify(x), x])).values()];
  const passt = (ok, was) => ok || fehler(`${was} liegt außerhalb des Rasters.`);

  p.kreuze = eindeutig(liste('kreuze').map((x) => {
    passt(kontakt(x?.k) && alle.has(x.grad), 'Ein Kreuz'); return { k: x.k, grad: x.grad };
  }));
  p.verbindungen = eindeutig(liste('verbindungen').map((v) => {
    passt(kontakt(v?.k) && alle.has(v.von) && alle.has(v.bis) && v.von !== v.bis, 'Eine Verbindung');
    return { k: v.k, von: v.von, bis: v.bis };
  }));
  p.bruecken = eindeutig(liste('bruecken').map((b) => {
    passt(klemme(b?.a) && klemme(b.b) && b.a < b.b, 'Eine Brücke'); return { a: b.a, b: b.b };
  }));
  p.rueckzuege = eindeutig(liste('rueckzuege').map((r) => {
    passt(haupt.has(r?.von) && haupt.has(r.nach) && r.von !== r.nach, 'Ein Rückzug');
    return { von: r.von, nach: r.nach, uhr: !!r.uhr };
  }));
  p.schluessel = eindeutig(liste('schluessel').map((g) => { passt(haupt.has(g), 'Eine Schlüsselstellung'); return g; }));
  for (const [g, t] of Object.entries(roh.beschriftungen ?? {})) {
    if (t === '') continue;
    passt(haupt.has(Number(g)), 'Eine Beschriftung');
    if (typeof t !== 'string' || t.length > MAX_BESCHRIFTUNG) fehler(`Eine Beschriftung ist zu lang (höchstens ${MAX_BESCHRIFTUNG} Zeichen).`);
    p.beschriftungen[Number(g)] = t;
  }
  return p;
}

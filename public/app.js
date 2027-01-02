import * as P from './plan.js';
import * as Z from './zeichnung.js';
import { alsSvg, alsPdf } from './ausgabe.js';

const $ = (s) => document.querySelector(s);
const e = (name, eigenschaften = {}, ...kinder) => { const n = Object.assign(document.createElement(name), eigenschaften); n.append(...kinder); return n; };

let plan = P.neuerPlan(), id = null, fassung = null, gespeichert = JSON.stringify(plan);
let zurueck = [], vor = [], letztesFeld = null;
let werkzeug = 'kreuz', erster = null, zeiger = null, ziehen = false, hinweis = '', beschaeftigt = false;
let l = Z.aufteilung(plan);

const WERKZEUGE = {
  kreuz: ['Kreuz', '<path d="M5 4l10 12M15 4L5 16"/>'],
  verbindung: ['Verbindung', '<path d="M10 3v14M7 6l3-3 3 3M7 14l3 3 3-3"/>'],
  bruecke: ['Brücke', '<path d="M3 7a7 7 0 0 0 14 0"/><circle cx="3" cy="5" r="1.5"/><circle cx="17" cy="5" r="1.5"/>'],
  rueckzug: ['Rückzug', '<path d="M15 4H5v11h9M11 12l3 3-3 3"/>'],
  schluessel: ['Schlüssel abziehbar', '<circle cx="6" cy="10" r="3.5"/><path d="M9.5 10H18M15 10v3"/>'],
  beschriftung: ['Beschriftung', '<path d="M4 5h12M10 5v11"/>'],
  loeschen: ['Löschen', '<path d="M4 6h12M8 6V4h4v2M6 6l1 11h6l1-11"/>'],
};

// ---------- Anzeige ----------
const ungespeichert = () => JSON.stringify(plan) !== gespeichert;
const holen = (pfad) => pfad.split('.').reduce((o, k) => o[k], plan);

function anleitung() {
  const grad = (i) => `${l.zeilen[i].g}°`;
  switch (werkzeug) {
    case 'kreuz': return 'Feld anklicken, um ein Kreuz zu setzen oder zu entfernen.';
    case 'verbindung': return erster ? `Schritt 2 von 2: Endfeld in derselben Spalte (Kontakt ${P.klemmen(erster.k)}) anklicken.` : 'Schritt 1 von 2: Anfangsfeld der Verbindung anklicken oder senkrecht bis zum Endfeld ziehen.';
    case 'bruecke': return erster ? `Schritt 2 von 2: Zweite Klemme anklicken, die mit Klemme ${erster.klemme} verbunden wird.` : 'Schritt 1 von 2: Erste Klemme der Brücke anklicken.';
    case 'rueckzug': return erster ? `Schritt 2 von 2: Stellung anklicken, in die ${grad(erster.i)} zurückfedert.` : 'Schritt 1 von 2: Stellung anklicken, die zurückfedert.';
    case 'schluessel': return 'In der Spalte „Schlüssel abziehbar“ die Stellung anklicken, um das Kreuz zu setzen oder zu entfernen.';
    case 'beschriftung': return 'Stellung oder Kontaktfeld bei der Klemmennummer (oben oder unten) anklicken und Text eingeben. Eingabetaste übernimmt, Tabulator geht weiter.';
    default: return 'Eintrag anklicken, der gelöscht werden soll.';
  }
}

function zeichnen() {
  l = Z.aufteilung(plan);
  const oben = 91, hoehe = l.tabelleUnten + 21.5 - oben;
  $('#plan').setAttribute('viewBox', `14 ${oben} 182 ${hoehe}`);
  $('#formen').innerHTML = alsSvg(Z.zeichneSchaltprogramm(plan, l));
  const s = Z.SCHILD;
  $('#schild').setAttribute('viewBox', `${s.x - 0.5} ${s.y - 0.5} ${s.b + 1} ${s.h + 1}`);
  $('#schild').innerHTML = alsSvg(Z.zeichneSchild(plan));
  for (const f of document.querySelectorAll('[data-feld]')) if (f.value !== holen(f.dataset.feld)) f.value = holen(f.dataset.feld);
  $('#schritt').value = plan.schritt;
  $('#start').replaceChildren(...Array.from({ length: 360 / plan.schritt + 1 }, (_, i) => new Option(`${i * plan.schritt}°`, i * plan.schritt)));
  $('#start').value = plan.start;
  $('#kontakte').value = plan.kontakte;
  $('#zwischen').checked = P.hatZwischenzeilen(plan);
  $('#zwischen').disabled = plan.schritt < 20;
  leisteZeichnen(); markenZeichnen();
}

function leisteZeichnen() {
  for (const b of $('#werkzeuge').children) b.setAttribute('aria-pressed', b.dataset.w === werkzeug);
  $('#zurueck').disabled = !zurueck.length; $('#vor').disabled = !vor.length;
  $('#anleitung').replaceChildren(anleitung(), ...(hinweis ? [e('span', { className: 'hinweis', textContent: hinweis })] : []));
  const offen = ungespeichert();
  $('#stand').textContent = offen ? 'Ungespeicherte Änderungen' : id ? 'Gespeichert' : 'Neuer Plan';
  $('#stand').className = offen ? 'offen' : '';
  $('#kopieren').disabled = !id;
  document.title = `${offen ? '• ' : ''}${plan.bezeichnung || 'Neuer Plan'} – Kreuzerlplan`;
}

/** Öffnet ein Klick hier die Bezeichnung des Kontakts? */
const benennbar = (t) => t.bereich === 'klemme' && !erster && (werkzeug === 'beschriftung' || (t.namensfeld && !['bruecke', 'loeschen', 'rueckzug'].includes(werkzeug)));

/** Hintergrund: Zeile und Spalte unter der Maus, wählbare und gewählte Stellen. */
function markenZeichnen() {
  const r = [], kasten = (klasse, x, y, b, h) => r.push(`<rect class="${klasse}" x="${x}" y="${y}" width="${b}" height="${h}"/>`);
  const links = l.s.rueck, breite = l.s.kontakte - links;
  const klemme = (klasse, k) => kasten(klasse, l.xk(Math.ceil(k / 2)) - l.kb / 2, P.obereReihe(k) ? l.symbol - 0.8 : l.mitte, l.kb, P.obereReihe(k) ? l.mitte - l.symbol + 0.8 : l.symbolEnde - l.mitte + 0.8);
  if (werkzeug === 'rueckzug') for (const z of l.zeilen) if (z.haupt && z.i !== erster?.i) kasten('moeglich', links, z.y, breite, l.zh);
  if (zeiger) {
    if (zeiger.bereich === 'klemme') { 
      const n = zeiger.unten ? l.namenUnten : l.namen;
      if (benennbar(zeiger) || (werkzeug === 'loeschen' && zeiger.namensfeld && plan[P.namensliste(zeiger.unten)][zeiger.k])) kasten('zeiger stark', l.xk(zeiger.k) - l.halb, n.y, 2 * l.halb, n.feld);
      else if (werkzeug === 'bruecke' || werkzeug === 'loeschen') klemme('zeiger stark', zeiger.klemme);
    }
    else if (zeiger.bereich === 'feld' && !['schluessel', 'beschriftung', 'rueckzug'].includes(werkzeug)) {
      const x = l.xk(zeiger.k) - l.kb / 2;
      kasten('zeiger', links, zeiger.zeile.y, x - links, l.zh); kasten('zeiger', x, l.symbolEnde, l.kb, zeiger.zeile.y - l.symbolEnde);
      kasten('zeiger stark', x, zeiger.zeile.y, l.kb, l.zh);
    } else if (zeiger.zeile.haupt) kasten('zeiger stark', links, zeiger.zeile.y, breite, l.zh);
  }
  if (erster) {
    if (werkzeug === 'verbindung') kasten('gewaehlt', l.xk(erster.k) - l.kb / 2, l.zeilen[erster.i].y, l.kb, l.zh);
    if (werkzeug === 'bruecke') klemme('gewaehlt', erster.klemme);
    if (werkzeug === 'rueckzug') kasten('gewaehlt', links, l.zeilen[erster.i].y, breite, l.zh);
  }
  $('#marken').innerHTML = r.join('');

  let v = null;
  if (erster && zeiger) {
    if (werkzeug === 'verbindung' && zeiger.zeile && (ziehen || zeiger.k === erster.k)) v = { art: 'verbindung', k: erster.k, von: erster.i, bis: zeiger.zeile.i };
    if (werkzeug === 'rueckzug' && zeiger.zeile?.haupt) v = { art: 'rueckzug', von: erster.i, nach: zeiger.zeile.i };
    if (werkzeug === 'bruecke' && zeiger.klemme) v = { art: 'bruecke', a: erster.klemme, b: zeiger.klemme };
  }
  $('#entwurf').innerHTML = v ? alsSvg(Z.zeichneEntwurf(plan, l, v)) : '';
}

function melden(text, gut = false) {
  const m = $('#meldung');
  m.hidden = !text; m.className = gut ? 'gut' : ''; m.firstElementChild.textContent = text || '';
  clearTimeout(melden.uhr);
  if (gut) melden.uhr = setTimeout(() => { m.hidden = true; }, 4000);
}

// ---------- Änderungen und Verlauf ----------
function uebernehmen(ergebnis) {
  hinweis = ergebnis.fehler || ergebnis.hinweis || '';
  if (ergebnis.plan && JSON.stringify(ergebnis.plan) !== JSON.stringify(plan)) {
    zurueck.push(plan); if (zurueck.length > 300) zurueck.shift();
    vor = []; plan = ergebnis.plan;
  }
  letztesFeld = null;
  zeichnen();
}
function verlauf(von, nach) {
  if (!von.length) return;
  nach.push(plan); plan = von.pop();
  erster = null; ziehen = false; hinweis = ''; letztesFeld = null;
  zeichnen();
}
function waehlen(w) { textSchliessen(true); werkzeug = w; erster = null; ziehen = false; hinweis = ''; leisteZeichnen(); markenZeichnen(); }
function abbrechen() { erster = null; ziehen = false; hinweis = ''; leisteZeichnen(); markenZeichnen(); }

// ---------- Beschriftung ----------
let textZiel = null; // { g } für eine Stellung, { k, unten } für das obere oder untere Kästchen eines Kontakts
function textOeffnen(ziel) {
  textSchliessen(true);
  const feld = $('#textfeld'), gesamt = $('#plan').getBoundingClientRect().width, m = gesamt / 182;
  textZiel = ziel;
  const kontakt = ziel.k !== undefined, namen = ziel.unten ? l.namenUnten : l.namen;
  feld.maxLength = kontakt ? P.LAENGE.kontaktname : P.LAENGE.beschriftung;
  feld.value = (kontakt ? plan[P.namensliste(ziel.unten)][ziel.k] : plan.beschriftungen[ziel.g]) || '';
  feld.setAttribute('aria-label', kontakt ? `Bezeichnung ${ziel.unten ? 'unten' : 'oben'} am Kontakt ${P.klemmen(ziel.k)}` : `Beschriftung der Stellung ${ziel.g}°`);
  const h = kontakt ? 28 : Math.max(24, l.zh * m), b = Math.max(150, (l.s.grad - l.s.text) * m);
  const x = kontakt ? Math.min(gesamt - b - 4, (l.xk(ziel.k) - 14) * m - b / 2) : (l.s.text - 14) * m;
  const y = kontakt ? namen.y + namen.feld / 2 : l.zu.get(ziel.g).my;
  Object.assign(feld.style, { left: `${x}px`, top: `${(y - 91) * m - h / 2}px`, width: `${b}px`, height: `${h}px` });
  feld.hidden = false; feld.focus(); feld.select();
}
function textSchliessen(behalten) {
  if (textZiel === null) return;
  const { g, k, unten } = textZiel, text = $('#textfeld').value;
  textZiel = null; $('#textfeld').hidden = true;
  if (behalten) uebernehmen(k === undefined ? P.beschriften(plan, g, text) : P.kontaktBenennen(plan, k, text, unten));
}
$('#textfeld').addEventListener('blur', () => textSchliessen(true));
$('#textfeld').addEventListener('keydown', (ev) => {
  ev.stopPropagation();
  if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 's') { ev.preventDefault(); textSchliessen(true); speichern(); }
  else if (ev.key === 'Enter') textSchliessen(true);
  else if (ev.key === 'Escape') { ev.preventDefault(); textSchliessen(false); } else if (ev.key === 'Tab') {
    ev.preventDefault();
    const ziele = textZiel.k === undefined ? l.zeilen.filter((z) => z.haupt).map((z) => ({ g: z.g })) : Array.from({ length: plan.kontakte }, (_, n) => ({ k: n + 1, unten: textZiel.unten }));
    const i = ziele.findIndex((z) => z.g === textZiel.g && z.k === textZiel.k) + (ev.shiftKey ? -1 : 1);
    if (ziele[i]) textOeffnen(ziele[i]); else textSchliessen(true);
  }
});

// ---------- Maus im Plan ----------
function punkt(ev) {
  const r = $('#plan').getBoundingClientRect(), m = r.width / 182;
  return [14 + (ev.clientX - r.left) / m, 91 + (ev.clientY - r.top) / m];
}
const ort = (ev) => Z.treffer(plan, l, ...punkt(ev));
const svg = $('#plan');

svg.addEventListener('pointerdown', (ev) => {
  if (ev.button) return;
  zeiger = ort(ev);
  if (werkzeug === 'verbindung' && !erster && zeiger?.bereich === 'feld') {
    svg.setPointerCapture(ev.pointerId);
    erster = { k: zeiger.k, i: zeiger.zeile.i, frisch: true }; ziehen = true; hinweis = '';
    leisteZeichnen(); markenZeichnen();
  }
});
svg.addEventListener('pointermove', (ev) => { zeiger = ort(ev); markenZeichnen(); });
svg.addEventListener('pointerleave', () => { if (!ziehen) { zeiger = null; markenZeichnen(); } });
svg.addEventListener('pointercancel', abbrechen);
svg.addEventListener('click', (ev) => {
  const t = ort(ev);
  ziehen = false; hinweis = '';
  if (erster?.frisch) { // Ende des ersten Klicks oder des Ziehens
    erster.frisch = false;
    const [, y] = punkt(ev);
    if (y >= l.tabelleOben && y < l.tabelleUnten) {
      const i = Math.floor((y - l.tabelleOben) / l.zh);
      if (i !== erster.i) return verbinden(i);
    }
    leisteZeichnen(); markenZeichnen();
    return;
  }
  if (t) klick(t, ev);
  else { leisteZeichnen(); markenZeichnen(); }
});
function verbinden(i) {
  const erg = P.verbindungSetzen(plan, erster.k, l.zeilen[erster.i].g, l.zeilen[i].g);
  erster = null; uebernehmen(erg);
}

function klick(t, ev) {
  const sagen = (text) => { hinweis = text; leisteZeichnen(); markenZeichnen(); };
  const nurHaupt = 'Zwischenzeilen haben keine Beschriftung, keinen Rückzug und keinen Schlüssel.';
  if (werkzeug === 'loeschen') return loeschen(ev);
  if (werkzeug === 'rueckzug') {
    if (!t.zeile) return sagen('Bitte eine Stellung in der Tabelle anklicken.');
    if (!t.zeile.haupt) return sagen(nurHaupt);
    if (!erster) { erster = { i: t.zeile.i }; return sagen(''); }
    const erg = P.rueckzugSetzen(plan, l.zeilen[erster.i].g, t.zeile.g);
    if (erg.plan) erster = null;
    return uebernehmen(erg);
  }
  if (benennbar(t)) { sagen(''); return textOeffnen({ k: t.k, unten: t.unten }); }
  if (!erster && (t.bereich === 'schluessel' || (werkzeug === 'schluessel' && t.zeile))) return t.zeile.haupt ? uebernehmen(P.schluesselUmschalten(plan, t.zeile.g)) : sagen(nurHaupt);
  if (!erster && (t.bereich === 'text' || (werkzeug === 'beschriftung' && t.zeile))) { if (!t.zeile.haupt) return sagen(nurHaupt); sagen(''); return textOeffnen({ g: t.zeile.g }); }
  if (werkzeug === 'kreuz') return t.bereich === 'feld' ? uebernehmen(P.kreuzUmschalten(plan, t.k, t.zeile.g)) : sagen('Bitte ein Feld in den Kontaktspalten anklicken.');
  if (werkzeug === 'verbindung') {
    if (erster && t.bereich === 'feld' && t.k === erster.k && t.zeile.i !== erster.i) return verbinden(t.zeile.i);
    return sagen(erster ? 'Bitte ein anderes Feld in derselben Spalte anklicken. Esc bricht ab.' : 'Bitte ein Feld in den Kontaktspalten anklicken.');
  }
  if (werkzeug === 'bruecke') {
    if (t.bereich !== 'klemme') return sagen('Bitte eine Klemme oberhalb der Tabelle anklicken.');
    if (!erster) { erster = { klemme: t.klemme }; return sagen(''); }
    const erg = P.brueckeSetzen(plan, erster.klemme, t.klemme);
    if (erg.plan) erster = null;
    return uebernehmen(erg);
  }
  return sagen(werkzeug === 'schluessel' ? 'Bitte eine Stellung in der Tabelle anklicken.' : 'Bitte eine Stellung oder ein Kontaktfeld anklicken.');
}

async function loeschen(ev) {
  const gefunden = Z.eintraegeBei(plan, l, ...punkt(ev));
  if (!gefunden.length) { hinweis = 'Hier ist nichts eingetragen.'; leisteZeichnen(); return; }
  let eintrag = gefunden[0];
  if (gefunden.length > 1) {
    const w = await frage('Welche Brücke löschen?', ['An dieser Klemme liegen mehrere Brücken.'], [...gefunden.map((x) => [x.nr, `${x.b[0]}–${x.b[1]}`]), [null, 'Abbrechen']]);
    if (w === null) return;
    eintrag = gefunden.find((x) => x.nr === w);
  }
  uebernehmen(P.loeschen(plan, eintrag));
}

// ---------- Einstellungen und Felder ----------
async function einstellen(aenderung) {
  textSchliessen(true); erster = null;
  const erg = P.einstellen(plan, aenderung);
  if (erg.entfernt.length) {
    const n = erg.entfernt.length;
    const ok = await frage(n === 1 ? 'Ein Eintrag passt nicht mehr in den Plan' : `${n} Einträge passen nicht mehr in den Plan`,
      [e('ul', {}, ...erg.entfernt.map((t) => e('li', { textContent: t }))), 'Mit „Rückgängig“ lässt sich das zurücknehmen.'], [[false, 'Abbrechen'], [true, n === 1 ? 'Ändern und Eintrag entfernen' : 'Ändern und Einträge entfernen', true]]);
    if (!ok) return zeichnen();
  }
  uebernehmen({ plan: P.einstellen(plan, aenderung).plan });
}
$('#schritt').append(...P.SCHRITTE.map((s) => new Option(`${s}°`, s)));
$('#kontakte').append(...Array.from({ length: P.MAX_KONTAKTE }, (_, i) => new Option(i + 1, i + 1)));
$('#schritt').addEventListener('change', (ev) => einstellen({ schritt: +ev.target.value }));
$('#start').addEventListener('change', (ev) => einstellen({ start: +ev.target.value }));
$('#kontakte').addEventListener('change', (ev) => einstellen({ kontakte: +ev.target.value }));
$('#zwischen').addEventListener('change', (ev) => einstellen({ zwischenzeilen: ev.target.checked }));

for (const f of document.querySelectorAll('[data-feld]')) {
  const teile = f.dataset.feld.split('.'), letzter = teile.at(-1);
  if (f.type !== 'date') f.maxLength = P.LAENGE[letzter];
  f.autocomplete = 'off';
  f.addEventListener('input', () => {
    // Fortlaufendes Tippen in einem Feld ist ein einziger Schritt im Verlauf
    if (letztesFeld !== f) { zurueck.push(plan); vor = []; letztesFeld = f; }
    plan = JSON.parse(JSON.stringify(plan));
    if (teile.length === 2) plan[teile[0]][letzter] = f.value; else plan[letzter] = f.value;
    f.classList.remove('fehlt');
    leisteZeichnen();
  });
  f.addEventListener('blur', () => { letztesFeld = null; });
}

// ---------- Dialoge ----------
/** Fragt nach; liefert den Wert des gewählten Knopfs. Esc zählt wie „Abbrechen“. */
function frage(titel, inhalt, knoepfe) {
  const d = $('#frage');
  d.querySelector('h2').textContent = titel;
  d.querySelector('.inhalt').replaceChildren(...inhalt.map((i) => (typeof i === 'string' ? e('p', { textContent: i }) : i)));
  return new Promise((fertig) => {
    const abbruch = knoepfe.find(([, t]) => t === 'Abbrechen')[0];
    d.querySelector('.knoepfe').replaceChildren(...knoepfe.map(([w, text, haupt]) => e('button', { textContent: text, className: haupt ? 'haupt' : '', autofocus: Boolean(haupt), onclick: () => { d.close(); fertig(w); } })));
    d.oncancel = () => fertig(abbruch);
    d.showModal();
  });
}
for (const b of document.querySelectorAll('[data-zu]')) b.onclick = () => b.closest('dialog').close();

// ---------- Datenbank ----------
let ich = null; // angemeldeter Benutzer
/** Wie „rufen“, fragt bei abgelaufener Anmeldung aber zuerst nach dem Passwort und macht dann weiter. */
async function anfrage(...was) {
  for (;;) {
    try { return await rufen(...was); } catch (f) { if (f.status !== 401) throw f; }
    await anmelden();
  }
}
async function rufen(pfad, methode = 'GET', daten) {
  let antwort;
  try { antwort = await fetch(`/api/${pfad}`, { method: methode, headers: { ...(ich && { 'X-Benutzer': ich.id }), ...(daten && { 'Content-Type': 'application/json' }) }, ...(daten && { body: JSON.stringify(daten) }) }); } catch {
    throw new Error('Die App antwortet nicht. Bitte „Kreuzerlplan starten“ erneut doppelklicken und es dann hier noch einmal versuchen. Diese Seite offen lassen.');
  }
  const erg = await antwort.json().catch(() => ({ fehler: 'Unerwartete Antwort der App.' }));
  if (!antwort.ok) throw Object.assign(new Error(erg.fehler), { status: antwort.status });
  return erg;
}
/** Führt genau eine Datenbankaktion zur gleichen Zeit aus und zeigt Fehler an. Der Plan bleibt dabei stehen. */
async function ausfuehren(arbeit) {
  if (beschaeftigt) return false;
  beschaeftigt = true; document.body.style.cursor = 'progress';
  try { await arbeit(); return true; } catch (f) { melden(f.message); return false; } finally { beschaeftigt = false; document.body.style.cursor = ''; }
}

function anzeigen(p, neueId = null, neueFassung = null) {
  plan = p; id = neueId; fassung = neueFassung; gespeichert = JSON.stringify(plan);
  zurueck = []; vor = []; erster = null; ziehen = false; hinweis = ''; letztesFeld = null;
  $('#bezeichnung').classList.remove('fehlt');
  history.replaceState(null, '', id ? `#plan=${id}` : location.pathname);
  zeichnen();
}

async function speichern() {
  textSchliessen(true);
  if (!plan.bezeichnung.trim()) {
    $('#bezeichnung').classList.add('fehlt'); $('#bezeichnung').focus();
    melden('Bitte eine Bezeichnung eintragen, dann lässt sich der Plan speichern.');
    return false;
  }
  if (plan.bezeichnung !== plan.bezeichnung.trim()) plan = { ...plan, bezeichnung: plan.bezeichnung.trim() };
  const stand = JSON.stringify(plan);
  let konflikt = null;
  const ok = await ausfuehren(async () => {
    try {
      const erg = id ? await anfrage(`plaene/${id}`, 'PUT', { plan, fassung }) : await anfrage('plaene', 'POST', { plan });
      ({ id, fassung } = erg); gespeichert = stand;
      history.replaceState(null, '', `#plan=${id}`);
      melden('Der Plan ist gespeichert.', true);
    } catch (f) { if (f.status === 409 || f.status === 404) konflikt = f.message; else throw f; }
  });
  if (konflikt) {
    const w = await frage('Plan kann nicht überschrieben werden', [konflikt, 'Du kannst deinen Stand als neuen Plan speichern.'], [[false, 'Abbrechen'], [true, 'Als neuen Plan speichern', true]]);
    if (!w) return false;
    id = null; fassung = null;
    return speichern();
  }
  zeichnen();
  return ok;
}

/** true, wenn der aktuelle Plan verlassen werden darf. */
async function verlassen() {
  textSchliessen(true);
  if (!ungespeichert()) return true;
  const w = await frage('Änderungen speichern?', ['Dieser Plan hat ungespeicherte Änderungen.'], [['ab', 'Abbrechen'], ['nein', 'Nicht speichern'], ['ja', 'Speichern', true]]);
  return w === 'ja' ? speichern() : w === 'nein';
}
const laden = (nr) => ausfuehren(async () => { const r = await anfrage(`plaene/${nr}`); anzeigen(P.pruefen(r.inhalt), r.id, r.fassung); melden(''); });
const kopieren = (nr) => ausfuehren(async () => {
  const r = await anfrage(`plaene/${nr}/kopie`, 'POST');
  anzeigen(P.pruefen(r.inhalt), r.id, r.fassung); melden('Die Kopie ist angelegt und geöffnet. Das Original bleibt unverändert.', true);
});

let alle = [];
function listeZeichnen() {
  const worte = $('#suche').value.toLowerCase().split(/\s+/).filter(Boolean);
  const treffer = alle.filter((p) => { const t = `${p.bezeichnung} ${p.schaltertype} ${p.kunde}`.toLowerCase(); return worte.every((w) => t.includes(w)); });
  const zeit = new Intl.DateTimeFormat('de-AT', { dateStyle: 'medium', timeStyle: 'short' });
  $('#liste tbody').replaceChildren(...treffer.map((p) => {
    const los = (arbeit) => async () => { $('#liste').close(); if (await verlassen()) await arbeit(p.id); };
    return e('tr', {}, ...[p.bezeichnung, p.schaltertype, p.kunde, zeit.format(new Date(p.geaendert_am))].map((t) => e('td', { textContent: t })),
      e('td', {}, e('button', { textContent: 'Öffnen', className: 'haupt', onclick: los(laden) }), e('button', { textContent: 'Kopieren', onclick: los(kopieren) })));
  }));
  $('#leer').textContent = treffer.length ? '' : alle.length ? 'Kein Plan passt zur Suche.' : 'Es ist noch kein Plan gespeichert.';
}
$('#suche').addEventListener('input', listeZeichnen);
/** Zeigt die eigenen Pläne. Beim Start nur, wenn es schon welche gibt. */
const uebersicht = (start) => ausfuehren(async () => {
  textSchliessen(true); alle = await anfrage('plaene'); melden('');
  if (start && !alle.length) return;
  $('#liste h2').textContent = start ? 'Deine Pläne' : 'Plan öffnen';
  $('#liste [data-zu]').textContent = start ? 'Neuen Plan beginnen' : 'Schließen';
  $('#suche').value = ''; listeZeichnen(); $('#liste').showModal();
});
$('#oeffnen').onclick = () => uebersicht(false);
$('#neu').onclick = async () => { if (await verlassen()) { anzeigen(P.neuerPlan()); melden(''); $('#bezeichnung').focus(); } };
$('#kopieren').onclick = async () => { if (await verlassen()) await kopieren(id); };
$('#speichern').onclick = speichern;
$('#meldung button').onclick = () => melden('');

// ---------- Anmeldung und Benutzer ----------
/** Liefert true nach einem Login und false, wenn die Anmeldung noch galt. Verdeckt die App, bis jemand angemeldet ist. War schon jemand angemeldet, bleibt der Plan stehen und nur diese Person kommt zurück. */
function anmelden() {
  const d = $('#anmeldung'), form = d.querySelector('form'), { name, passwort, nochmal } = form.elements;
  const knopf = form.querySelector('.haupt'), sagen = (t) => { form.querySelector('.fehler').textContent = t; };
  let art = null; // 'anmelden', 'registrieren', 'einrichten' (erster Benutzer) oder 'warten' (Datenbank nicht erreichbar)
  return new Promise((fertig) => {
    const stellen = (a) => {
      art = a;
      const neu = a === 'einrichten' || a === 'registrieren', wechsel = form.querySelector('.wechsel');
      form.querySelector('.text').textContent = a === 'registrieren' ? 'Lege deinen eigenen Benutzer an. Du siehst danach nur deine eigenen Pläne.' : neu ? 'Lege den ersten Benutzer an. Er bekommt alle schon gespeicherten Pläne und kann weitere Benutzer anlegen.'
        : a === 'warten' ? 'Die Anmeldung ist gerade nicht möglich.' : ich ? 'Deine Anmeldung ist abgelaufen. Dein Plan bleibt erhalten.' : 'Bitte anmelden.';
      form.querySelector('.felder').hidden = a === 'warten';
      form.querySelector('.nochmal').hidden = !neu;
      form.querySelector('.anderer').hidden = !ich;
      wechsel.hidden = Boolean(ich) || !['anmelden', 'registrieren'].includes(a);
      wechsel.textContent = a === 'registrieren' ? 'Zurück zur Anmeldung' : 'Neuen Benutzer registrieren';
      for (const f of [name, passwort]) f.disabled = a === 'warten';
      nochmal.disabled = !neu; nochmal.required = neu;
      passwort.minLength = neu ? 8 : 0; passwort.autocomplete = neu ? 'new-password' : 'current-password';
      name.readOnly = Boolean(ich); if (ich) name.value = ich.name;
      knopf.textContent = a === 'registrieren' ? 'Registrieren' : neu ? 'Benutzer anlegen' : a === 'warten' ? 'Erneut versuchen' : 'Anmelden';
      (a === 'warten' ? knopf : name.value ? passwort : name).focus();
    };
    const zu = (b, login) => {
      ich = b; form.reset(); d.onclose = null; d.close();
      $('#konto span').textContent = b.name;
      fertig(login);
    };
    const nachsehen = async () => {
      try {
        const s = await rufen('sitzung');
        if (s.benutzer && (!ich || s.benutzer.id === ich.id)) return zu(s.benutzer, false);
        sagen(''); stellen(s.einrichten && !ich ? 'einrichten' : 'anmelden');
      } catch (f) { stellen('warten'); sagen(f.message); }
    };
    form.onsubmit = async (ev) => {
      ev.preventDefault();
      if (knopf.disabled) return;
      if (['einrichten', 'registrieren'].includes(art) && passwort.value !== nochmal.value) return sagen('Die beiden Passwörter sind nicht gleich.');
      knopf.disabled = true; sagen('');
      try {
        if (art === 'warten') await nachsehen();
        else zu((await rufen(art === 'anmelden' ? 'sitzung' : art, 'POST', { name: name.value, passwort: passwort.value })).benutzer, true);
      } catch (f) { sagen(f.message); passwort.select(); } finally { knopf.disabled = false; }
    };
    form.querySelector('.wechsel').onclick = () => { passwort.value = nochmal.value = ''; sagen(''); stellen(art === 'registrieren' ? 'anmelden' : 'registrieren'); };
    form.querySelector('.anderer').onclick = () => location.reload(); // Der Browser warnt vor ungespeicherten Änderungen
    d.oncancel = (ev) => ev.preventDefault();
    d.onclose = () => d.showModal(); // Esc darf die Anmeldung nicht wegdrücken
    if (!d.open) d.showModal();
    nachsehen();
  });
}

$('#konto').onclick = () => {
  textSchliessen(true);
  const d = $('#kontofenster'), form = d.querySelector('form');
  form.reset(); form.elements.name.value = ich.name; form.querySelector('.fehler').textContent = '';
  d.querySelector('h2').textContent = `Angemeldet als ${ich.name}`;
  $('#verwalten').hidden = !ich.verwalter;
  d.showModal();
};
/** Schickt ein Formular ab und zeigt Fehler direkt darin an. */
function formular(form, arbeit) {
  const knopf = form.querySelector('button'), fehler = form.querySelector('.fehler');
  form.onsubmit = async (ev) => {
    ev.preventDefault();
    if (knopf.disabled) return;
    knopf.disabled = true; fehler.textContent = '';
    try { await arbeit(form.elements); } catch (f) { fehler.textContent = f.message; } finally { knopf.disabled = false; }
  };
}
formular($('#kontofenster form'), async ({ alt, neu, nochmal }) => {
  if (neu.value !== nochmal.value) throw new Error('Die beiden neuen Passwörter sind nicht gleich.');
  await anfrage('passwort', 'PUT', { alt: alt.value, neu: neu.value });
  $('#kontofenster').close(); melden('Das Passwort ist geändert.', true);
});
$('#abmelden').onclick = async () => {
  $('#kontofenster').close();
  if (!(await verlassen())) return;
  if (!(await ausfuehren(() => rufen('sitzung', 'DELETE')))) return;
  gespeichert = JSON.stringify(plan);
  history.replaceState(null, '', location.pathname); location.reload();
};

async function benutzerZeichnen() {
  const fehler = $('#benutzer .fehler');
  const aendern = async (b, daten, text) => {
    try { await anfrage(`benutzer/${b.id}`, 'PUT', daten); await benutzerZeichnen(); fehler.textContent = ''; melden(text, true); } catch (f) { fehler.textContent = f.message; }
  };
  const passwortSetzen = async (b) => {
    const feld = e('input', { type: 'password', autocomplete: 'new-password', maxLength: 200, autofocus: true });
    if (await frage(`Neues Passwort für ${b.name}`, [e('label', {}, 'Neues Passwort, mindestens 8 Zeichen', feld)], [[false, 'Abbrechen'], [true, 'Passwort setzen', true]])) await aendern(b, { passwort: feld.value }, `Das neue Passwort für ${b.name} gilt ab sofort.`);
  };
  const benutzer = await anfrage('benutzer');
  $('#benutzer tbody').replaceChildren(...benutzer.map((b) => e('tr', {}, ...[b.name, b.verwalter ? 'Verwalter' : 'Benutzer', b.gesperrt ? 'Gesperrt' : 'Aktiv'].map((t) => e('td', { textContent: t })),
    e('td', {}, ...(b.id === ich.id ? ['Das bist du'] : [
      e('button', { textContent: 'Neues Passwort', onclick: () => passwortSetzen(b) }),
      e('button', { textContent: b.gesperrt ? 'Entsperren' : 'Sperren', onclick: () => aendern(b, { gesperrt: !b.gesperrt }, b.gesperrt ? `${b.name} kann sich wieder anmelden.` : `${b.name} ist gesperrt. Die Pläne bleiben erhalten.`) }),
    ])))));
}
$('#verwalten').onclick = () => ausfuehren(async () => {
  $('#kontofenster').close(); $('#benutzer form').reset(); $('#benutzer .fehler').textContent = '';
  await benutzerZeichnen(); $('#benutzer').showModal();
});
formular($('#benutzer form'), async ({ name, passwort, verwalter }) => {
  await anfrage('benutzer', 'POST', { name: name.value, passwort: passwort.value, verwalter: verwalter.checked });
  $('#benutzer form').reset(); await benutzerZeichnen();
});

// ---------- PDF ----------
$('#pdf').onclick = () => { textSchliessen(true); $('#seite').innerHTML = alsSvg(Z.zeichneSeite(plan)); $('#vorschau').showModal(); $('#vorschau .blatt').scrollTop = 0; };
$('#herunterladen').onclick = async (ev) => {
  ev.target.disabled = true;
  try {
    const name = (plan.bezeichnung.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '-').replace(/[. ]+$/, '').trim() || 'Kreuzerlplan');
    const adresse = URL.createObjectURL(await alsPdf(Z.zeichneSeite(plan), plan.bezeichnung || 'Kreuzerlplan'));
    const a = e('a', { href: adresse, download: `${name}.pdf` });
    document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(adresse), 60000);
  } catch (f) { $('#vorschau').close(); melden(`Das PDF konnte nicht erstellt werden. ${f.message}`); } finally { ev.target.disabled = false; }
};

// ---------- Tastatur, Werkzeugleiste, Start ----------
for (const [w, [name, bild]] of Object.entries(WERKZEUGE)) {
  const b = e('button', { innerHTML: `<svg viewBox="0 0 20 20" aria-hidden="true">${bild}</svg><span>${name}</span>`, onclick: () => waehlen(w) });
  b.dataset.w = w; $('#werkzeuge').append(b);
}
$('#zurueck').onclick = () => { textSchliessen(true); verlauf(zurueck, vor); };
$('#vor').onclick = () => { textSchliessen(true); verlauf(vor, zurueck); };
addEventListener('keydown', (ev) => {
  if (document.querySelector('dialog[open]')) return;
  const t = ev.key.toLowerCase();
  if (ev.key === 'Escape') { abbrechen(); return; }
  if (!(ev.ctrlKey || ev.metaKey) || ev.altKey) return;
  if (t === 'z' && !ev.shiftKey) { ev.preventDefault(); verlauf(zurueck, vor); }
  else if (t === 'y' || (t === 'z' && ev.shiftKey)) { ev.preventDefault(); verlauf(vor, zurueck); }
  else if (t === 's') { ev.preventDefault(); speichern(); }
});
addEventListener('beforeunload', (ev) => { if (ungespeichert()) ev.preventDefault(); });
addEventListener('resize', () => textSchliessen(true));

zeichnen();
const nummer = /^#plan=(\d+)$/.exec(location.hash)?.[1];
if (await anmelden() || !nummer) { // Nach dem Login zuerst die Übersicht, beim Neuladen wieder der offene Plan
  history.replaceState(null, '', location.pathname);
  uebersicht(true);
} else laden(nummer);

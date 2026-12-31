import {
  SCHRITTWEITEN, MAX_KONTAKTE, MAX_BESCHRIFTUNG, TEXTFELDER, neuerPlan, kopie, zeilen, startwerte, zwischenMoeglich, rasterAendern, istOben,
  kreuzUmschalten, verbindungUmschalten, brueckeUmschalten, rueckzugUmschalten, schluesselUmschalten,
} from './modell.js';
import { LAYOUT_SCHIRM, geometrie, zeichneSchaltprogramm, zeichneFrontschild, zeichneSeite, zeichneRueckzug, zeichneVerbindung, alsSvg, inPdf } from './zeichnung.js';

const $ = (s) => document.querySelector(s);
const heute = () => { const d = new Date(); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((v) => String(v).padStart(2, '0')).join('-'); };

let plan = neuerPlan(heute());
let id = null, version = null;
let gesichert = JSON.stringify(plan);
let werkzeug = 'kreuz';
let start = null;        // begonnener Eintrag: { typ, k, grad, klemme, x, y }
let zeiger = null;       // Ort unter der Maus
let G, massstab = 5;
const verlauf = { zurueck: [], vor: [] };

// Textbreite in mm, identisch für Bildschirm und PDF
const stift = document.createElement('canvas').getContext('2d');
const messen = (s, g, fett = false) => { stift.font = `${fett ? 600 : 400} 100px Plex`; return (stift.measureText(s).width * g) / 100; };

// ---------- Änderungen und Verlauf ----------

let feldGruppe = null;
function aendern(tun, gruppe = null) {
  const vorher = JSON.stringify(plan);
  tun();
  if (JSON.stringify(plan) === vorher) return zeichnen();
  // Tippen in einem Feld zählt als ein Schritt.
  if (!gruppe || gruppe !== feldGruppe) verlauf.zurueck.push(vorher);
  if (verlauf.zurueck.length > 200) verlauf.zurueck.shift();
  verlauf.vor = [];
  feldGruppe = gruppe;
  zeichnen();
}
function springen(von, nach) {
  if (!verlauf[von].length) return;
  verlauf[nach].push(JSON.stringify(plan));
  plan = JSON.parse(verlauf[von].pop());
  feldGruppe = null; start = null;
  felderFuellen(); zeichnen();
}
const geaendert = () => JSON.stringify(plan) !== gesichert;

function setzePlan(p, neueId, neueVersion, istGesichert = true) {
  plan = p; id = neueId; version = neueVersion;
  gesichert = istGesichert ? JSON.stringify(plan) : '';
  verlauf.zurueck = []; verlauf.vor = []; feldGruppe = null; start = null;
  meldung = null;
  felderFuellen(); zeichnen();
}

// ---------- Zeichnen ----------

const ANLEITUNG = {
  kreuz: () => 'Klicke in ein Feld, um ein Kreuz zu setzen oder zu entfernen. Ziehst du senkrecht, entsteht eine unterbrechungsfreie Verbindung.',
  verbindung: () => (start ? '<b>Schritt 2 von 2:</b> Klicke in derselben Spalte die Stellung, bis zu der der Kontakt geschlossen bleibt. Esc bricht ab.'
    : '<b>Schritt 1 von 2:</b> Klicke das Feld, in dem die unterbrechungsfreie Verbindung beginnt.'),
  bruecke: () => (start ? `<b>Schritt 2 von 2:</b> Klicke die Klemme, die mit Klemme ${start.klemme} verbunden wird. Esc bricht ab.`
    : '<b>Schritt 1 von 2:</b> Klicke oben die erste Klemme. Zwischen oberer und unterer Reihe entsteht ein Querverweis.'),
  rueckzug: () => (start ? `<b>Schritt 2 von 2:</b> Klicke die Stellung, in die der Schalter von ${name(start.grad)} zurückfedert. Esc bricht ab.`
    : '<b>Schritt 1 von 2:</b> Klicke die Stellung, die nicht einrastet, also aus der der Schalter zurückfedert.'),
  schluessel: () => 'Klicke jede Stellung, in der sich der Schlüssel abziehen lässt.',
  loeschen: () => 'Klicke auf ein Kreuz, eine Verbindung, eine Brücke oder einen Rückzug, um den Eintrag zu entfernen.',
};
const name = (g) => (plan.beschriftungen[g] ? `${esc(plan.beschriftungen[g])} (${g}°)` : `${g}°`);
const esc = (s) => s.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);

let meldung = null;
function zeichnen() {
  G = geometrie(plan, LAYOUT_SCHIRM);
  const platz = $('#flaeche').clientWidth || 1100;
  const voll = geometrie({ ...plan, kontakte: MAX_KONTAKTE }, LAYOUT_SCHIRM).xEnde + 0.4;
  massstab = Math.max(4.6, Math.min(6.4, platz / voll));
  const breite = G.xEnde + 0.4;
  const formen = alsSvg(zeichneSchaltprogramm(plan, G, messen, { leer: true }), { treffer: true });
  const svg = (el, y, h, extra) => {
    el.setAttribute('viewBox', `0 ${y} ${breite} ${h}`);
    el.setAttribute('width', breite * massstab); el.setAttribute('height', h * massstab);
    el.innerHTML = extra + formen + '<g class="geist"></g>';
  };
  const flaeche = (zone, x, y, b, h, an) => `<rect data-zone="${zone}" x="${x}" y="${y}" width="${b}" height="${h}" fill="${an ? '#fdf1e3' : 'transparent'}"/>`;
  svg($('#oben'), 0, G.yTab, flaeche('klemmen', G.xK, G.y, G.xEnde - G.xK, G.yTab - G.y, werkzeug === 'bruecke'));
  svg($('#unten'), G.yTab, G.yEnde - G.yTab + 0.4,
    flaeche('rueckzug', G.x, G.yTab, G.wRueck, G.yEnde - G.yTab, werkzeug === 'rueckzug')
    + flaeche('schluessel', G.xKey, G.yTab, G.wKey, G.yEnde - G.yTab, werkzeug === 'schluessel')
    + flaeche('zellen', G.xK, G.yTab, G.xEnde - G.xK, G.yEnde - G.yTab, false));
  for (const el of [$('#oben'), $('#unten')]) el.classList.toggle('loeschen', werkzeug === 'loeschen');
  $('#schild').innerHTML = alsSvg(zeichneFrontschild(plan, 0.3, 0.3, 65.4, 61.4, messen));
  $('#schildhinweis').hidden = Object.values(plan.beschriftungen).some((t) => t.trim());
  texteLegen(); geist(); leiste();
}

function leiste() {
  for (const b of document.querySelectorAll('[data-werkzeug]')) b.setAttribute('aria-pressed', b.dataset.werkzeug === werkzeug);
  $('#hinweis').innerHTML = ANLEITUNG[werkzeug]();
  $('#zurueck').disabled = !verlauf.zurueck.length; $('#vor').disabled = !verlauf.vor.length;
  const z = $('#zustand');
  z.classList.toggle('fehler', !!meldung);
  z.textContent = meldung ?? (id === null ? 'Noch nicht gespeichert' : geaendert() ? 'Ungespeicherte Änderungen' : 'Gespeichert');
  document.title = `${geaendert() && id !== null ? '• ' : ''}${plan.bezeichnung || 'Neuer Plan'} – Kreuzerlplan`;
}

/** Eingabefelder für die Beschriftung liegen genau über den Zellen. */
function texteLegen() {
  const box = $('#texte'), haupt = zeilen(plan).filter((z) => z.haupt);
  const schluessel = haupt.map((z) => z.grad).join();
  if (box.dataset.raster !== schluessel) {
    box.dataset.raster = schluessel;
    box.replaceChildren(...haupt.map((z) => {
      const e = document.createElement('input');
      e.maxLength = MAX_BESCHRIFTUNG; e.placeholder = 'Beschriftung'; e.dataset.grad = z.grad;
      e.setAttribute('aria-label', `Beschriftung der Stellung ${z.text}°`);
      e.addEventListener('input', () => aendern(() => { if (e.value) plan.beschriftungen[z.grad] = e.value; else delete plan.beschriftungen[z.grad]; }, `b${z.grad}`));
      e.addEventListener('keydown', (ev) => {
        const nr = [...box.children].indexOf(e) + { Enter: 1, ArrowDown: 1, ArrowUp: -1 }[ev.key];
        if (box.children[nr]) { ev.preventDefault(); box.children[nr].focus(); }
      });
      return e;
    }));
  }
  for (const e of box.children) {
    const i = G.index.get(Number(e.dataset.grad));
    Object.assign(e.style, {
      left: `${(G.xLabel + 0.15) * massstab}px`, top: `${(i * G.hZeile + 0.15) * massstab}px`,
      width: `${(G.wLabel - 0.3) * massstab}px`, height: `${(G.hZeile - 0.3) * massstab}px`, fontSize: `${3.1 * massstab}px`,
    });
    const v = plan.beschriftungen[e.dataset.grad] ?? '';
    if (e.value !== v) e.value = v;
  }
}

/** Vorschau dessen, was der nächste Klick bewirkt. */
function geist() {
  const oben = $('#oben .geist'), unten = $('#unten .geist');
  let o = '', u = '';
  const punkt = (x, y, r = 1) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#b01e28"/>`;
  const zy = (g) => G.zy(G.index.get(g));
  const z = zeiger;
  if (werkzeug === 'rueckzug') {
    // Griffpunkte zeigen, wo ein Rückzug beginnen oder enden kann.
    for (const r of G.z) if (r.haupt) u += punkt(G.xKey - 1.6, zy(r.grad), start?.grad === r.grad ? 1.3 : 0.7);
    if (start && z?.haupt && z.grad !== start.grad) u += alsSvg(zeichneRueckzug(G, { von: start.grad, nach: z.grad, uhr: G.index.get(z.grad) > G.index.get(start.grad) }, G.xKey - 5));
  } else if (start?.klemme) {
    const p = (kl) => [G.kx(Math.ceil(kl / 2)), G.klemmeY(kl)];
    o += punkt(...p(start.klemme), 1.2);
    if (z?.klemme && z.klemme !== start.klemme) {
      const [a, b] = [p(start.klemme), p(z.klemme)];
      o += `${punkt(...b, 1.2)}<path d="M${a}L${b}" stroke="#b01e28" stroke-width=".4" stroke-dasharray="1.2 .8"/>`;
    }
  } else if (werkzeug === 'bruecke' && z?.klemme) o += punkt(G.kx(Math.ceil(z.klemme / 2)), G.klemmeY(z.klemme), 1.2);
  else if (start?.k) {
    u += punkt(G.kx(start.k), zy(start.grad), 1);
    if (z?.k && z.grad !== start.grad) u += alsSvg(zeichneVerbindung(G, { k: start.k, ...richtung(start.grad, z.grad) }));
  }
  oben.innerHTML = o; unten.innerHTML = u;
}

/** Von oben nach unten gezeichnet heißt im Uhrzeigersinn. */
const richtung = (a, b) => (G.index.get(a) < G.index.get(b) ? { von: a, bis: b } : { von: b, bis: a });

// ---------- Maus ----------

function ort(ev) {
  const svg = ev.currentTarget, r = svg.getBoundingClientRect();
  const x = (ev.clientX - r.left) / massstab;
  const y = (ev.clientY - r.top) / massstab + (svg.id === 'unten' ? G.yTab : 0);
  const obj = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('[data-obj]')?.dataset.obj;
  const k = Math.floor((x - G.xK) / G.wK) + 1;
  const kontakt = k >= 1 && k <= plan.kontakte ? k : null;
  if (svg.id === 'oben') {
    if (!kontakt || y < G.y) return { obj };
    return { obj, klemme: y < G.yKlemmen + 10.5 ? 2 * k - 1 : 2 * k };
  }
  const zeile = G.z[Math.floor((y - G.yTab) / G.hZeile)];
  if (!zeile) return { obj };
  const zone = x < G.xKey ? 'rueckzug' : x < G.xLabel ? 'schluessel' : kontakt ? 'zelle' : null;
  return { obj, zone, grad: zeile.grad, haupt: zeile.haupt, k: kontakt };
}

function waehle(w) { werkzeug = w; start = null; zeichnen(); }

function druecken(ev) {
  if (ev.button !== 0) return;
  document.activeElement?.blur();
  const o = zeiger = ort(ev);
  if (werkzeug === 'loeschen') { if (o.obj) loeschen(o.obj); return; }
  // Klemmen, Rückzug- und Schlüsselspalte wählen ihr Werkzeug selbst.
  const passend = o.klemme ? 'bruecke' : o.zone === 'rueckzug' ? 'rueckzug' : o.zone === 'schluessel' && !(werkzeug === 'rueckzug' && start) ? 'schluessel'
    : o.zone === 'zelle' && ['bruecke'].includes(werkzeug) ? 'kreuz' : werkzeug;
  if (passend !== werkzeug) { werkzeug = passend; start = null; }

  if (werkzeug === 'bruecke') {
    if (!o.klemme) return;
    if (start) { const a = start.klemme; start = null; aendern(() => brueckeUmschalten(plan, a, o.klemme)); }
    else { start = { klemme: o.klemme, frisch: true }; zeichnen(); }
  } else if (werkzeug === 'rueckzug') {
    if (!o.haupt) return zeichnen();
    if (start) rueckzugFertig(o.grad);
    else { start = { grad: o.grad, frisch: true }; zeichnen(); }
  } else if (werkzeug === 'schluessel') {
    if (o.haupt) aendern(() => schluesselUmschalten(plan, o.grad)); else zeichnen();
  } else if (o.zone === 'zelle') {
    if (start && werkzeug === 'verbindung') verbindungFertig(o);
    else { start = { k: o.k, grad: o.grad, frisch: true }; geist(); leiste(); }
  }
}

function bewegen(ev) {
  const o = ort(ev), alt = zeiger;
  zeiger = o;
  if (!alt || alt.grad !== o.grad || alt.k !== o.k || alt.klemme !== o.klemme) geist();
}

function loslassen(ev) {
  if (!start) return;
  const o = zeiger = ort(ev);
  if (start.klemme) {
    if (o.klemme && o.klemme !== start.klemme) { const a = start.klemme; start = null; aendern(() => brueckeUmschalten(plan, a, o.klemme)); }
  } else if (werkzeug === 'rueckzug') {
    if (o.haupt && o.grad !== start.grad) rueckzugFertig(o.grad);
  } else if (o.grad !== undefined && o.grad !== start.grad && start.frisch) verbindungFertig(o);
  else if (werkzeug === 'kreuz') {
    const s = start; start = null;
    if (o.k === s.k && o.grad === s.grad) aendern(() => kreuzUmschalten(plan, s.k, s.grad)); else zeichnen();
  }
  if (start) start.frisch = false;
}

function verbindungFertig(o) {
  const s = start; start = null;
  if (o.grad === s.grad) return zeichnen();
  const { von, bis } = richtung(s.grad, o.grad);
  aendern(() => verbindungUmschalten(plan, s.k, von, bis));
}
function rueckzugFertig(nach) {
  const von = start.grad; start = null;
  aendern(() => rueckzugUmschalten(plan, von, nach, G.index.get(nach) > G.index.get(von)));
}

function loeschen(obj) {
  const [typ, ...r] = obj.split(':'), [a, b, c] = r.map(Number);
  aendern(() => {
    if (typ === 'kreuz') kreuzUmschalten(plan, a, b);
    else if (typ === 'verbindung') verbindungUmschalten(plan, a, b, c);
    else if (typ === 'bruecke') brueckeUmschalten(plan, a, b);
    else if (typ === 'quer') plan.bruecken = plan.bruecken.filter((v) => istOben(v.a) === istOben(v.b) || (v.a !== a && v.b !== a));
    else if (typ === 'rueckzug') plan.rueckzuege = plan.rueckzuege.filter((v) => v.von !== a);
    else if (typ === 'schluessel') schluesselUmschalten(plan, a);
  });
}

for (const el of [$('#oben'), $('#unten')]) {
  el.addEventListener('pointerdown', druecken);
  el.addEventListener('pointermove', bewegen);
  el.addEventListener('pointerup', loslassen);
  el.addEventListener('pointerleave', () => { zeiger = null; geist(); });
}
// Loslassen außerhalb der Tabelle verwirft ein begonnenes Kreuz.
window.addEventListener('pointerup', (ev) => { if (start && werkzeug === 'kreuz' && !ev.target.closest?.('#oben, #unten')) { start = null; zeichnen(); } });
for (const b of document.querySelectorAll('[data-werkzeug]')) b.addEventListener('click', () => waehle(b.dataset.werkzeug));
$('#zurueck').addEventListener('click', () => springen('zurueck', 'vor'));
$('#vor').addEventListener('click', () => springen('vor', 'zurueck'));

document.addEventListener('keydown', (ev) => {
  if (document.querySelector('dialog[open]')) return;
  if (ev.key === 'Escape' && start) { start = null; zeichnen(); return; }
  if (!(ev.ctrlKey || ev.metaKey) || ev.altKey) return;
  const t = ev.key.toLowerCase();
  if (t === 's') { ev.preventDefault(); speichern(); }
  else if (t === 'z') { ev.preventDefault(); if (ev.shiftKey) springen('vor', 'zurueck'); else springen('zurueck', 'vor'); }
  else if (t === 'y') { ev.preventDefault(); springen('vor', 'zurueck'); }
});

// ---------- Felder ----------

const auswahl = (el, werte, text) => el.replaceChildren(...werte.map((w) => new Option(text(w), w)));
auswahl($('#schrittweite'), SCHRITTWEITEN, (w) => `${w}°`);
auswahl($('#kontakte'), Array.from({ length: MAX_KONTAKTE }, (_, i) => i + 1), (w) => `${w}`);

function felderFuellen() {
  for (const e of document.querySelectorAll('[data-feld]')) e.value = plan[e.dataset.feld];
  $('#schrittweite').value = plan.schrittweite;
  auswahl($('#startwert'), startwerte(plan.schrittweite), (w) => `${w}°`);
  $('#startwert').value = plan.startwert;
  $('#kontakte').value = plan.kontakte;
  const moeglich = zwischenMoeglich(plan.schrittweite);
  $('#zwischenzeilen').checked = plan.zwischenzeilen && moeglich;
  $('#zwischenzeilen').disabled = !moeglich;
  $('#zwischenfeld').title = moeglich ? 'Leerzeile zwischen zwei Stellungen, zum Beispiel für Wischkontakte' : 'Zwischenzeilen gibt es bei 20° und 30°';
}
for (const e of document.querySelectorAll('[data-feld]')) {
  e.maxLength = TEXTFELDER[e.dataset.feld];
  e.addEventListener('input', () => { meldung = null; aendern(() => { plan[e.dataset.feld] = e.value.replace(/\n/g, ' '); }, e.dataset.feld); });
}
for (const f of ['schrittweite', 'startwert', 'kontakte', 'zwischenzeilen']) {
  $(`#${f}`).addEventListener('change', async (ev) => {
    const { plan: neu, entfallen } = rasterAendern(plan, { [f]: f === 'zwischenzeilen' ? ev.target.checked : Number(ev.target.value) });
    if (!entfallen || await frage(`${entfallen === 1 ? 'Ein Eintrag passt' : `${entfallen} Einträge passen`} nicht in das neue Raster und ${entfallen === 1 ? 'entfällt' : 'entfallen'}.`, ['Abbrechen', 'Trotzdem ändern']) === 1) {
      start = null;
      aendern(() => { plan = neu; });
    }
    felderFuellen();
  });
}

// ---------- Dialoge ----------

/** Liefert den Index des gewählten Knopfs; Esc zählt als erster Knopf (Abbrechen). */
function frage(text, knoepfe) {
  const d = $('#frage');
  d.querySelector('p').textContent = text;
  d.querySelector('menu').replaceChildren(...knoepfe.map((k, i) => {
    const b = document.createElement('button');
    b.value = i; b.textContent = k; if (i === knoepfe.length - 1) { b.className = 'haupt'; b.autofocus = true; }
    return b;
  }));
  d.returnValue = '0';
  d.showModal();
  return new Promise((r) => d.addEventListener('close', () => r(Number(d.returnValue) || 0), { once: true }));
}
for (const b of document.querySelectorAll('dialog .zu')) b.addEventListener('click', () => b.closest('dialog').close());

/** Vor dem Wechsel zu einem anderen Plan. true = weiter. */
async function darfWeg() {
  const leer = id === null && JSON.stringify(plan) === gesichert;
  if (leer || !geaendert()) return true;
  const a = await frage('Der aktuelle Plan hat ungespeicherte Änderungen.', ['Abbrechen', 'Verwerfen', 'Speichern']);
  return a === 1 || (a === 2 && await speichern());
}
window.addEventListener('beforeunload', (ev) => { if (geaendert()) ev.preventDefault(); });

// ---------- Datenbank ----------

async function api(methode, pfad, daten) {
  let r;
  try {
    r = await fetch(`api/${pfad}`, { method: methode, headers: daten && { 'content-type': 'application/json' }, body: daten && JSON.stringify(daten) });
  } catch { throw new Error('Die App antwortet nicht. Ist das Startfenster noch offen?'); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.fehler ?? `Fehler ${r.status}`), { status: r.status });
  return j;
}

let speichertGerade = false;
async function speichern() {
  if (speichertGerade) return false;
  if (!plan.bezeichnung.trim()) { meldung = 'Bitte zuerst eine Bezeichnung eingeben'; leiste(); $('#bezeichnung').focus(); return false; }
  speichertGerade = true;
  const stand = kopie(plan);
  try {
    let r;
    try { r = id === null ? await api('POST', 'plaene', { plan: stand }) : await api('PUT', `plaene/${id}`, { version, plan: stand }); }
    catch (e) {
      if (e.status !== 409 || await frage(`${e.message} Du kannst deine Fassung als neuen Plan speichern.`, ['Abbrechen', 'Als neuen Plan speichern']) !== 1) throw e;
      r = await api('POST', 'plaene', { plan: stand });
    }
    id = r.id; version = r.version; meldung = null;
    gesichert = JSON.stringify(stand);
    return true;
  } catch (e) { meldung = e.message; return false; } finally { speichertGerade = false; leiste(); }
}

/** Die Kopie ist ein neuer, noch nicht gespeicherter Plan. */
function alsKopie(p) {
  const zusatz = ' (Kopie)';
  setzePlan({ ...p, bezeichnung: p.bezeichnung.slice(0, TEXTFELDER.bezeichnung - zusatz.length) + zusatz }, null, null, false);
  $('#bezeichnung').focus(); $('#bezeichnung').select();
}

async function laden(nr, kopieren) {
  try {
    const r = await api('GET', `plaene/${nr}`);
    $('#liste').close();
    if (kopieren) alsKopie(r.plan); else setzePlan({ ...neuerPlan(), ...r.plan }, r.id, r.version);
  } catch (e) { $('#liste .leise').textContent = e.message; }
}

let plaene = [];
function listeZeigen() {
  const s = $('#suche').value.trim().toLowerCase();
  const da = plaene.filter((p) => [p.bezeichnung, p.schaltertype, p.kunde, p.kundennummer].join(' ').toLowerCase().includes(s));
  $('#liste tbody').replaceChildren(...da.map((p) => {
    const tr = document.createElement('tr');
    const auf = Object.assign(document.createElement('button'), { className: 'link', textContent: p.bezeichnung });
    auf.addEventListener('click', () => laden(p.id, false));
    const kop = Object.assign(document.createElement('button'), { textContent: 'Kopieren' });
    kop.setAttribute('aria-label', `${p.bezeichnung} kopieren`);
    kop.addEventListener('click', () => laden(p.id, true));
    const zeit = new Date(p.geaendert_am).toLocaleString('de-AT', { dateStyle: 'medium', timeStyle: 'short' });
    for (const v of [auf, p.schaltertype, [p.kunde, p.kundennummer].filter(Boolean).join(', '), zeit, kop]) { const td = document.createElement('td'); td.append(v); tr.append(td); }
    return tr;
  }));
  $('#liste .leise').textContent = da.length ? '' : plaene.length ? 'Kein Plan passt zur Suche.' : 'Es ist noch kein Plan gespeichert.';
}
$('#suche').addEventListener('input', listeZeigen);

$('#neu').addEventListener('click', async () => { if (await darfWeg()) setzePlan(neuerPlan(heute()), null, null); });
$('#oeffnen').addEventListener('click', async () => {
  if (!await darfWeg()) return;
  plaene = []; $('#suche').value = ''; $('#liste tbody').replaceChildren(); $('#liste .leise').textContent = 'Wird geladen …';
  $('#liste').showModal();
  try { plaene = await api('GET', 'plaene'); listeZeigen(); } catch (e) { $('#liste .leise').textContent = e.message; }
});
$('#kopieren').addEventListener('click', async () => { if (await darfWeg()) alsKopie(kopie(plan)); });
$('#speichern').addEventListener('click', speichern);

// ---------- PDF ----------

$('#vorschau').addEventListener('click', () => {
  $('#seite svg').innerHTML = alsSvg(zeichneSeite(plan, messen));
  $('#seite').showModal(); $('#seite .inhalt').scrollTop = 0;
});

let schriften;
async function alsBase64(datei) {
  const r = await fetch(datei);
  if (!r.ok) throw new Error(datei);
  const b = new Uint8Array(await r.arrayBuffer());
  let s = '';
  for (let i = 0; i < b.length; i += 8192) s += String.fromCharCode(...b.subarray(i, i + 8192));
  return btoa(s);
}
$('#herunterladen').addEventListener('click', async (ev) => {
  const knopf = ev.currentTarget;
  knopf.disabled = true;
  try {
    schriften ??= await Promise.all(['vendor/plex-regular.ttf', 'vendor/plex-semibold.ttf'].map(alsBase64));
    const doc = new window.jspdf.jsPDF({ unit: 'mm', format: 'a4', compress: true });
    ['normal', 'bold'].forEach((stil, i) => { doc.addFileToVFS(`plex-${stil}.ttf`, schriften[i]); doc.addFont(`plex-${stil}.ttf`, 'Plex', stil); });
    doc.setProperties({ title: plan.bezeichnung || 'Kreuzerlplan' });
    inPdf(zeichneSeite(plan, messen), doc, messen);
    doc.save(`${(plan.bezeichnung || 'Kreuzerlplan').replace(/[\\/:*?"<>|]/g, '_').trim()}.pdf`);
    knopf.textContent = 'PDF herunterladen';
  } catch (e) { console.error(e); knopf.textContent = 'Fehlgeschlagen, nochmals versuchen'; } finally { knopf.disabled = false; }
});

// ---------- Start ----------

let breite = 0;
new ResizeObserver(([e]) => { if (Math.abs(e.contentRect.width - breite) > 1) { breite = e.contentRect.width; zeichnen(); } }).observe($('#flaeche'));
await Promise.all([document.fonts.load('400 16px Plex'), document.fonts.load('600 16px Plex')]).catch(() => {});
felderFuellen(); zeichnen();

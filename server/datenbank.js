import pg from 'pg';
import { zugangLaden, Meldung, DATEINAME } from './zugang.js';
import { LAENGE } from '../public/plan.js';

const name = (n) => `"${n.replace(/"/g, '""')}"`;
const SPALTEN = ['id', 'bezeichnung', 'schaltertype', 'kunde', 'inhalt', 'fassung', 'erstellt_am', 'geaendert_am'];
const BENUTZERSPALTEN = ['id', 'name', 'passwort', 'verwalter', 'gesperrt', 'erstellt_am'];
const OHNE_BESITZER = 'UPDATE TABELLE SET benutzer_id = (SELECT min(id) FROM NUTZER WHERE verwalter) WHERE benutzer_id IS NULL AND EXISTS (SELECT 1 FROM NUTZER WHERE verwalter)';

export class Datenbank {
  #pfad; #schluessel; #pool; #bereit; #tabelle; #nutzer;
  constructor(pfad) { this.#pfad = pfad; }

  async #verbinden() {
    const z = await zugangLaden(this.#pfad);
    const schluessel = JSON.stringify(z);
    if (schluessel !== this.#schluessel) {
      this.#pool?.end().catch(() => {});
      const { schema, ...zugang } = z;
      this.#pool = new pg.Pool({ ...zugang, max: 3, connectionTimeoutMillis: 5000, query_timeout: 15000 });
      this.#pool.on('error', () => {}); // Datenbank beendet: Die nächste Anfrage meldet es
      Object.assign(this, { ziel: `${z.host}:${z.port}`, datenbank: z.database, schema });
      this.#schluessel = schluessel;
      this.#tabelle = `${name(schema)}.kreuzerlplaene`;
      this.#nutzer = `${name(schema)}.benutzer`;
      this.#bereit = undefined;
    }
    this.#bereit ??= this.#anlegen(z.schema).catch((e) => { this.#bereit = undefined; throw e; });
    await this.#bereit;
  }

  async #anlegen(schema) {
    const frage = (sql, werte) => this.#pool.query(sql, werte);
    if (!(await frage('SELECT 1 FROM pg_namespace WHERE nspname = $1', [schema])).rowCount) await frage(`CREATE SCHEMA IF NOT EXISTS ${name(schema)}`);
    await frage(`CREATE TABLE IF NOT EXISTS ${this.#tabelle} (
      id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      bezeichnung  text        NOT NULL CHECK (btrim(bezeichnung) <> ''),
      schaltertype text        NOT NULL DEFAULT '',
      kunde        text        NOT NULL DEFAULT '',
      inhalt       jsonb       NOT NULL,
      fassung      integer     NOT NULL DEFAULT 1,
      erstellt_am  timestamptz NOT NULL DEFAULT now(),
      geaendert_am timestamptz NOT NULL DEFAULT now()
    )`);
    await frage(`CREATE TABLE IF NOT EXISTS ${this.#nutzer} (
      id          bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      name        text        NOT NULL CHECK (btrim(name) <> ''),
      passwort    text        NOT NULL,
      verwalter   boolean     NOT NULL DEFAULT false,
      gesperrt    boolean     NOT NULL DEFAULT false,
      erstellt_am timestamptz NOT NULL DEFAULT now()
    )`);
    const spalten = async (tabelle) => (await frage('SELECT column_name FROM information_schema.columns WHERE table_schema = $1 AND table_name = $2', [schema, tabelle])).rows.map((r) => r.column_name);
    const da = await spalten('kreuzerlplaene'), daBenutzer = await spalten('benutzer');
    const fremd = SPALTEN.some((s) => !da.includes(s)) ? 'kreuzerlplaene' : BENUTZERSPALTEN.some((s) => !daBenutzer.includes(s)) ? 'benutzer' : null;
    if (fremd) throw new Meldung(`Im Schema „${schema}“ gibt es schon eine Tabelle „${fremd}“ mit anderem Aufbau. Sie wurde nicht verändert, die App kann dort aber nicht arbeiten.`);
    await frage(`CREATE UNIQUE INDEX IF NOT EXISTS benutzer_name_eindeutig ON ${this.#nutzer} (lower(name))`);
    // Pläne aus der Zeit vor der Anmeldung: Spalte ergänzen, Besitzer wird der erste Verwalter
    if (!da.includes('benutzer_id')) await frage(`ALTER TABLE ${this.#tabelle} ADD COLUMN IF NOT EXISTS benutzer_id bigint REFERENCES ${this.#nutzer} (id)`);
    await frage(this.#einsetzen(OHNE_BESITZER));
  }

  #einsetzen(sql) { return sql.replaceAll('TABELLE', () => this.#tabelle).replaceAll('NUTZER', () => this.#nutzer); }

  async #frage(sql, werte) {
    try {
      await this.#verbinden();
      return await this.#pool.query(this.#einsetzen(sql), werte);
    } catch (e) { throw this.#uebersetzen(e); }
  }

  #uebersetzen(e) {
    if (e instanceof Meldung) return e;
    const code = e.code || e.errors?.[0]?.code || '';
    if (code === '28P01' || code === '28000') return new Meldung(`Die Datenbank lehnt die Anmeldung ab. Bitte Benutzer und Passwort in „${DATEINAME}“ prüfen.`);
    if (code === '3D000') return new Meldung(`Die Datenbank „${this.datenbank}“ gibt es auf ${this.ziel} nicht. Bitte „${DATEINAME}“ prüfen.`);
    if (code === '42501') return new Meldung('Der Datenbankbenutzer hat nicht genug Rechte für dieses Schema.');
    if (/^(ECONN|ENOTFOUND|EAI_|ETIMEDOUT|EHOST|ENET|EPIPE|57P|08)/.test(code) || /timeout|terminated|not queryable/i.test(e.message)) {
      return new Meldung(`Die Datenbank ist nicht erreichbar (${this.ziel}). Läuft Docker Desktop mit PostgreSQL?`);
    }
    if (code === '23505') return Object.assign(new Meldung('Einen Benutzer mit diesem Namen gibt es schon.'), { status: 409 });
    if (code === '42P01' || code === '3F000') this.#bereit = undefined; // Tabelle verschwunden: beim nächsten Mal neu anlegen
    console.error('Datenbankfehler:', code, e.message);
    return new Meldung('Die Datenbank hat einen Fehler gemeldet. Näheres steht im Fenster „Kreuzerlplan starten“.');
  }

  pruefen() { return this.#frage('SELECT 1'); }

  // ---------- Benutzer ----------
  async gibtBenutzer() { return (await this.#frage('SELECT EXISTS (SELECT 1 FROM NUTZER) AS ja')).rows[0].ja; }
  async benutzerListe() { return (await this.#frage('SELECT id, name, verwalter, gesperrt FROM NUTZER ORDER BY lower(name)')).rows; }
  async benutzerNachName(n) { return (await this.#frage('SELECT id, name, passwort, verwalter, gesperrt FROM NUTZER WHERE lower(name) = lower($1)', [n])).rows[0]; }
  async benutzerZurSitzung({ id, name: n }) { return (await this.#frage('SELECT id, name, verwalter FROM NUTZER WHERE id = $1 AND name = $2 AND NOT gesperrt', [id, n])).rows[0]; }
  async benutzerAnlegen(n, passwort, verwalter) {
    return (await this.#frage('INSERT INTO NUTZER (name, passwort, verwalter) VALUES ($1, $2, $3) RETURNING id, name, verwalter, gesperrt', [n, passwort, verwalter])).rows[0];
  }
  async benutzerAendern(id, { passwort = null, gesperrt = null }) {
    return (await this.#frage('UPDATE NUTZER SET passwort = COALESCE($2, passwort), gesperrt = COALESCE($3, gesperrt) WHERE id = $1 RETURNING id, name, verwalter, gesperrt', [id, passwort, gesperrt])).rows[0];
  }
  /** Legt den ersten Benutzer an und übergibt ihm alle Pläne ohne Besitzer. Liefert nichts, wenn es schon Benutzer gibt. */
  async ersterBenutzer(n, passwort) {
    let c, defekt;
    try {
      await this.#verbinden();
      c = await this.#pool.connect();
      const frage = (sql, werte) => c.query(this.#einsetzen(sql), werte);
      await frage('BEGIN');
      await frage('LOCK TABLE NUTZER IN EXCLUSIVE MODE');
      const b = (await frage('INSERT INTO NUTZER (name, passwort, verwalter) SELECT $1, $2, true WHERE NOT EXISTS (SELECT 1 FROM NUTZER) RETURNING id, name, verwalter', [n, passwort])).rows[0];
      if (b) await frage(OHNE_BESITZER);
      await frage('COMMIT');
      return b;
    } catch (e) { defekt = e; throw this.#uebersetzen(e); } finally { c?.release(defekt); } // Verbindung mit Fehler wird verworfen, das nimmt alles zurück
  }

  // ---------- Pläne, immer nur die eigenen ----------
  async liste(benutzer) {
    return (await this.#frage('SELECT id, bezeichnung, schaltertype, kunde, geaendert_am FROM TABELLE WHERE benutzer_id = $1 ORDER BY geaendert_am DESC, id DESC', [benutzer])).rows;
  }
  async lesen(benutzer, id) {
    return (await this.#frage('SELECT id, fassung, inhalt FROM TABELLE WHERE id = $2 AND benutzer_id = $1', [benutzer, id])).rows[0];
  }
  async anlegen(benutzer, plan) {
    return (await this.#frage('INSERT INTO TABELLE (bezeichnung, schaltertype, kunde, inhalt, benutzer_id) VALUES ($1, $2, $3, $4, $5) RETURNING id, fassung, inhalt',
      [plan.bezeichnung, plan.schalter.type, plan.kunde.name, plan, benutzer])).rows[0];
  }
  /** Ändert nur, wenn seit dem Öffnen niemand anders gespeichert hat. */
  async aendern(benutzer, id, fassung, plan) {
    return (await this.#frage(`UPDATE TABELLE SET bezeichnung = $3, schaltertype = $4, kunde = $5, inhalt = $6, fassung = fassung + 1, geaendert_am = now()
      WHERE id = $1 AND fassung = $2 AND benutzer_id = $7 RETURNING id, fassung, inhalt`, [id, fassung, plan.bezeichnung, plan.schalter.type, plan.kunde.name, plan, benutzer])).rows[0];
  }
  async schliessen() { await this.#pool?.end(); }
}

export const kopieName = (b) => `${b.slice(0, LAENGE.bezeichnung - 8).trimEnd()} (Kopie)`;

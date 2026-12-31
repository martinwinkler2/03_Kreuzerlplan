import pg from 'pg';
import { zugangLaden, Meldung, DATEINAME } from './zugang.js';
import { LAENGE } from '../public/plan.js';

const name = (n) => `"${n.replace(/"/g, '""')}"`;
const SPALTEN = ['id', 'bezeichnung', 'schaltertype', 'kunde', 'inhalt', 'fassung', 'erstellt_am', 'geaendert_am'];

export class Datenbank {
  #pfad; #schluessel; #pool; #bereit; #tabelle;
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
    const da = (await frage("SELECT column_name FROM information_schema.columns WHERE table_schema = $1 AND table_name = 'kreuzerlplaene'", [schema])).rows.map((r) => r.column_name);
    if (SPALTEN.some((s) => !da.includes(s))) throw new Meldung(`Im Schema „${schema}“ gibt es schon eine Tabelle „kreuzerlplaene“ mit anderem Aufbau. Sie wurde nicht verändert, Pläne lassen sich dort aber nicht speichern.`);
  }

  async #frage(sql, werte) {
    try {
      await this.#verbinden();
      return await this.#pool.query(sql.replaceAll('TABELLE', () => this.#tabelle), werte);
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
    if (code === '42P01' || code === '3F000') this.#bereit = undefined; // Tabelle verschwunden: beim nächsten Mal neu anlegen
    console.error('Datenbankfehler:', code, e.message);
    return new Meldung('Die Datenbank hat einen Fehler gemeldet. Näheres steht im Fenster „Kreuzerlplan starten“.');
  }

  pruefen() { return this.#frage('SELECT 1'); }

  async liste() {
    return (await this.#frage('SELECT id, bezeichnung, schaltertype, kunde, geaendert_am FROM TABELLE ORDER BY geaendert_am DESC, id DESC')).rows;
  }
  async lesen(id) {
    return (await this.#frage('SELECT id, fassung, inhalt FROM TABELLE WHERE id = $1', [id])).rows[0];
  }
  async anlegen(plan) {
    return (await this.#frage('INSERT INTO TABELLE (bezeichnung, schaltertype, kunde, inhalt) VALUES ($1, $2, $3, $4) RETURNING id, fassung, inhalt',
      [plan.bezeichnung, plan.schalter.type, plan.kunde.name, plan])).rows[0];
  }
  /** Ändert nur, wenn seit dem Öffnen niemand anders gespeichert hat. */
  async aendern(id, fassung, plan) {
    return (await this.#frage(`UPDATE TABELLE SET bezeichnung = $3, schaltertype = $4, kunde = $5, inhalt = $6, fassung = fassung + 1, geaendert_am = now()
      WHERE id = $1 AND fassung = $2 RETURNING id, fassung, inhalt`, [id, fassung, plan.bezeichnung, plan.schalter.type, plan.kunde.name, plan])).rows[0];
  }
  async schliessen() { await this.#pool?.end(); }
}

export const kopieName = (b) => `${b.slice(0, LAENGE.bezeichnung - 8).trimEnd()} (Kopie)`;

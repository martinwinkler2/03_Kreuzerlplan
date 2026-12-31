import pg from 'pg';

const TABELLE = 'kreuzerlplaene';
const quote = (name) => `"${name.replaceAll('"', '""')}"`;

export class Konflikt extends Error {}

/**
 * Zugriff auf die Pläne. Schema und Tabelle entstehen beim ersten Zugriff.
 * Ein vorhandenes Schema wird unabhängig von Groß-/Kleinschreibung gefunden (MWI01 oder mwi01).
 */
export function oeffneDatenbank({ schema = 'MWI01', ...verbindung } = {}) {
  const pool = new pg.Pool({ max: 4, connectionTimeoutMillis: 5000, ...verbindung });
  pool.on('error', (e) => console.error('Datenbankverbindung unterbrochen:', e.message));
  let bereit = null;

  async function einrichten() {
    const { rows } = await pool.query(
      'SELECT nspname FROM pg_namespace WHERE lower(nspname) = lower($1) ORDER BY (nspname = $1) DESC, nspname', [schema]);
    const name = rows[0]?.nspname ?? schema;
    if (!rows.length) await pool.query(`CREATE SCHEMA IF NOT EXISTS ${quote(name)}`);
    const t = `${quote(name)}.${TABELLE}`;
    await pool.query(`CREATE TABLE IF NOT EXISTS ${t} (
      id            integer GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
      bezeichnung   text NOT NULL,
      schaltertype  text NOT NULL,
      kundennummer  text NOT NULL,
      kunde         text NOT NULL,
      plan          jsonb NOT NULL,
      version       integer NOT NULL DEFAULT 1,
      angelegt_am   timestamptz NOT NULL DEFAULT now(),
      geaendert_am  timestamptz NOT NULL DEFAULT now()
    )`);
    return t;
  }
  // Schlägt die Einrichtung fehl (Datenbank noch nicht gestartet), versucht es der nächste Aufruf erneut.
  const tabelle = () => (bereit ??= einrichten().catch((e) => { bereit = null; throw e; }));

  const werte = (p) => [p.bezeichnung, p.schaltertype, p.kundennummer, p.kunde, JSON.stringify(p)];
  const RUECK = 'id, plan, version, geaendert_am';

  return {
    tabelle,
    async liste() {
      const t = await tabelle();
      return (await pool.query(`SELECT id, bezeichnung, schaltertype, kundennummer, kunde, geaendert_am FROM ${t} ORDER BY geaendert_am DESC, id DESC`)).rows;
    },
    async lade(id) {
      const t = await tabelle();
      return (await pool.query(`SELECT ${RUECK} FROM ${t} WHERE id = $1`, [id])).rows[0] ?? null;
    },
    async anlegen(p) {
      const t = await tabelle();
      return (await pool.query(`INSERT INTO ${t} (bezeichnung, schaltertype, kundennummer, kunde, plan) VALUES ($1,$2,$3,$4,$5) RETURNING ${RUECK}`, werte(p))).rows[0];
    },
    /** Überschreibt nur, wenn der Plan seit dem Öffnen nicht anderswo geändert wurde. */
    async aendern(id, version, p) {
      const t = await tabelle();
      const r = await pool.query(`UPDATE ${t} SET bezeichnung=$1, schaltertype=$2, kundennummer=$3, kunde=$4, plan=$5,
        version = version + 1, geaendert_am = now() WHERE id=$6 AND version=$7 RETURNING ${RUECK}`, [...werte(p), id, version]);
      if (r.rows[0]) return r.rows[0];
      const da = await pool.query(`SELECT 1 FROM ${t} WHERE id = $1`, [id]);
      if (da.rowCount) throw new Konflikt('Dieser Plan wurde inzwischen in einem anderen Fenster geändert.');
      return null;
    },
    schliessen: () => pool.end(),
  };
}

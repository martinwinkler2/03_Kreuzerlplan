// Passwörter prüfen und Sitzungen führen. Sitzungen liegen nur im Speicher: Nach einem Neustart der App ist eine neue Anmeldung nötig.
import { randomBytes, scrypt, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const ableiten = promisify(scrypt);
const KOSTEN = { N: 32768, r: 8, p: 1, maxmem: 128 * 1024 * 1024 };
const DAUER = 12 * 60 * 60 * 1000; // ohne Aktivität
const COOKIE = 'kreuzerlplan_sitzung';

export async function verschluesseln(passwort) {
  const salz = randomBytes(16);
  return `scrypt$${salz.toString('base64')}$${(await ableiten(passwort.normalize('NFC'), salz, 32, KOSTEN)).toString('base64')}`;
}
const LEER = `scrypt$${Buffer.alloc(16).toString('base64')}$${Buffer.alloc(32).toString('base64')}`;
/** Rechnet auch ohne Benutzer, damit die Antwortzeit nicht verrät, welche Namen es gibt. */
export async function passwortStimmt(passwort, gespeichert) {
  const [, salz, soll] = (gespeichert || LEER).split('$');
  const ist = await ableiten(String(passwort).normalize('NFC'), Buffer.from(salz, 'base64'), 32, KOSTEN);
  return timingSafeEqual(ist, Buffer.from(soll, 'base64')) && Boolean(gespeichert);
}

export class Sitzungen {
  #offen = new Map(); #fehlversuche = new Map();

  static #marke(req) { return new RegExp(`(?:^|;\\s*)${COOKIE}=([\\w-]+)`).exec(req.headers.cookie || '')?.[1]; }

  beginnen({ id, name }) {
    const jetzt = Date.now();
    for (const [m, s] of this.#offen) if (s.bis < jetzt) this.#offen.delete(m);
    const marke = randomBytes(32).toString('base64url');
    this.#offen.set(marke, { id, name, bis: jetzt + DAUER });
    return `${COOKIE}=${marke}; HttpOnly; SameSite=Strict; Path=/`;
  }
  lesen(req) {
    const s = this.#offen.get(Sitzungen.#marke(req));
    if (!s || s.bis < Date.now()) return null;
    s.bis = Date.now() + DAUER;
    return s;
  }
  beenden(req) {
    this.#offen.delete(Sitzungen.#marke(req));
    return `${COOKIE}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0`;
  }
  /** Meldet einen Benutzer überall ab, auf Wunsch außer in der Sitzung dieser Anfrage. */
  alleBeenden(id, ausser) {
    const behalten = ausser && Sitzungen.#marke(ausser);
    for (const [m, s] of this.#offen) if (s.id === id && m !== behalten) this.#offen.delete(m);
  }

  // Nach fünf falschen Passwörtern ist der Name 30 Sekunden gesperrt
  gebremst(name) { const f = this.#fehlversuche.get(name.toLowerCase()); return Boolean(f && f.anzahl >= 5 && f.zeit > Date.now() - 30000); }
  fehlversuch(name) {
    if (this.#fehlversuche.size > 1000) this.#fehlversuche.clear();
    const n = name.toLowerCase(), f = this.#fehlversuche.get(n);
    this.#fehlversuche.set(n, { anzahl: f && f.zeit > Date.now() - 30000 ? f.anzahl + 1 : 1, zeit: Date.now() });
  }
  gelungen(name) { this.#fehlversuche.delete(name.toLowerCase()); }
}

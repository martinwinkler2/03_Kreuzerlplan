import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Datenbank } from './datenbank.js';
import { erstelleServer, KENNUNG } from './server.js';
import { DATEINAME } from './zugang.js';

const db = new Datenbank(process.env.KREUZERLPLAN_ZUGANG || fileURLToPath(new URL(`../../${DATEINAME}`, import.meta.url)));
const ERSTER_PORT = Number(process.env.KREUZERLPLAN_PORT) || 5230;

const browser = (adresse) => {
  if (!process.argv.includes('--browser')) return;
  const [cmd, args] = process.platform === 'win32' ? ['rundll32', ['url.dll,FileProtocolHandler', adresse]] : ['xdg-open', [adresse]];
  spawn(cmd, args, { stdio: 'ignore', detached: true }).on('error', () => console.log(`Bitte im Browser öffnen: ${adresse}`)).unref();
};
const laeuftSchon = async (port) => {
  try { return (await (await fetch(`http://127.0.0.1:${port}/api/app`, { signal: AbortSignal.timeout(1500) })).json()).kennung === KENNUNG; } catch { return false; }
};
const horchen = (port) => new Promise((ok, fehler) => {
  const server = erstelleServer(db);
  server.once('error', fehler);
  server.listen(port, '127.0.0.1', () => ok(server));
});

for (let port = ERSTER_PORT; ; port++) {
  const adresse = `http://127.0.0.1:${port}`;
  try {
    await horchen(port);
    console.log(`Kreuzerlplan läuft: ${adresse}\nDieses Fenster offen lassen. Schließen beendet die App.\n`);
    browser(adresse);
    db.pruefen().then(() => console.log(`Datenbank bereit: ${db.datenbank}, Schema ${db.schema}`), (e) => console.log(e.message));
    break;
  } catch (e) {
    if (!['EADDRINUSE', 'EACCES'].includes(e.code) || port >= ERSTER_PORT + 10) { console.error(`Die App konnte nicht starten: ${e.message}`); process.exitCode = 1; break; }
    if (await laeuftSchon(port)) { console.log(`Kreuzerlplan läuft schon: ${adresse}`); browser(adresse); break; }
  }
}

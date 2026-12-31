import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { oeffneDatenbank } from './datenbank.js';
import { erstelleServer } from './server.js';

const env = fileURLToPath(new URL('../.env', import.meta.url));
if (existsSync(env)) process.loadEnvFile(env);

const port = Number(process.env.PORT || 5210);
const adresse = `http://localhost:${port}`;
const browser = () => {
  if (!process.argv.includes('--browser')) return;
  const [cmd, args] = process.platform === 'win32' ? ['cmd', ['/c', 'start', '', adresse]] : process.platform === 'darwin' ? ['open', [adresse]] : ['xdg-open', [adresse]];
  spawn(cmd, args, { stdio: 'ignore', detached: true }).on('error', () => {}).unref();
};

// Verbindungsdaten liest pg selbst aus PGHOST, PGPORT, PGUSER, PGPASSWORD und PGDATABASE.
const db = oeffneDatenbank({ schema: process.env.DB_SCHEMA || 'MWI01' });
const server = erstelleServer(db);
server.on('error', (e) => {
  if (e.code === 'EADDRINUSE') { console.error(`Port ${port} ist belegt. Läuft die App schon? Sonst in .env einen anderen PORT eintragen.`); browser(); }
  else console.error(e.message);
  process.exitCode = 1;
  db.schliessen();
});
server.listen(port, '127.0.0.1', () => {
  console.log(`Kreuzerlplan läuft auf ${adresse}\nZum Beenden dieses Fenster schließen.`);
  db.tabelle().then((t) => console.log(`Datenbank bereit: ${t}`), (e) => console.error(`Datenbank noch nicht erreichbar: ${e.message || e.code}`));
  browser();
});

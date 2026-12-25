import { DatabaseSync } from 'node:sqlite';
import { accountRouter } from './accounts.ts';
import fs from 'node:fs';
import path from 'node:path';
import { LedgerDatabase } from './db.ts';
import { createApp } from './app.ts';

if (fs.existsSync('.env')) process.loadEnvFile('.env');
const PORT = Number(process.env.PORT || 3001);
const DB_PATH =
  process.env.LEDGERFLOW_DB || path.resolve(process.cwd(), 'data', 'ledgerflow.db');
const DIST_DIR = path.resolve(process.cwd(), 'dist');
const shouldServeStatic =
  process.argv.includes('--serve') ||
  fs.existsSync(path.join(DIST_DIR, 'index.html'));

const ledger = new LedgerDatabase(DB_PATH);
const app = createApp(ledger, shouldServeStatic ? DIST_DIR : undefined,
  accountRouter(new DatabaseSync(DB_PATH === ':memory:' ? DB_PATH : DB_PATH + '.accounts.db')));

app.listen(PORT, () => {
  console.log(`Stock ERP running at http://localhost:${PORT}`);
});

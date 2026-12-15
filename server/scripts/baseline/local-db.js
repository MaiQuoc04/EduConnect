// A LOCAL PostgreSQL 17 for demos at home: persistent (survives a restart of the computer), port 55450, filled and
// reset with reset.js --local. Uses the PostgreSQL programs of the embedded-postgres package, copied once to an
// ASCII-only folder (see PG_HOME in local-config.js) because they cannot run from a path such as "...\Đồ án\...".
//
// Once:   npm install --no-save embedded-postgres@17.2.0-beta.15      (again after a plain `npm install`)
//   node scripts/baseline/local-db.js start     create (first time) and start the database
//   node scripts/baseline/local-db.js server    run the EduConnect server (port 5000) on it – .env stays untouched
//   node scripts/baseline/local-db.js stop      stop the database
//   node scripts/baseline/local-db.js status
// First fill / every reset: node scripts/baseline/reset.js --local --baseline <baseline.sql>
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { LOCAL, LOCAL_TARGET, PG_HOME, useLocalDb } from './local-config.js';

const serverDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const exe = process.platform === 'win32' ? '.exe' : '';
const BIN = path.join(PG_HOME, 'native', 'bin');
const DATA = path.join(PG_HOME, 'data');
const LOG = path.join(PG_HOME, 'postgres.log');
const bin = (name) => path.join(BIN, name + exe);

function installBinaries() {
  if (fs.existsSync(bin('pg_ctl'))) return;
  const scope = path.join(serverDir, 'node_modules', '@embedded-postgres');
  const pkg = fs.existsSync(scope)
    ? fs.readdirSync(scope).map((d) => path.join(scope, d, 'native')).find((d) => fs.existsSync(path.join(d, 'bin', `pg_ctl${exe}`)))
    : null;
  if (!pkg) {
    console.error('embedded-postgres is not installed. In server/ run: npm install --no-save embedded-postgres@17.2.0-beta.15');
    process.exit(1);
  }
  console.log(`Copying the PostgreSQL programs to ${PG_HOME} (once)…`);
  fs.mkdirSync(PG_HOME, { recursive: true });
  fs.cpSync(pkg, path.join(PG_HOME, 'native'), { recursive: true });
  if (process.platform !== 'win32') for (const f of fs.readdirSync(BIN)) fs.chmodSync(path.join(BIN, f), 0o755);
}

function run(name, args) {
  const r = spawnSync(bin(name), args, { stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8' });
  return { ok: r.status === 0, out: `${r.stdout ?? ''}${r.stderr ?? ''}`.trim() };
}

const running = () => fs.existsSync(DATA) && run('pg_ctl', ['-D', DATA, 'status']).ok;

async function start() {
  installBinaries();
  if (!fs.existsSync(path.join(DATA, 'PG_VERSION'))) {
    console.log('Creating the database cluster (once)…');
    const pw = path.join(PG_HOME, 'pw.txt');
    fs.writeFileSync(pw, LOCAL.password);
    // Same default collation as the Supabase database (ICU en-US), so ORDER BY on text gives the same order.
    let r = run('initdb', ['-D', DATA, '-U', LOCAL.user, `--pwfile=${pw}`, '--auth=scram-sha-256', '--encoding=UTF8',
      '--locale-provider=icu', '--icu-locale=en-US', '--locale=C']);
    if (!r.ok) {
      fs.rmSync(DATA, { recursive: true, force: true });
      console.warn('ICU is not available in these programs: falling back to the C collation (text may sort differently from Supabase).');
      r = run('initdb', ['-D', DATA, '-U', LOCAL.user, `--pwfile=${pw}`, '--auth=scram-sha-256', '--encoding=UTF8', '--locale=C']);
    }
    fs.rmSync(pw, { force: true });
    if (!r.ok) throw new Error(`initdb failed:\n${r.out}`);
  }
  if (!running()) {
    // No pipes: the postgres process pg_ctl leaves behind would keep them open and this script would never return.
    const r = spawnSync(bin('pg_ctl'), ['-D', DATA, '-l', LOG, '-w', '-o',
      `-p ${LOCAL.port} -c timezone=Asia/Ho_Chi_Minh -c listen_addresses=127.0.0.1`, 'start'], { stdio: 'ignore' });
    if (r.status !== 0) throw new Error(`The database did not start, see ${LOG}`);
  }
  useLocalDb();
  const pg = (await import('pg')).default;
  const admin = new pg.Client({ host: LOCAL.host, port: LOCAL.port, user: LOCAL.user, password: LOCAL.password, database: 'postgres' });
  await admin.connect();
  const exists = (await admin.query('SELECT 1 FROM pg_database WHERE datname = $1', [LOCAL.database])).rowCount;
  if (!exists) await admin.query(`CREATE DATABASE ${LOCAL.database}`);
  await admin.end();
  const fill = !exists ? '\nIt is empty: fill it with  node scripts/baseline/reset.js --local --baseline <baseline.sql>' : '';
  console.log(`Local demo database running: ${LOCAL_TARGET} (data in ${DATA})${fill}`);
}

switch (process.argv[2]) {
  case 'start':
    await start();
    break;
  case 'stop':
    if (running()) console.log(run('pg_ctl', ['-D', DATA, '-m', 'fast', 'stop']).out);
    else console.log('Not running.');
    break;
  case 'status':
    console.log(running() ? `Running: ${LOCAL_TARGET} (data in ${DATA})` : 'Not running.');
    break;
  case 'server': {
    if (!running()) await start();
    console.log(`Starting the EduConnect server on the local demo database ${LOCAL_TARGET}…`);
    const child = spawn(process.execPath, ['src/server.js'], { cwd: serverDir, env: useLocalDb({ ...process.env }), stdio: 'inherit' });
    child.on('exit', (code) => process.exit(code ?? 0));
    break;
  }
  default:
    console.log('Usage: node scripts/baseline/local-db.js start | server | stop | status');
}

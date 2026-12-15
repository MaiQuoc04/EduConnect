// Settings of the LOCAL demo database (scripts/baseline/local-db.js). Kept apart from dev-local-db.js (55432/55433):
// this one is persistent, so a member can demo at home, reset, and demo again.
import os from 'node:os';
import path from 'node:path';

export const LOCAL = { host: '127.0.0.1', port: 55450, user: 'postgres', password: 'localdemo', database: 'educonnect' };
export const LOCAL_TARGET = `${LOCAL.host}:${LOCAL.port}/${LOCAL.database}`;

// PostgreSQL's Windows programs cannot start from a folder whose path has non-ASCII letters (e.g. "Đồ án"), so the
// binaries and the data live in an ASCII-only folder. Override with EDUCONNECT_PG_HOME.
const ascii = (p) => /^[\x20-\x7e]*$/.test(p);
export const PG_HOME = path.resolve(process.env.EDUCONNECT_PG_HOME
  || (ascii(os.homedir()) ? path.join(os.homedir(), '.educonnect-demo-pg')
    : process.platform === 'win32' ? 'C:/educonnect-demo-pg' : '/tmp/educonnect-demo-pg'));

// Point this process (and the children it starts) at the local demo database. Call BEFORE importing src/config/*:
// dotenv never overrides a variable that is already set, so server/.env is ignored for these.
export function useLocalDb(env = process.env) {
  Object.assign(env, {
    DB_HOST: LOCAL.host, DB_PORT: String(LOCAL.port), DB_USER: LOCAL.user, DB_PASSWORD: LOCAL.password,
    DB_NAME: LOCAL.database, DB_SSL: 'false', DB_SSL_CA: '',
  });
  return env;
}

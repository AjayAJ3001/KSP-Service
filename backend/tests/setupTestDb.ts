/**
 * Creates (or recreates) the isolated test database `<live db>_test` with the
 * live database's SCHEMA ONLY. No rows are copied from the live database.
 *
 *   npx ts-node tests/setupTestDb.ts
 */
import { spawnSync } from 'child_process';
import path from 'path';
import fs from 'fs';
import os from 'os';
import dotenv from 'dotenv';
import { Client } from 'pg';

dotenv.config({ path: path.join(__dirname, '..', '.env') });

const PG_BIN = process.env.PG_BIN || 'C:/Program Files/PostgreSQL/18/bin';

export function testDatabaseUrl(): { live: URL; test: URL } {
  if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL missing in backend/.env');
  const live = new URL(process.env.DATABASE_URL);
  const test = new URL(process.env.DATABASE_URL);
  const liveName = live.pathname.replace(/^\//, '');
  test.pathname = `/${liveName}_test`;
  return { live, test };
}

async function main() {
  const { live, test } = testDatabaseUrl();
  const testName = test.pathname.replace(/^\//, '');
  if (!testName.endsWith('_test')) throw new Error('Refusing: test database name must end with _test');

  const admin = new URL(live.toString());
  admin.pathname = '/postgres';
  const c = new Client({ connectionString: admin.toString() });
  await c.connect();
  await c.query(`DROP DATABASE IF EXISTS "${testName}"`);
  await c.query(`CREATE DATABASE "${testName}"`);
  await c.end();

  const env = { ...process.env, PGPASSWORD: decodeURIComponent(live.password) };
  const conn = ['-h', live.hostname, '-p', live.port || '5432', '-U', decodeURIComponent(live.username)];
  const schemaFile = path.join(os.tmpdir(), `ksp_schema_${Date.now()}.sql`);

  const dump = spawnSync(path.join(PG_BIN, 'pg_dump'), [
    ...conn, '--schema-only', '--no-owner', '--no-privileges', '-f', schemaFile, live.pathname.replace(/^\//, ''),
  ], { env, encoding: 'utf8' });
  if (dump.status !== 0) throw new Error(`pg_dump failed: ${dump.stderr}`);

  const load = spawnSync(path.join(PG_BIN, 'psql'), [
    ...conn, '-q', '-v', 'ON_ERROR_STOP=1', '-d', testName, '-f', schemaFile,
  ], { env, encoding: 'utf8' });
  fs.unlinkSync(schemaFile);
  if (load.status !== 0) throw new Error(`psql load failed: ${load.stderr}`);

  const check = new Client({ connectionString: test.toString() });
  await check.connect();
  const r = await check.query(`SELECT count(*)::int AS n FROM information_schema.tables WHERE table_schema = 'public'`);
  await check.end();
  console.log(`Test database "${testName}" ready with ${r.rows[0].n} tables (schema only, no live data).`);
}

if (require.main === module) {
  main().catch((e) => { console.error(e.message || e); process.exit(1); });
}

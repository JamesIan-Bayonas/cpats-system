// Deploy just the additive clearance migration, even with unrelated changes in this checkout.
import { execFileSync } from 'node:child_process';
import { cpSync, copyFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { loadEnvConfig } from '@next/env';

loadEnvConfig(process.cwd(), true);

function setup() {
  const env = process.env;
  const url = new URL(env.DATABASE_URL || '');
  const host = env.DATABASE_HOST || '127.0.0.1';
  if (url.protocol !== 'mysql:' || !['localhost', '127.0.0.1'].includes(host)
      || url.hostname !== host || (url.port || '3306') !== (env.DATABASE_PORT || '3306')
      || url.pathname !== '/' + (env.DATABASE_NAME || 'cpats_db')) {
    throw new Error('The local application database and migration target must match.');
  }

  const migration = '20261214100000_clearance_reads';
  const dir = mkdtempSync(resolve('.clearance-setup-'));
  const cli = resolve('node_modules/prisma/build/index.js');
  try {
    cpSync(resolve('prisma/migrations', migration), resolve(dir, 'migrations', migration), { recursive: true });
    copyFileSync('prisma/migrations/migration_lock.toml', resolve(dir, 'migrations/migration_lock.toml'));
    copyFileSync('prisma/schema.prisma', resolve(dir, 'schema.prisma'));
    const config = resolve(dir, 'prisma.config.ts');
    writeFileSync(config, "import { defineConfig } from 'prisma/config'; export default defineConfig({ schema: './schema.prisma', migrations: { path: './migrations' }, datasource: { url: process.env.DATABASE_URL! } });");
    execFileSync(process.execPath, [cli, 'migrate', 'deploy', '--config', config], { stdio: 'inherit' });
    execFileSync(process.execPath, [cli, 'db', 'execute', '--stdin', '--config', config], {
      input: 'SELECT userId, requestId, version, viewedAt FROM ClearanceRead LIMIT 0;',
      stdio: ['pipe', 'inherit', 'inherit'],
    });
    console.log('ClearanceRead is available. Refresh Financial Clearance.');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

try {
  setup();
} catch (error) {
  if (error instanceof Error && !('status' in error)) console.error(error.message);
  console.error('Setup did not finish. Check the MySQL connection and the Prisma message above before retrying.');
  process.exitCode = 1;
}

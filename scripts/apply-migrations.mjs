#!/usr/bin/env node
/**
 * Apply selected SQL migrations to the linked Supabase Postgres.
 *
 * Usage:
 *   DATABASE_URL='postgresql://postgres:PASSWORD@db.PROJECT_REF.supabase.co:5432/postgres' node scripts/apply-migrations.mjs
 *   # or
 *   SUPABASE_DB_PASSWORD='...' node scripts/apply-migrations.mjs
 *   # or (Management API)
 *   SUPABASE_ACCESS_TOKEN='sbp_...' SUPABASE_PROJECT_REF='...' node scripts/apply-migrations.mjs
 *
 * Defaults to migrations 026–028 (roadmap). Pass names to override:
 *   node scripts/apply-migrations.mjs 026 027 028
 */
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = join(__dirname, '..');
const migrationsDir = join(root, 'supabase', 'migrations');

function loadEnvFile() {
  const envPath = join(root, '.env');
  if (!existsSync(envPath)) return;
  for (const line of readFileSync(envPath, 'utf8').split('\n')) {
    const match = line.match(/^([^#=]+)=(.*)$/);
    if (!match) continue;
    const key = match[1].trim();
    const value = match[2].trim();
    if (!(key in process.env)) process.env[key] = value;
  }
}

loadEnvFile();

const wanted = process.argv.slice(2);
const files = readdirSync(migrationsDir)
  .filter((name) => name.endsWith('.sql'))
  .sort()
  .filter((name) => {
    if (!wanted.length) {
      return /^(026|027|028)_/.test(name);
    }
    return wanted.some((token) => name.startsWith(token) || name.includes(token));
  });

if (!files.length) {
  console.error('No migration files matched.');
  process.exit(1);
}

function buildDatabaseUrl() {
  if (process.env.DATABASE_URL?.trim()) return process.env.DATABASE_URL.trim();
  const password = process.env.SUPABASE_DB_PASSWORD?.trim() || process.env.POSTGRES_PASSWORD?.trim();
  const ref = process.env.SUPABASE_PROJECT_REF?.trim() || 'tmjpfltkehhtyyddzrrd';
  if (!password) return null;
  const encoded = encodeURIComponent(password);
  return `postgresql://postgres.${ref}:${encoded}@aws-0-eu-central-1.pooler.supabase.com:6543/postgres`;
}

async function execViaPg(sql, label) {
  const { default: pg } = await import('pg');
  const url = buildDatabaseUrl();
  if (!url) throw new Error('NO_DATABASE_URL');
  const client = new pg.Client({
    connectionString: url,
    ssl: { rejectUnauthorized: false },
  });
  await client.connect();
  try {
    console.log(`→ ${label} (pg)`);
    await client.query(sql);
    console.log(`✓ ${label}`);
  } finally {
    await client.end();
  }
}

async function execViaManagementApi(sql, label) {
  const token = process.env.SUPABASE_ACCESS_TOKEN?.trim();
  const ref = process.env.SUPABASE_PROJECT_REF?.trim();
  if (!token || !ref) throw new Error('NO_ACCESS_TOKEN');
  console.log(`→ ${label} (management api)`);
  const response = await fetch(`https://api.supabase.com/v1/projects/${ref}/database/query`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ query: sql }),
  });
  const text = await response.text();
  if (!response.ok) {
    throw new Error(`Management API ${response.status}: ${text.slice(0, 500)}`);
  }
  console.log(`✓ ${label}`);
}

async function verify() {
  const { createClient } = await import('@supabase/supabase-js');
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) {
    console.log('Skip verify (missing service role env).');
    return;
  }
  const sb = createClient(url, key, { auth: { persistSession: false } });
  const checks = [
    ['ops_cohorts.registration_open', () => sb.from('ops_cohorts').select('id,registration_open').limit(1)],
    ['ops_cohort_members', () => sb.from('ops_cohort_members').select('id').limit(1)],
    ['ops_teams.required_count', () => sb.from('ops_teams').select('id,required_count,backup_count').limit(1)],
    ['ops_team_members.assignment_role', () => sb.from('ops_team_members').select('id,assignment_role').limit(1)],
    ['ops_forms.required_for_portal', () => sb.from('ops_forms').select('id,required_for_portal').limit(1)],
    ['ops_checkin_locations', () => sb.from('ops_checkin_locations').select('id').limit(1)],
    ['ops_shift_hours', () => sb.from('ops_shift_hours').select('id').limit(1)],
    ['ops_shift_notes', () => sb.from('ops_shift_notes').select('id').limit(1)],
    ['ops_broadcasts', () => sb.from('ops_broadcasts').select('id').limit(1)],
  ];
  console.log('\nVerification:');
  for (const [name, fn] of checks) {
    const { error } = await fn();
    console.log(`  ${error ? '✗' : '✓'} ${name}${error ? ` — ${error.message}` : ''}`);
  }
}

async function main() {
  console.log('Migrations to apply:');
  for (const file of files) console.log(`  - ${file}`);

  const canPg = Boolean(buildDatabaseUrl());
  const canApi = Boolean(process.env.SUPABASE_ACCESS_TOKEN?.trim() && process.env.SUPABASE_PROJECT_REF?.trim());

  if (!canPg && !canApi) {
    console.error(`
Missing credentials.

Provide one of:
  1) DATABASE_URL=postgresql://postgres:YOUR_DB_PASSWORD@db.PROJECT_REF.supabase.co:5432/postgres
  2) SUPABASE_DB_PASSWORD=... (from Supabase → Project Settings → Database)
  3) SUPABASE_ACCESS_TOKEN=sbp_... (https://supabase.com/dashboard/account/tokens)

Then re-run:
  node scripts/apply-migrations.mjs
`);
    process.exit(2);
  }

  for (const file of files) {
    const sql = readFileSync(join(migrationsDir, file), 'utf8');
    if (canPg) {
      try {
        await execViaPg(sql, file);
        continue;
      } catch (error) {
        if (error.message === 'NO_DATABASE_URL') throw error;
        console.warn(`pg failed for ${file}: ${error.message}`);
        if (!canApi) throw error;
      }
    }
    await execViaManagementApi(sql, file);
  }

  await verify();
  console.log('\nDone.');
}

main().catch((error) => {
  console.error('\nFailed:', error.message || error);
  process.exit(1);
});

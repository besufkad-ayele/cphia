import { createHash } from 'node:crypto';
import { NextResponse } from 'next/server';
import { getSupabaseAdmin } from './supabase/server';

const counters = new Map<string, { count: number; expires: number }>();
const windowMs = 60_000;

export function reserveLogin(key: string, now = Date.now()) {
  let row = counters.get(key);
  if (!row || row.expires <= now) {
    if (counters.size >= 10000) {
      for (const [k, v] of counters) if (v.expires <= now) counters.delete(k);
      if (counters.size >= 10000) return 60;
    }
    row = { count: 0, expires: now + windowMs };
    counters.set(key, row);
  }
  return ++row.count > 10 ? Math.ceil((row.expires - now) / 1000) : 0;
}

export async function loginLimit(scope: 'portal' | 'admin', identity: string) {
  const key = createHash('sha256')
    .update(scope + '\0' + identity.trim().toLowerCase())
    .digest('hex');
  let seconds = reserveLogin(key);
  if (!seconds && process.env.LOGIN_LIMIT_STORE === 'database') {
    const { data, error } = await getSupabaseAdmin().rpc('reserve_login', { p_key: key });
    if (error || !Number.isInteger(data)) throw Error('Sign-in counter unavailable');
    seconds = data;
  }
  if (seconds)
    return NextResponse.json(
      { error: 'TOO_MANY_ATTEMPTS', message: 'Too many attempts. Try again in ' + seconds + ' seconds.' },
      { status: 429, headers: { 'Retry-After': String(seconds), 'Cache-Control': 'no-store' } },
    );
}

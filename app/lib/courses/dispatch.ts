import { getSupabaseAdmin } from '@/app/lib/supabase/server';
import { withTracking } from '@/app/lib/tracking/persistence';
import webpush from 'web-push';
import { trainingNotices, type Enrollment, type Course } from './model';

let running = false;
export async function dispatch() {
  const env = process.env;
  if (running || env.COURSE_NOTIFICATIONS !== 'live' || env.TRACKING_MODE === 'sample') return;
  running = true;
  try {
    const db = getSupabaseAdmin();
    // Everyone with a registered phone gets push by default; a saved choice overrides that.
    const saved = new Map<string, { learner: string; email: boolean; push: boolean }>();
    for (let i = 0; ; i += 1000) {
      const { data, error } = await db.from('training_delivery').select('*').order('learner').range(i, i + 999);
      if (error) throw error;
      for (const row of data ?? []) saved.set(row.learner, row);
      if (!data || data.length < 1000) break;
    }
    const phones: string[] = [];
    if (env.TRACKING_MODE === 'live')
      for (let i = 0; ; i += 1000) {
        const { data, error } = await db
          .from('tracking_entries')
          .select('key')
          .eq('kind', 'push')
          .order('key')
          .range(i, i + 999);
        if (error) throw error;
        phones.push(...(data ?? []).map((r) => r.key as string));
        if (!data || data.length < 1000) break;
      }
    const everyone = [...new Set([...saved.keys(), ...phones])].sort();
    for (let i = 0; i < everyone.length; i += 200) {
      const prefs = everyone
        .slice(i, i + 200)
        .map((learner) => saved.get(learner) ?? { learner, email: false, push: true })
        .filter((p) => p.push || p.email);
      for (const pref of prefs) {
        const person = pref.learner as string;
        const admin = person.startsWith('a:');
        const { data: account } = await db
          .from(admin ? 'admins' : 'registrations')
          .select('email')
          .eq('id', person.slice(2))
          .eq(admin ? 'status' : 'review_status', admin ? 'active' : 'approved')
          .maybeSingle();
        if (!account) continue;
        const sub =
          pref.push &&
          env.TRACKING_MODE === 'live' &&
          (await withTracking({ view: 'device', key: person }, (store) =>
            store.get<webpush.PushSubscription>('push', person),
          ));
        const path = admin ? '/admin/courses' : '/portal/courses';
        const { data: rows, error } = await db
          .from('training_enrollments')
          .select('*,training_courses(*)')
          .eq('learner', person)
          .is('completed_at', null);
        if (error) throw error;
        for (const r of rows as (Enrollment & { training_courses: Course })[]) {
          for (const alert of trainingNotices(r.training_courses, r, Date.now())) {
            async function once(channel: string, send: () => Promise<void>) {
              const id = channel + '-' + alert.key;
              const claim = await db.from('training_dispatch').insert({ id });
              if (claim.error) {
                if (claim.error.code === '23505') return;
                throw claim.error;
              }
              try {
                await send();
              } catch {
                await db.from('training_dispatch').delete().eq('id', id);
                console.error('Training delivery failed', channel);
              }
            }
            if (pref.email && account.email && env.EMAIL_FROM && env.RESEND_API_KEY)
              await once('email', async () => {
                const response = await fetch('https://api.resend.com/emails', {
                  method: 'POST',
                  headers: {
                    Authorization: 'Bearer ' + env.RESEND_API_KEY,
                    'Content-Type': 'application/json',
                    'Idempotency-Key': 'training-' + alert.key,
                  },
                  signal: AbortSignal.timeout(10000),
                  body: JSON.stringify({
                    from: env.EMAIL_FROM,
                    to: [account.email],
                    subject: 'Ethiopia Volunteers training reminder',
                    text: alert.text + '\nOpen Courses in your Ethiopia Volunteers account.',
                  }),
                });
                if (!response.ok) throw Error('Delivery failed');
              });
            if (sub && env.TRACKING_VAPID_PUBLIC && env.TRACKING_VAPID_PRIVATE && env.TRACKING_VAPID_SUBJECT)
              await once('push', async () => {
                await webpush.sendNotification(
                  sub,
                  JSON.stringify({ text: alert.text, path, course: true }),
                  {
                    TTL: 900,
                    timeout: 7500,
                    vapidDetails: {
                      publicKey: env.TRACKING_VAPID_PUBLIC!,
                      privateKey: env.TRACKING_VAPID_PRIVATE!,
                      subject: env.TRACKING_VAPID_SUBJECT!,
                    },
                  },
                );
              });
          }
        }
      }
    }
  } finally {
    running = false;
  }
}

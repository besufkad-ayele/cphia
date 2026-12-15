import { clock, phase, type Row } from '@/app/lib/tracking/model';
import { useState, useEffect, type ReactNode } from 'react';

export function TeamAlert({
  alerts,
  assistance,
  onReview,
}: {
  alerts: number;
  assistance: number;
  onReview?: () => void;
}) {
  if (!alerts && !assistance) return null;
  const content = (
    <>
      <b>Team follow-up</b>
      <span>
        {[alerts && alerts + ' escalated', assistance && assistance + ' in-person requested']
          .filter(Boolean)
          .join(' · ')}
      </span>
      <span className="underline">Review checks →</span>
    </>
  );
  const style =
    'flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-400/30 bg-amber-400/10 p-3 text-sm text-amber-200';
  return (
    <div role="alert">
      {onReview ? (
        <button className={style + ' team-alert w-full cursor-pointer'} onClick={onReview}>
          {content}
        </button>
      ) : (
        <a className={style} href="/admin/floor?tab=checks">
          {content}
        </a>
      )}
    </div>
  );
}
export function CheckCard({
  r,
  now,
  retention,
  agreed,
  agree,
  submit,
  assist,
  busy,
  locating,
  children,
  background = false,
  active = false,
  simulate = false,
}: {
  r: Row;
  now: number;
  retention: number;
  agreed: boolean;
  agree: (v: boolean) => void;
  submit: () => void;
  assist: () => void;
  busy: boolean;
  locating?: boolean;
  children?: ReactNode;
  background?: boolean;
  active?: boolean;
  simulate?: boolean;
}) {
  const [am, toggle] = useState(false);
  const [reading, tick] = useState({ base: now, delta: 0 });
  const elapsed = reading.base === now ? reading.delta : 0;
  useEffect(() => {
    if (simulate || !r.pending) return;
    const start = Date.now();
    const timer = setInterval(() => tick({ base: now, delta: Date.now() - start }), 1000);
    return () => clearInterval(timer);
  }, [now, simulate, r.pending?.id]);
  const t = (en: string, amh: string) => (am ? amh : en);
  const c = r.pending,
    time = now + elapsed;
  const level = c ? phase(c, time) : 0;
  const stage = am
    ? ['የአካባቢ ማረጋገጫ', 'የመጀመሪያ ማስታወሻ', 'የመጨረሻ ማስታወሻ', 'የማረጋገጫ ጊዜው አልፏል', 'ለግምገማ ተልኳል']
    : ['Location check', 'First reminder', 'Final reminder', 'Missed check', 'Escalated check'];
  const remaining = c ? Math.max(0, Math.ceil((c.flag - time) / 1000)) : 0;
  const confirmed = ['Inside', 'Verified in person', 'No boundary'].includes(r.status);
  const status: Record<string, string> = {
    Inside: 'በተመደበው ቦታ ውስጥ',
    Outside: 'ከተመደበው ቦታ ውጭ',
    'No boundary': 'ወሰን አልተወሰነም',
    'Verified in person': 'በአካል ተረጋግጧል',
    Break: 'እረፍት',
    Withdrawn: 'ፈቃድ ተሰርዟል',
    Uncertain: 'ያልተረጋገጠ',
    Unavailable: 'አይገኝም',
  };
  return (
    <section className="check-card" lang={am ? 'am' : 'en'}>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-300">
        <span>
          {am ? { Volunteer: 'በጎ ፈቃደኛ', Supervisor: 'ተቆጣጣሪ', 'Zone captain': 'የዞን መሪ' }[r.role] : r.role} ·{' '}
          {r.space}
        </span>
        <button type="button" onClick={() => toggle(!am)}>
          {am ? 'English' : 'አማርኛ'}
        </button>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3
          aria-live="polite"
          className={'text-lg font-semibold ' + (!c && confirmed ? 'text-emerald-300' : '')}
        >
          {c
            ? stage[level]
            : confirmed
              ? t('✓ Location confirmed', '✓ አካባቢዎ ተረጋግጧል')
              : am
                ? status[r.status] || r.status
                : r.status}
        </h3>
        <span className={active ? 'text-emerald-300' : 'text-xs text-zinc-400'}>
          {background ? t('● Background sharing enabled', '● የጀርባ ማጋራት ነቅቷል') : active
            ? t('● Sharing while visible', '● ገጹ ክፍት ሲሆን ይጋራል')
            : t('Live sharing off', 'ቀጥታ ማጋራት ጠፍቷል')}
        </span>
      </div>
      {c ? (
        <>
          <p className="text-sm text-zinc-300">
            {c.kind === 'Manual'
              ? t('On-demand request', 'የአሁን ጥያቄ')
              : c.kind === 'Initial'
                ? t('Shift check-in', 'የፈረቃ መግቢያ')
                : t('Scheduled check', 'መደበኛ ማረጋገጫ')}{' '}
            · {clock(c.due)} EAT
          </p>
          {remaining > 0 && level < 3 ? (
            <div className="grid gap-2 text-amber-200">
              <div className="flex justify-between gap-2">
                <b className="tabular-nums">
                  {Math.floor(remaining / 60)}:{String(remaining % 60).padStart(2, '0')} {t('left', 'ቀርቷል')}
                </b>
                <span>
                  {t('Respond by', 'የመጨረሻ ጊዜ')} {clock(c.flag)} EAT
                </span>
              </div>
              <progress
                aria-label={t('Time remaining', 'የቀረ ጊዜ')}
                className="h-2 w-full accent-amber-300"
                value={remaining}
                max={(c.flag - c.due) / 1000}
              />
            </div>
          ) : (
            <p className="text-rose-300">
              {level === 3
                ? t('Missed · Escalates at ', 'ጊዜው አልፏል · ለግምገማ የሚላክበት ሰዓት ') + clock(c.escalate)
                : t('Sent for review. You can still respond.', 'ለግምገማ ተልኳል። አሁንም መልስ መስጠት ይችላሉ።')}
            </p>
          )}
          {c.inPerson ? (
            <p role="status" className="text-amber-200">
              {t(
                'In-person check requested. Contact your lead to arrange it. This check is still open.',
                'በአካል እንዲረጋገጥ ጠይቀዋል። የቡድን መሪዎን ያነጋግሩ። ጥያቄው ገና ክፍት ነው።',
              )}
            </p>
          ) : ['Uncertain', 'Denied', 'Unavailable'].includes(c.result) ? (
            <p>
              {t(
                'GPS unavailable or imprecise. Check permissions, retry or ask for help.',
                'የጂፒኤስ መረጃ አልተገኘም ወይም ትክክለኛ አይደለም። ፈቃዱን ያረጋግጡ፣ እንደገና ይሞክሩ ወይም እርዳታ ይጠይቁ።',
              )}
            </p>
          ) : null}
          <p className="text-xs leading-5 text-zinc-300">
            {t(
              'Authorized admins and assigned leads can see your last position during duty. Retention',
              'ፈቃድ ያላቸው አስተዳዳሪዎችና የቡድን መሪዎች በፈረቃዎ የመጨረሻ ቦታዎን ማየት ይችላሉ። መረጃው የሚቆይበት ጊዜ',
            )}{' '}
            · {retention} {t('days', 'ቀናት')}
          </p>
          <label className="flex items-center gap-2">
            <input
              type="checkbox"
              className="size-4 shrink-0 accent-amber-300"
              checked={agreed}
              disabled={busy || locating}
              onChange={(e) => agree(e.target.checked)}
            />
            {t(
              'I agree to share my location once for this check.',
              'ለዚህ ማረጋገጫ ብቻ ቦታዬን ለአንድ ጊዜ ለማጋራት ተስማምቻለሁ።',
            )}
          </label>
          <button
            className="check-share min-h-12 w-full"
            disabled={busy || locating || !agreed}
            onClick={submit}
          >
            {locating ? t('Getting position…', 'ቦታዎን በመፈለግ ላይ…') : t('Share my location', 'ቦታዬን አጋራ')}
          </button>
          {!c.inPerson && (
            <button disabled={busy || locating} onClick={assist}>
              {t('I need help · In-person check', 'እርዳታ እፈልጋለሁ · በአካል ይረጋገጥ')}
            </button>
          )}
        </>
      ) : (
        <p>
          {confirmed && (am ? status[r.status] : r.status)}{' '}
          {r.next && t('Next check at ', 'ቀጣዩ ማረጋገጫ ') + clock(r.next) + ' EAT'}
        </p>
      )}
      <small>
        {t('Shift ends', 'ፈረቃው የሚያበቃበት ሰዓት')} {clock(r.end)} EAT
      </small>
      {children}
    </section>
  );
}

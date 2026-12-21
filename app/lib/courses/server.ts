import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { getSupabaseAdmin } from '@/app/lib/supabase/server';
import { requireFeature, isMissingTable } from '@/app/lib/admin/guard';
import { hasCapability } from '@/app/lib/admin/permissions';
import { assignmentIndex, assignments } from '../admin/leadership';
import { isTeamScopedLead } from '@/app/lib/admin/team-scope';
import { verifyPortalSession, portalUnauthorized } from '@/app/lib/portal/session';
import {
  point,
  hasAudience,
  standings,
  nextEdition,
  scheduleChange,
  reschedule,
  mediaTypes,
  prerequisitesMet,
  learningPath,
  certificateChange,
  advance,
  curriculum,
  publishError,
  online,
  type Course,
  type Enrollment,
  type Person,
  type Workspace,
  isOverdue,
  overdueGroups,
} from './model';

const uuid = z.string().uuid();
const command = z.object({
  ranked: z.boolean().optional(),
  email: z.boolean().optional(),
  push: z.boolean().optional(),
  skips: z.number().int().min(0).max(100000).optional(),
  schedule: scheduleChange.optional(),
  method: z.literal('QR').optional(),
  fix: point.extend({ accuracy: z.number().min(0).max(5000) }).optional(),
  mime: z.string().max(50).optional(),
  action: z.enum([
    'version',
    'rank',
    'schedule',
    'gps',
    'delivery',
    'upload',
    'begin',
    'grade',
    'book',
    'arrive',
    'depart',
    'revoke',
    'reissue',
    'save',
    'publish',
    'archive',
    'policy',
    'assign',
    'remind',
    'attend',
    'quiz',
    'accept',
    'finish',
    'position',
    'nudge',
  ]),
  id: uuid.optional(),
  revision: z.number().int().positive().optional(),
  event: uuid.optional(),
  content: curriculum.optional(),
  block: z.boolean().optional(),
  learners: z.array(z.string().max(40)).min(1).max(25000).optional(),
  lesson: uuid.optional(),
  ranges: z
    .array(z.tuple([z.number().min(0).max(1), z.number().min(0).max(1)]))
    .max(512)
    .optional(),
  position: z.number().min(0).max(86400).optional(),
  duration: z.number().positive().max(86400).optional(),
  played: z.number().min(0).max(86400).optional(),
  batch: z.number().int().min(0).max(50).optional(),
  reason: z.string().trim().max(500).optional(),
  answers: z
    .array(z.union([z.number().int().min(0).max(5), z.string().trim().min(1).max(2000)]))
    .max(50)
    .optional(),
});
type Input = z.infer<typeof command>;
type Access = Pick<Workspace, 'manage' | 'author' | 'monitor' | 'mark' | 'me' | 'name' | 'assign'> & {
  scope: string[] | null;
  assigned?: Set<string>;
  captain: boolean;
};
function fail(message = 'This action is not available to your account.', status = 403) {
  return NextResponse.json({ message }, { status });
}
function check<T>(result: { data: T; error: unknown }) {
  if (result.error) throw result.error;
  return result.data;
}
async function pages<T>(build: (offset: number) => PromiseLike<{ data: unknown[] | null; error: unknown }>) {
  const rows: T[] = [];
  for (;;) {
    const batch = check(await build(rows.length)) as T[];
    rows.push(...batch);
    if (batch.length < 500) return rows;
  }
}
async function directory(a: Access, event?: string) {
  if (!a.manage && !a.monitor && !a.mark) return [];
  const db = getSupabaseAdmin();
  // Leads read only the people in their own teams instead of every event's directory.
  if (!a.manage && !a.scope?.length) return [];
  const people = await pages<Person>((i) => {
    let q = db.from('training_directory').select('*');
    if (event) q = q.eq('cohort_id', event);
    if (!a.manage) q = q.overlaps('teams', a.scope!);
    return q
      .order('cohort_id')
      .order('learner')
      .range(i, i + 499);
  });
  if (a.manage) return people;
  return people
    .filter(
      (p) =>
        (p.role === 'Volunteer' || (!a.captain && p.role === 'Zone captain')) &&
        p.teams.some((id) => a.assigned?.has(id + ':' + p.learner)),
    )
    .map((p) => ({ ...p, teams: p.teams.filter((id) => a.assigned?.has(id + ':' + p.learner)) }));
}
async function workspace(a: Access) {
  const db = getSupabaseAdmin();
  const report = a.manage || a.monitor || a.mark;
  const [people, all, catalog, events, teams] = await Promise.all([
    directory(a),
    a.manage
      ? pages<Enrollment>((i) =>
          db
            .from('training_enrollments')
            .select('id,course_id,learner,revision,progress,assigned_at,reminded_at,completed_at,certificate')
            .order('id')
            .range(i, i + 499),
        )
      : Promise.resolve([] as Enrollment[]),
    report || a.author
      ? pages<Course>((i) =>
          db
            .from('training_courses')
            .select('*')
            .order('created_at', { ascending: false })
            .order('id')
            .range(i, i + 499),
        )
      : ([] as Course[]),
    a.author || report ? db.from('ops_cohorts').select('id,code,block_untrained').order('code') : null,
    report || a.author
      ? db.from('ops_teams').select('id,name,cohort_id').eq('status', 'active').order('name')
      : null,
  ]);
  if (!a.manage) {
    // Their own records plus those of the people they lead, read in small groups.
    const learners = [...new Set([a.me, ...people.map((p) => p.learner)])];
    for (let i = 0; i < learners.length; i += 150) {
      all.push(
        ...(await pages<Enrollment>((offset) =>
          db
            .from('training_enrollments')
            .select('id,course_id,learner,revision,progress,assigned_at,reminded_at,completed_at,certificate')
            .in('learner', learners.slice(i, i + 150))
            .order('id')
            .range(offset, offset + 499),
        )),
      );
    }
  }
  if (!report && !a.author) {
    const ids = all.map((r) => r.course_id);
    for (let i = 0; i < ids.length; i += 100) {
      const batch = check(
        await db
          .from('training_courses')
          .select('*')
          .in('id', ids.slice(i, i + 100)),
      );
      catalog.push(...((batch ?? []) as Course[]));
    }
  }
  const roster = new Set(people.map((p) => p.cohort_id + p.learner));
  const coursesById = new Map(catalog.map((c) => [c.id, c]));
  const rows = all.filter(
    (r) => r.learner === a.me || a.manage || roster.has(coursesById.get(r.course_id)?.cohort_id + r.learner),
  );
  const visible = new Set(rows.map((r) => r.course_id));
  const personal = new Set(rows.filter((r) => r.learner === a.me).map((r) => r.course_id));
  // A supervisor who may assign sees every published course in the events they lead in.
  const leadEvents = new Set(
    (teams ? (check(teams) ?? []) : []).filter((t) => a.scope?.includes(t.id)).map((t) => t.cohort_id),
  );
  const courses = catalog
    .filter(
      (c) =>
        a.manage ||
        (a.author && c.author === a.me.slice(2)) ||
        visible.has(c.id) ||
        (a.assign && c.status === 'published' && leadEvents.has(c.cohort_id)),
    )
    .map((c) => {
      if (a.manage) return c;
      if (a.author && c.author === a.me.slice(2) && c.status === 'draft')
        return { ...c, content: { ...c.content, audience: undefined } };
      return {
        ...c,
        author: a.author && c.author === a.me.slice(2) ? c.author : null,
        content: {
          ...c.content,
          audience: undefined,
          lessons:
            personal.has(c.id) && prerequisitesMet(c.content, rows, a.me)
              ? c.content.lessons
              : c.content.lessons.map((l) => ({ ...l, text: '', url: '', file: undefined })),
          quiz: c.content.quiz.map((q, i) => {
            const own = rows.find((r) => r.course_id === c.id && r.learner === a.me)?.progress;
            const seen = own?.attempts.some((t) => !t.pending && !t.expired && t.questions?.includes(i));
            const show = seen || own?.exam?.questions.includes(i);
            return {
              ...q,
              question: show ? q.question : '',
              options: show ? q.options : [],
              answer: -1,
              explanation: seen ? q.explanation : undefined,
            };
          }),
        },
      };
    });
  const spaces = (teams ? (check(teams) ?? []) : []).filter((t) => a.manage || a.scope?.includes(t.id));
  const cohorts = (events ? (check(events) ?? []) : []).filter(
    (e) => a.manage || spaces.some((t) => t.cohort_id === e.id),
  );
  const delivery =
    process.env.COURSE_NOTIFICATIONS === 'live'
      ? // Push is on unless the learner turned it off; email stays opt-in.
        (check(await db.from('training_delivery').select('email,push').eq('learner', a.me).maybeSingle()) ?? {
          email: false,
          push: true,
        })
      : undefined;
  const boards: NonNullable<Workspace['boards']> = {};
  for (const item of courses) {
    if (
      !item.content.leaderboard ||
      !rows.some((r) => r.course_id === item.id && r.learner === a.me && r.progress.ranked)
    )
      continue;
    // Everyone except managers ranks against the whole course, not only the rows they can see.
    const pool = a.manage
      ? all
      : await pages<Enrollment>((offset) =>
          db
            .from('training_enrollments')
            .select('learner,course_id,progress,completed_at')
            .eq('course_id', item.id)
            .eq('progress->>ranked', 'true')
            .order('id')
            .range(offset, offset + 499),
        );
    boards[item.id] = standings(item, pool, a.me);
  }
  const result: Workspace = {
    boards,
    captain: a.captain,
    assign: a.assign,
    delivery,
    me: a.me,
    name: a.name,
    manage: a.manage,
    author: a.author,
    monitor: a.monitor,
    mark: a.mark,
    rows: a.manage
      ? rows
      : rows.map((r) =>
          r.learner === a.me
            ? r
            : {
                ...r,
                progress: {
                  ...r.progress,
                  exam: undefined,
                  attempts: r.progress.attempts.map(({ at, score, pending, expired, seconds }) => ({
                    at,
                    score,
                    pending,
                    expired,
                    seconds,
                  })),
                },
              },
        ),
    people,
    courses,
    events: cohorts,
    teams: spaces,
  };
  return NextResponse.json(result, { headers: { 'Cache-Control': 'private, no-store' } });
}
async function unlocked(course: Course, learner: string) {
  const ids = course.content.prerequisites;
  if (!ids?.length) return true;
  const rows = check(
    await getSupabaseAdmin()
      .from('training_enrollments')
      .select('course_id,completed_at,learner')
      .eq('learner', learner)
      .in('course_id', ids),
  );
  return prerequisitesMet(course.content, rows as Enrollment[], learner);
}
async function mutate(a: Access, b: Input) {
  const db = getSupabaseAdmin();
  const who = a.me.slice(2);
  const now = new Date().toISOString();
  const ok = NextResponse.json({ ok: true });
  const conflict = () => fail('This record changed. Refresh the page and try again.', 409);
  if (b.action === 'delivery') {
    if (process.env.COURSE_NOTIFICATIONS !== 'live' || b.email === undefined || b.push === undefined)
      return fail();
    if (b.email && (!process.env.RESEND_API_KEY || !process.env.EMAIL_FROM))
      return fail('Email delivery is not configured.', 400);
    if (b.push && (!process.env.TRACKING_VAPID_PUBLIC || process.env.TRACKING_MODE !== 'live'))
      return fail('Push delivery is not configured.', 400);
    check(await db.from('training_delivery').upsert({ learner: a.me, email: b.email, push: b.push }));
    return ok;
  }
  if (b.action === 'upload') {
    if (!a.author || !b.mime) return fail();
    const ext = Object.values(mediaTypes)
      .flatMap((m) => Object.entries(m))
      .find(([mime]) => mime === b.mime)?.[1];
    if (!ext) return fail('Unsupported file type.', 400);
    const file = who + '/' + crypto.randomUUID() + '.' + ext;
    const intent = check(await db.storage.from('course-media').createSignedUploadUrl(file));
    return NextResponse.json({ file, url: intent?.signedUrl });
  }
  if (b.action === 'policy') {
    if (!a.manage || !b.event || b.block === undefined) return fail();
    check(
      await db
        .from('ops_cohorts')
        .update({ block_untrained: b.block })
        .eq('id', b.event)
        .select('id')
        .single(),
    );
    return ok;
  }
  if (b.action === 'save') {
    if (!a.author || !b.event || !b.content) return fail();
    if (!a.manage && b.content.audience) return fail();
    if (!hasAudience(b.content.audience)) delete b.content.audience;
    if (b.content.audience) {
      const target = b.content.audience;
      if (target.individuals.length) {
        const ids = new Set((await directory(a, b.event)).map((p) => p.learner));
        if (target.individuals.some((id) => !ids.has(id)))
          return fail('Select people from this event only.', 400);
      }
      if (target.teams.length) {
        const teams = new Set(
          (
            await pages<{ id: string }>((i) =>
              db
                .from('ops_teams')
                .select('id')
                .eq('cohort_id', b.event!)
                .eq('status', 'active')
                .order('id')
                .range(i, i + 499),
            )
          ).map((t) => t.id),
        );
        if (target.teams.some((id) => !teams.has(id)))
          return fail('Select active teams from this event only.', 400);
      }
    }
    if (!a.manage) {
      const teams = check(await db.from('ops_teams').select('id').eq('cohort_id', b.event));
      if (!teams?.some((t) => a.scope?.includes(t.id))) return fail();
    }
    for (const lesson of b.content.lessons) {
      if (!lesson.file) continue;
      if (!a.manage && !lesson.file.startsWith(who + '/')) return fail();
      if (!Object.values(mediaTypes[lesson.kind] || {}).includes(lesson.file.split('.').pop()!))
        return fail('File type does not match lesson.', 400);
    }
    // Only the version action can set lineage. Draft editors cannot move an edition between events.
    delete b.content.edition;
    if (b.id) {
      const original = check(
        await db.from('training_courses').select('*').eq('id', b.id).maybeSingle(),
      ) as Course | null;
      if (!original || original.status !== 'draft' || original.revision !== b.revision) return conflict();
      if (!a.manage && original.author !== who) return fail();
      if (!a.manage && original.content.audience) {
        if (original.cohort_id !== b.event) return fail();
        b.content.audience = original.content.audience;
      }
      if (original.content.edition) {
        if (original.cohort_id !== b.event) return fail('Versions stay in their original event.', 400);
        b.content.edition = original.content.edition;
      }
    }
    const changes = { cohort_id: b.event, content: b.content };
    if (!b.id) {
      const created = check(
        await db
          .from('training_courses')
          .insert({ ...changes, author: who })
          .select('id')
          .single(),
      );
      return NextResponse.json(created);
    }
    if (!b.revision) return conflict();
    let q = db
      .from('training_courses')
      .update({ ...changes, revision: b.revision + 1 })
      .eq('status', 'draft')
      .eq('id', b.id)
      .eq('revision', b.revision);
    if (!a.manage) q = q.eq('author', who);
    return check(await q.select('id').maybeSingle()) ? ok : conflict();
  }
  if (!b.id) return fail('Choose a course or learner.', 400);
  if (b.action === 'nudge') {
    if (!a.monitor || !b.learners) return fail();
    const course = check(
      await db.from('training_courses').select('id,cohort_id,status').eq('id', b.id).maybeSingle(),
    ) as Pick<Course, 'id' | 'cohort_id' | 'status'> | null;
    if (!course || course.status !== 'published') return fail();
    if (!a.manage) {
      const allowed = new Set((await directory(a, course.cohort_id)).map((p) => p.learner));
      if (b.learners.some((id) => !allowed.has(id))) return fail('The roster changed. Refresh and try again.', 409);
    }
    // One nudge per person every 12 hours, so a lead cannot flood a volunteer's phone.
    const since = new Date(Date.now() - 12 * 3600000).toISOString();
    let nudged = 0;
    const learners = [...new Set(b.learners)];
    for (let i = 0; i < learners.length; i += 150) {
      const done = check(
        await db
          .from('training_enrollments')
          .update({ reminded_at: now })
          .eq('course_id', course.id)
          .in('learner', learners.slice(i, i + 150))
          .is('completed_at', null)
          .or('reminded_at.is.null,reminded_at.lt.' + since)
          .select('id'),
      ) as unknown[] | null;
      nudged += done?.length ?? 0;
    }
    return NextResponse.json({ ok: true, nudged, skipped: learners.length - nudged });
  }
  if (['version', 'schedule', 'publish', 'archive', 'assign'].includes(b.action)) {
    if (!a.manage && !(b.action === 'assign' && a.assign)) return fail();
    const course = check(
      await db.from('training_courses').select('*').eq('id', b.id).maybeSingle(),
    ) as Course | null;
    if (!course || course.revision !== b.revision) return conflict();
    if (b.action === 'version') {
      const catalog = await pages<Course>((i) =>
        db
          .from('training_courses')
          .select('*')
          .eq('cohort_id', course.cohort_id)
          .order('id')
          .range(i, i + 499),
      );
      let content;
      try {
        content = nextEdition(course, catalog);
      } catch (e) {
        return fail((e as Error).message, 409);
      }
      const created = check(
        await db
          .from('training_courses')
          .insert({ cohort_id: course.cohort_id, author: who, content })
          .select('id')
          .single(),
      );
      return NextResponse.json(created);
    }
    if (b.action === 'schedule') {
      if (course.status !== 'published' || !b.schedule || b.batch === undefined) return fail();
      let content;
      try {
        content = reschedule(course.content, b.batch, b.schedule, now);
      } catch (e) {
        return fail((e as Error).message, 400);
      }
      return check(
        await db
          .from('training_courses')
          .update({ content, revision: course.revision + 1 })
          .eq('id', course.id)
          .eq('revision', course.revision)
          .eq('status', 'published')
          .select('id')
          .maybeSingle(),
      )
        ? ok
        : conflict();
    }
    let path = [course.id];
    if (course.content.prerequisites?.length || b.action === 'archive') {
      const catalog = await pages<Course>((i) =>
        db
          .from('training_courses')
          .select('*')
          .eq('cohort_id', course.cohort_id)
          .eq('status', 'published')
          .order('id')
          .range(i, i + 499),
      );
      if (b.action === 'archive') {
        if (catalog.some((t) => t.content.prerequisites?.includes(course.id)))
          return fail('Archive dependent courses first.', 409);
      } else
        try {
          path = learningPath(course, catalog);
        } catch (e) {
          return fail((e as Error).message, 400);
        }
    }
    if (b.action === 'assign') {
      if (!b.learners || course.status !== 'published') return fail();
      const allowed = new Set((await directory(a, course.cohort_id)).map((p) => p.learner));
      if (b.learners.some((id) => !allowed.has(id)))
        return fail('The roster changed. Refresh before assigning.', 409);
      const rows = [...new Set(b.learners)].flatMap((id) =>
        path.map((course_id) => ({
          course_id,
          registration_id: id.startsWith('v:') ? id.slice(2) : null,
          admin_id: id.startsWith('a:') ? id.slice(2) : null,
        })),
      );
      check(
        await db
          .from('training_enrollments')
          .upsert(rows, { onConflict: 'course_id,learner', ignoreDuplicates: true }),
      );
      return ok;
    }
    if (b.action === 'publish') {
      if (course.status !== 'draft') return conflict();
      const reason = publishError(course.content);
      if (reason) return fail(reason, 400);
      if (hasAudience(course.content.audience)) {
        const result = await db.rpc('training_publish_targeted', {
          p_course: course.id,
          p_revision: course.revision,
        });
        if (result.error?.code === 'PGRST202')
          return fail('Apply migration 032_course_audience.sql before publishing to an audience.', 503);
        return check(result) ? ok : conflict();
      }
    }
    return check(
      await db
        .from('training_courses')
        .update({ status: b.action === 'publish' ? 'published' : 'archived', revision: course.revision + 1 })
        .eq('id', course.id)
        .eq('revision', course.revision)
        .select('id')
        .maybeSingle(),
    )
      ? ok
      : conflict();
  }
  const row = check(
    await db.from('training_enrollments').select('*').eq('id', b.id).maybeSingle(),
  ) as Enrollment | null;
  if (!row) return fail();
  const course = check(
    await db
      .from('training_courses')
      .select('*')
      .eq('id', row.course_id)
      .eq('status', 'published')
      .maybeSingle(),
  ) as Course | null;
  if (!course) return fail();
  if (['reissue', 'revoke'].includes(b.action)) {
    if (!a.manage || !row.completed_at || a.me === row.learner) return fail();
    let progress;
    try {
      progress = certificateChange(row.progress, b.action, who, now, b.reason);
    } catch (e) {
      return fail((e as Error).message, 400);
    }
    return check(
      await db
        .from('training_enrollments')
        .update({
          progress,
          revision: row.revision + 1,
          ...(b.action === 'reissue' ? { certificate: crypto.randomUUID() } : {}),
        })
        .eq('id', row.id)
        .eq('revision', row.revision)
        .select('id')
        .maybeSingle(),
    )
      ? ok
      : conflict();
  }
  if (['attend', 'arrive', 'depart', 'remind', 'grade'].includes(b.action)) {
    if (
      !(b.action === 'grade' ? a.manage : b.action === 'remind' ? a.monitor : a.mark) ||
      a.me === row.learner
    )
      return fail();
    if (!a.manage && !(await directory(a, course.cohort_id)).some((p) => p.learner === row.learner))
      return fail();
    if (b.action === 'remind') {
      check(
        await db
          .from('training_enrollments')
          .update({ reminded_at: now })
          .eq('id', row.id)
          .is('completed_at', null),
      );
      return ok;
    }
  } else if (a.me !== row.learner) return fail();
  if (b.action === 'rank') {
    if (!course.content.leaderboard || b.ranked === undefined || a.me !== row.learner) return fail();
    return check(
      await db
        .from('training_enrollments')
        .update({ progress: { ...row.progress, ranked: b.ranked }, revision: row.revision + 1 })
        .eq('id', row.id)
        .eq('revision', row.revision)
        .select('id')
        .maybeSingle(),
    )
      ? ok
      : conflict();
  }
  if (row.completed_at) return ok;
  if (b.action === 'book') {
    // Fail closed on older databases without the seat allocation trigger.
    const { error } = await db.from('training_delivery').select('learner').eq('learner', a.me).maybeSingle();
    if (error) return fail('Bookings require Supabase migration 030_training_bookings.sql.', 503);
  }
  if (!(await unlocked(course, row.learner))) return fail('Complete prerequisite courses first.');
  let progress;
  try {
    progress = advance(course.content, row.progress, b, who, now);
  } catch (error) {
    return fail((error as Error).message, 400);
  }
  const complete = online(course.content, progress) && (!course.content.session || !!progress.attendance);
  const update = {
    revision: row.revision + 1,
    progress,
    ...(complete ? { certificate: crypto.randomUUID(), completed_at: now } : {}),
  };
  return check(
    await db
      .from('training_enrollments')
      .update(update)
      .eq('id', row.id)
      .eq('revision', row.revision)
      .select('id')
      .maybeSingle(),
  )
    ? ok
    : conflict();
}
/** Overdue mandatory training for the people this account leads, grouped by team and captain. */
async function followUp(a: Access) {
  if (!a.monitor) return fail();
  const db = getSupabaseAdmin();
  const [catalog, people, teams] = await Promise.all([
    pages<Course>((i) =>
      db.from('training_courses').select('*').eq('status', 'published').order('id').range(i, i + 499),
    ),
    directory(a),
    pages<{ id: string; name: string }>((i) =>
      db.from('ops_teams').select('id,name').eq('status', 'active').order('id').range(i, i + 499),
    ),
  ]);
  const now = Date.now();
  const due = catalog.filter((c) => isOverdue(c, now));
  const teamNames = new Map(teams.filter((t) => a.manage || a.scope?.includes(t.id)).map((t) => [t.id, t.name]));
  const rows: Enrollment[] = [];
  if (due.length) {
    const ids = due.map((c) => c.id);
    const mine = a.manage ? null : [...new Set(people.map((p) => p.learner))];
    for (let i = 0; i < (mine?.length ?? 1); i += 150) {
      rows.push(
        ...(await pages<Enrollment>((offset) => {
          let q = db
            .from('training_enrollments')
            .select('id,course_id,learner,completed_at,reminded_at')
            .in('course_id', ids)
            .is('completed_at', null);
          if (mine) q = q.in('learner', mine.slice(i, i + 150));
          return q.order('id').range(offset, offset + 499);
        })),
      );
    }
  }
  // Which captain each overdue volunteer reports to, from the same relation as the roster.
  const volunteers = [...new Set(rows.filter((r) => r.learner.startsWith('v:')).map((r) => r.learner.slice(2)))];
  const captains = new Map<string, string>();
  for (let i = 0; i < volunteers.length; i += 150) {
    const scope = await pages<{ team_id: string; registration_id: string; captain_name: string | null }>((offset) =>
      db
        .from('leadership_scope')
        .select('team_id,registration_id,captain_name')
        .in('registration_id', volunteers.slice(i, i + 150))
        .not('captain_id', 'is', null)
        .order('registration_id')
        .order('team_id')
        .order('admin_id')
        .range(offset, offset + 499),
    );
    for (const r of scope) if (r.captain_name) captains.set(r.team_id + ':v:' + r.registration_id, r.captain_name);
  }
  return NextResponse.json(
    { followUp: overdueGroups(due, rows, people, captains, teamNames, now) },
    { headers: { 'Cache-Control': 'private, no-store' } },
  );
}

export async function coursesRequest(request: NextRequest, desk: boolean) {
  try {
    let access: Access;
    if (desk) {
      const gate = await requireFeature(request, 'courses');
      if (!gate.ok) return gate.error;
      const s = gate.session;
      const scoped = isTeamScopedLead(s);
      const roster = scoped ? await assignments(getSupabaseAdmin(), { admin_id: s.id }) : null;
      const captain = scoped && s.roleKey.includes('captain');
      const manage = !scoped && (s.role === 'super_admin' || s.permissions.includes('courses.manage'));
      access = {
        me: 'a:' + s.id,
        name: s.fullName,
        manage,
        captain,
        assign: scoped && !captain && hasCapability(s, 'courses.monitor'),
        author: manage || (scoped && !captain && s.permissions.includes('courses.author')),
        monitor: manage || (scoped && hasCapability(s, 'courses.monitor')),
        mark: manage || (scoped && hasCapability(s, 'courses.attendance')),
        scope: roster ? [...new Set(roster.map(r => r.team_id))] : null,
        assigned: roster ? assignmentIndex(roster) : undefined,
      };
    } else {
      const s = await verifyPortalSession(request);
      if (!s) return portalUnauthorized();
      access = {
        me: 'v:' + s.registrationUuid,
        name: s.fullName,
        manage: false,
        captain: false,
        author: false,
        monitor: false,
        mark: false,
        scope: [],
      };
    }
    if (request.method === 'GET') {
      const params = request.nextUrl.searchParams;
      if (params.has('followup')) return await followUp(access);
      if (!params.has('lesson')) return await workspace(access);
      const id = uuid.safeParse(params.get('course'));
      if (!id.success) return fail();
      const db = getSupabaseAdmin();
      const course = check(
        await db.from('training_courses').select('*').eq('id', id.data).maybeSingle(),
      ) as Course | null;
      const lesson = course?.content.lessons.find((l) => l.id === params.get('lesson'));
      if (!course || !lesson?.file) return fail();
      if (!access.manage && !(access.author && course.author === access.me.slice(2))) {
        if (
          !check(
            await db
              .from('training_enrollments')
              .select('id')
              .eq('learner', access.me)
              .eq('course_id', id.data)
              .maybeSingle(),
          )
        )
          return fail();
      }
      if (!access.manage && !(await unlocked(course, access.me))) return fail();
      const download = params.has('download');
      if (download && !lesson.download) return fail();
      const signed = check(
        await db.storage.from('course-media').createSignedUrl(lesson.file, 3600, { download }),
      );
      if (!signed) return fail('Resource unavailable.', 404);
      return NextResponse.redirect(signed.signedUrl, {
        status: 307,
        headers: { 'Cache-Control': 'private, no-store' },
      });
    }
    const parsed = command.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return fail(parsed.error.issues[0].message, 400);
    return await mutate(access, parsed.data);
  } catch (error) {
    if ((error as { code?: string }).code === 'P0001')
      return fail('Session full or unavailable. Choose another session.', 409);
    if ((error as { code?: string }).code === '23505')
      return fail('A version already exists. Refresh the course library.', 409);
    if (isMissingTable(error as { code: string }))
      return fail('Course storage is not ready. Apply Supabase migration 029_courses.sql.', 503);
    console.error('courses_request_failed', (error as { code?: string }).code);
    return fail('Unable to process training data. Please try again.', 500);
  }
}

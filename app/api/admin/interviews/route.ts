import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { logActivity } from '@/app/lib/admin/activity';
import { dbError } from '@/app/lib/admin/guard';
import { adminRegistrationMediaUrl } from '@/app/lib/admin/media-url';
import { hasCapability } from '@/app/lib/admin/permissions';
import { sanitizeSearch } from '@/app/lib/admin/registration-filters';
import { filterAndRankBySearch, personSearchFields } from '@/app/lib/admin/search';
import { verifyAdminSession } from '@/app/lib/admin/session';
import { getSupabaseAdmin } from '@/app/lib/supabase/server';
import { scoreSheet, type InterviewAnswers } from '@/app/lib/interviews/guide';

export const runtime = 'nodejs';

const PROFILE_COLUMNS =
  'id, registration_id, first_name, middle_name, last_name, sex, age, residence_region, profession, education_level, sector, photo_path, review_status, created_at, registration_languages(language, proficiency)';
/** Who still needs an interview when spreading the queue: everyone not yet decided. */
const OPEN_STATUSES = ['pending', 'review'];

type Profile = {
  id: string;
  registration_id: string;
  first_name: string;
  middle_name: string | null;
  last_name: string;
  sex: string | null;
  age: number | null;
  residence_region: string | null;
  profession: string | null;
  education_level: string | null;
  sector: string | null;
  photo_path: string | null;
  review_status: string;
  created_at: string;
  registration_languages?: Array<{ language: string; proficiency: string }>;
};

type InterviewRow = {
  registration_id: string;
  interviewer_id: string | null;
  assigned_at: string | null;
  status: 'assigned' | 'done';
  score: number | null;
  notes: string;
  answers: Partial<InterviewAnswers> | null;
  interviewed_at: string | null;
};

async function gate(request: NextRequest) {
  // supervisors interview from the leadership portal, so leadership sessions count
  const session = await verifyAdminSession(request, true);
  if (!session) return { error: NextResponse.json({ error: 'UNAUTHORIZED' }, { status: 401 }) };
  const canConduct = hasCapability(session, 'interviews.conduct');
  const canAssign = hasCapability(session, 'interviews.assign');
  if (!canConduct && !canAssign) return { error: NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 }) };
  return { session, canConduct, canAssign };
}

function fullName(p: Pick<Profile, 'first_name' | 'middle_name' | 'last_name'>) {
  return [p.first_name, p.middle_name, p.last_name].filter(Boolean).join(' ');
}

function shape(profile: Profile, interview: InterviewRow | undefined, names: Map<string, string>) {
  return {
    registration: {
      id: profile.id,
      registrationId: profile.registration_id,
      name: fullName(profile),
      sex: profile.sex,
      age: profile.age,
      region: profile.residence_region,
      profession: profile.profession,
      education: profile.education_level,
      sector: profile.sector,
      status: profile.review_status,
      submittedAt: profile.created_at,
      languages: (profile.registration_languages ?? []).map((l) => `${l.language} (${l.proficiency})`),
      photoUrl: adminRegistrationMediaUrl(profile.id, 'photo', profile.photo_path),
    },
    interview: interview
      ? {
          status: interview.status,
          score: interview.score,
          notes: interview.notes,
          answers: interview.answers ?? {},
          interviewerId: interview.interviewer_id,
          interviewer: interview.interviewer_id ? names.get(interview.interviewer_id) ?? 'Unknown' : null,
          assignedAt: interview.assigned_at,
          interviewedAt: interview.interviewed_at,
        }
      : null,
  };
}

/** Undecided applicants with no interview yet, oldest first. */
async function openQueue() {
  const supabase = getSupabaseAdmin();
  const [open, taken] = await Promise.all([
    supabase.from('registrations').select('id').in('review_status', OPEN_STATUSES).order('created_at', { ascending: true }).limit(10000),
    supabase.from('ops_interviews').select('registration_id').limit(10000),
  ]);
  if (open.error) throw open.error;
  if (taken.error) throw taken.error;
  const has = new Set((taken.data ?? []).map((r) => r.registration_id as string));
  return (open.data ?? []).map((r) => r.id as string).filter((id) => !has.has(id));
}

/** Desk accounts that may interview: super admins, and anyone whose permissions include it. */
async function loadInterviewers() {
  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase.from('admins').select('id, full_name, email, role, status, permissions');
  if (error) throw error;
  return (data ?? [])
    .filter((a) => a.status !== 'disabled')
    .filter((a) => a.role === 'super_admin' || (a.permissions ?? []).includes('interviews.conduct'))
    .map((a) => ({ id: a.id as string, name: (a.full_name as string) || (a.email as string) }));
}

export async function GET(request: NextRequest) {
  const access = await gate(request);
  if ('error' in access) return access.error;
  const { session, canAssign } = access;

  const view = request.nextUrl.searchParams.get('view') === 'all' && canAssign ? 'all' : 'mine';
  const q = sanitizeSearch(request.nextUrl.searchParams.get('q') || '');

  try {
    const supabase = getSupabaseAdmin();
    const interviewers = await loadInterviewers();
    const names = new Map(interviewers.map((i) => [i.id, i.name]));

    // One person's interview, for the volunteer page where the desk decides.
    // Interviewers who can't assign only see the ones they ran.
    const registration = request.nextUrl.searchParams.get('registration');
    if (registration) {
      const [person, row] = await Promise.all([
        supabase.from('registrations').select(PROFILE_COLUMNS).eq('id', registration).maybeSingle(),
        supabase.from('ops_interviews').select('*').eq('registration_id', registration).maybeSingle(),
      ]);
      if (person.error) return dbError(person.error);
      if (row.error) return dbError(row.error);
      const interview = (row.data ?? undefined) as InterviewRow | undefined;
      if (interview && !canAssign && interview.interviewer_id !== session.id) {
        return NextResponse.json({ error: 'FORBIDDEN' }, { status: 403 });
      }
      return NextResponse.json({ item: person.data ? shape(person.data as Profile, interview, names) : null });
    }

    // Search: any registration, with its interview if it has one.
    if (q) {
      const people = await supabase.from('registrations').select(PROFILE_COLUMNS).order('created_at', { ascending: false }).limit(10000);
      if (people.error) return dbError(people.error);
      const ranked = filterAndRankBySearch((people.data ?? []) as Profile[], q, (p) => personSearchFields(p), { limit: 40 });
      const rows = ranked.length
        ? await supabase.from('ops_interviews').select('*').in('registration_id', ranked.map((p) => p.id))
        : { data: [], error: null };
      if (rows.error) return dbError(rows.error);
      const byId = new Map(((rows.data ?? []) as InterviewRow[]).map((r) => [r.registration_id, r]));
      return NextResponse.json({ items: ranked.map((p) => shape(p, byId.get(p.id), names)), interviewers: canAssign ? interviewers : [] });
    }

    let query = supabase.from('ops_interviews').select('*').order('assigned_at', { ascending: false }).limit(2000);
    if (view === 'mine') query = query.eq('interviewer_id', session.id);
    const rows = await query;
    if (rows.error) return dbError(rows.error);
    const interviews = (rows.data ?? []) as InterviewRow[];

    const profiles = interviews.length
      ? await supabase.from('registrations').select(PROFILE_COLUMNS).in('id', interviews.map((r) => r.registration_id))
      : { data: [], error: null };
    if (profiles.error) return dbError(profiles.error);
    const byProfile = new Map(((profiles.data ?? []) as Profile[]).map((p) => [p.id, p]));

    const unassigned = canAssign ? (await openQueue()).length : null;

    return NextResponse.json({
      view,
      canAssign,
      // waiting first, then finished ones, newest first
      items: interviews
        .slice()
        .sort((a, b) => Number(a.status === 'done') - Number(b.status === 'done') || String(b.interviewed_at ?? '').localeCompare(String(a.interviewed_at ?? '')))
        .map((r) => {
          const profile = byProfile.get(r.registration_id);
          return profile ? shape(profile, r, names) : null;
        })
        .filter(Boolean),
      unassigned,
      interviewers: canAssign ? interviewers : [],
    });
  } catch (error) {
    return dbError(error as { message?: string });
  }
}

type Body =
  | { action: 'assign'; registrationIds: string[]; interviewerId: string }
  | { action: 'distribute'; interviewerIds: string[]; limit?: number }
  | { action: 'score'; registrationId: string; answers: unknown; notes: string };

function bad(message: string, status = 400) {
  return NextResponse.json({ error: 'INVALID', message }, { status });
}

export async function POST(request: NextRequest) {
  const access = await gate(request);
  if ('error' in access) return access.error;
  const { session, canConduct, canAssign } = access;

  let body: Body;
  try {
    body = (await request.json()) as Body;
  } catch {
    return bad('Send JSON.');
  }

  try {
    const supabase = getSupabaseAdmin();
    const now = new Date().toISOString();

    if (body.action === 'assign' || body.action === 'distribute') {
      if (!canAssign) return bad('Only people who can assign interviews can do this.', 403);
      const interviewers = new Set((await loadInterviewers()).map((i) => i.id));

      let pairs: Array<{ registrationId: string; interviewerId: string }>;
      if (body.action === 'assign') {
        if (!interviewers.has(body.interviewerId)) return bad('That person cannot interview.');
        const ids = [...new Set(body.registrationIds ?? [])].slice(0, 2000);
        if (!ids.length) return bad('Pick at least one applicant.');
        pairs = ids.map((registrationId) => ({ registrationId, interviewerId: body.interviewerId }));
      } else {
        const picked = [...new Set(body.interviewerIds ?? [])].filter((id) => interviewers.has(id));
        if (!picked.length) return bad('Pick at least one interviewer.');
        const queue = await openQueue();
        const limit = Math.max(1, Math.min(Number(body.limit) || queue.length, queue.length));
        // round robin, so everyone gets an even share in submission order
        pairs = queue.slice(0, limit).map((registrationId, i) => ({ registrationId, interviewerId: picked[i % picked.length] }));
      }

      // finished interviews keep their interviewer
      const done = await supabase
        .from('ops_interviews')
        .select('registration_id')
        .eq('status', 'done')
        .in('registration_id', pairs.map((p) => p.registrationId));
      if (done.error) return dbError(done.error);
      const finished = new Set((done.data ?? []).map((r) => r.registration_id as string));
      const rows = pairs
        .filter((p) => !finished.has(p.registrationId))
        .map((p) => ({
          registration_id: p.registrationId,
          interviewer_id: p.interviewerId,
          assigned_by: session.id,
          assigned_at: now,
          updated_at: now,
        }));
      if (rows.length) {
        const { error } = await supabase.from('ops_interviews').upsert(rows, { onConflict: 'registration_id' });
        if (error) return dbError(error);
      }
      void logActivity({
        actor: session,
        action: body.action === 'assign' ? 'interviews.assign' : 'interviews.distribute',
        summary: `${body.action === 'assign' ? 'Assigned' : 'Distributed'} ${rows.length} interview${rows.length === 1 ? '' : 's'}`,
        entityType: 'interview',
        metadata: { count: rows.length },
        request,
      });
      return NextResponse.json({ ok: true, assigned: rows.length, skippedFinished: finished.size });
    }

    if (!canConduct) return bad('Only interviewers can do this.', 403);
    const registrationId = String(body.registrationId || '');
    if (!registrationId) return bad('Missing applicant.');
    const existing = await supabase.from('ops_interviews').select('*').eq('registration_id', registrationId).maybeSingle();
    if (existing.error) return dbError(existing.error);
    const row = existing.data as InterviewRow | null;
    const ownsIt = !row || !row.interviewer_id || row.interviewer_id === session.id || canAssign;

    if (body.action === 'score') {
      if (!ownsIt) return bad('Only the assigned interviewer can score this applicant.', 403);
      const sheet = scoreSheet(body.answers);
      if (!sheet.ok) return bad(sheet.message);
      const score = sheet.total;
      const notes = String(body.notes || '').trim();
      if (!notes) return bad('Write an overall summary before saving.');
      if (notes.length > 4000) return bad('Keep the write-up under 4,000 characters.');
      const { error } = await supabase.from('ops_interviews').upsert(
        {
          registration_id: registrationId,
          interviewer_id: row?.interviewer_id ?? session.id,
          assigned_by: row ? undefined : session.id,
          assigned_at: row?.assigned_at ?? now,
          status: 'done',
          score,
          notes,
          answers: sheet.answers,
          interviewed_at: now,
          updated_at: now,
        },
        { onConflict: 'registration_id' },
      );
      if (error) return dbError(error);
      void logActivity({
        actor: session,
        action: 'interviews.score',
        summary: `Scored an interview ${score}/100`,
        entityType: 'interview',
        entityId: registrationId,
        subject: { id: registrationId },
        request,
      });
      return NextResponse.json({ ok: true });
    }

    return bad('Unknown action.');
  } catch (error) {
    return dbError(error as { message?: string });
  }
}

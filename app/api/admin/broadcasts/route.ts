import { NextResponse, after } from 'next/server';
import type { NextRequest } from 'next/server';
import { logActivity } from '@/app/lib/admin/activity';
import { dbError, requireCapability } from '@/app/lib/admin/guard';
import { deliverBroadcast } from '@/app/lib/broadcasts/deliver';
import { noticeEmailConfigured } from '@/app/lib/email/notice';
import { chunks, readAll } from '@/app/lib/supabase/read-all';
import { getSupabaseAdmin } from '@/app/lib/supabase/server';

export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  const gate = await requireCapability(request, 'broadcasts.view');
  if (!gate.ok) return gate.error;

  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase
      .from('ops_broadcasts')
      .select('id, channel, subject, body, created_at, cohort_id, shift_id, ops_broadcast_recipients(count)')
      .order('created_at', { ascending: false })
      .limit(50);
    if (error) return dbError(error);

    return NextResponse.json({
      broadcasts: (data ?? []).map((row) => ({
        id: row.id,
        channel: row.channel,
        subject: row.subject,
        body: row.body,
        createdAt: row.created_at,
        cohortId: row.cohort_id,
        shiftId: row.shift_id,
        recipients: Array.isArray(row.ops_broadcast_recipients)
          ? row.ops_broadcast_recipients[0]?.count ?? 0
          : 0,
      })),
    });
  } catch (error) {
    return dbError(error as { message?: string });
  }
}

export async function POST(request: NextRequest) {
  const gate = await requireCapability(request, 'broadcasts.send');
  if (!gate.ok) return gate.error;

  const body = await request.json().catch(() => ({}));
  const channel = body.channel === 'sms' ? 'sms' : 'email';
  const subject = String(body.subject ?? '').trim().slice(0, 200);
  const text = String(body.body ?? '').trim().slice(0, 5000);
  const shiftId = body.shiftId ? String(body.shiftId) : null;
  const cohortId = body.cohortId ? String(body.cohortId) : null;
  const presentOnly = Boolean(body.presentOnly);

  if (!text || (!shiftId && !cohortId)) {
    return NextResponse.json(
      { error: 'INVALID', message: 'Provide body and either shiftId or cohortId.' },
      { status: 400 },
    );
  }
  if (channel === 'email' && !noticeEmailConfigured()) {
    return NextResponse.json(
      { error: 'EMAIL_NOT_CONFIGURED', message: 'Email delivery is not configured on this server.' },
      { status: 503 },
    );
  }

  try {
    const supabase = getSupabaseAdmin();
    const recipients: Array<{ registration_id: string; destination: string }> = [];
    const pick = (person: { email?: string | null; phone?: string | null } | null | undefined) =>
      (channel === 'email' ? person?.email : person?.phone)?.trim() || '';

    // Every recipient is read. The database returns at most 1,000 rows per request.
    if (shiftId) {
      const marks = await readAll<{
        registration_id: string;
        registrations: { email: string | null; phone: string | null } | { email: string | null; phone: string | null }[] | null;
      }>((from, to) => {
        let q = supabase
          .from('ops_attendance')
          .select('registration_id, registrations(email, phone)')
          .eq('shift_id', shiftId);
        if (presentOnly) q = q.in('status', ['present', 'late']);
        return q.order('registration_id').range(from, to);
      });
      if (marks.error) return dbError(marks.error);
      for (const mark of marks.data) {
        const person = Array.isArray(mark.registrations) ? mark.registrations[0] : mark.registrations;
        const destination = pick(person);
        if (mark.registration_id && destination) recipients.push({ registration_id: mark.registration_id, destination });
      }
    } else if (cohortId) {
      const { data: cohort } = await supabase.from('ops_cohorts').select('code').eq('id', cohortId).maybeSingle();
      if (!cohort?.code) {
        return NextResponse.json({ error: 'UNKNOWN_COHORT' }, { status: 404 });
      }
      const people = await readAll<{ id: string; email: string | null; phone: string | null }>((from, to) =>
        supabase
          .from('registrations')
          .select('id, email, phone')
          .eq('cohort', cohort.code)
          .eq('review_status', 'approved')
          .order('id')
          .range(from, to),
      );
      if (people.error) return dbError(people.error);
      for (const person of people.data) {
        const destination = pick(person);
        if (destination) recipients.push({ registration_id: person.id, destination });
      }
    }

    const { data: broadcast, error: broadcastError } = await supabase
      .from('ops_broadcasts')
      .insert({
        cohort_id: cohortId,
        shift_id: shiftId,
        channel,
        subject,
        body: text,
        created_by: gate.session.id,
      })
      .select('id')
      .maybeSingle();
    if (broadcastError) return dbError(broadcastError);
    if (!broadcast) return NextResponse.json({ error: 'SAVE_FAILED' }, { status: 500 });

    // SMS has no provider yet. Its rows are recorded as skipped instead of waiting forever.
    const rows: { id: string; destination: string }[] = [];
    for (const part of chunks(recipients, 500)) {
      const { data, error } = await supabase
        .from('ops_broadcast_recipients')
        .insert(
          part.map((row) => ({
            broadcast_id: broadcast.id,
            registration_id: row.registration_id,
            destination: row.destination,
            status: channel === 'sms' ? 'skipped' : 'queued',
            error: channel === 'sms' ? 'sms_not_connected' : '',
          })),
        )
        .select('id, destination');
      if (error) return dbError(error);
      rows.push(...(data ?? []));
    }

    await logActivity({
      actor: gate.session,
      action: 'broadcast.send',
      summary: `${gate.session.fullName} created a ${channel} broadcast (${recipients.length} recipients)`,
      entityType: 'broadcast',
      entityId: broadcast.id,
      metadata: { channel, recipients: recipients.length, shiftId, cohortId },
      request,
    });

    // Emails go out after the reply, so a large event does not hold the page open.
    if (channel === 'email' && rows.length) {
      const title = subject || 'Ethiopia Volunteers notice';
      after(() =>
        deliverBroadcast(
          broadcast.id,
          rows.map((row) => ({ id: row.id, to: row.destination, subject: title, text })),
        ),
      );
    }

    return NextResponse.json({
      ok: true,
      id: broadcast.id,
      recipients: recipients.length,
      sending: channel === 'email' ? rows.length : 0,
      skipped: channel === 'sms' ? rows.length : 0,
    });
  } catch (error) {
    return dbError(error as { message?: string });
  }
}

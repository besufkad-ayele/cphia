import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { logActivity } from '@/app/lib/admin/activity';
import { dbError, requireCapability } from '@/app/lib/admin/guard';
import { sendRegistrationEmail } from '@/app/lib/email/registration';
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

  try {
    const supabase = getSupabaseAdmin();
    const recipients: Array<{ registration_id: string; destination: string }> = [];

    if (shiftId) {
      let marksQuery = supabase
        .from('ops_attendance')
        .select('registration_id, status, registrations(email, phone)')
        .eq('shift_id', shiftId);
      if (presentOnly) marksQuery = marksQuery.in('status', ['present', 'late']);
      const { data: marks, error } = await marksQuery;
      if (error) return dbError(error);
      for (const mark of marks ?? []) {
        const person = Array.isArray(mark.registrations) ? mark.registrations[0] : mark.registrations;
        if (!person || !mark.registration_id) continue;
        const destination = channel === 'email' ? person.email : person.phone;
        if (destination) recipients.push({ registration_id: mark.registration_id, destination });
      }
    } else if (cohortId) {
      const { data: cohort } = await supabase.from('ops_cohorts').select('code').eq('id', cohortId).maybeSingle();
      if (!cohort?.code) {
        return NextResponse.json({ error: 'UNKNOWN_COHORT' }, { status: 404 });
      }
      const { data: people, error } = await supabase
        .from('registrations')
        .select('id, email, phone')
        .eq('cohort', cohort.code)
        .eq('review_status', 'approved')
        .limit(2000);
      if (error) return dbError(error);
      for (const person of people ?? []) {
        const destination = channel === 'email' ? person.email : person.phone;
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

    const recipientRows = recipients.slice(0, 500).map((row) => ({
      broadcast_id: broadcast.id,
      registration_id: row.registration_id,
      destination: row.destination,
      status: channel === 'sms' ? 'queued' : 'queued',
      error: '',
    }));

    if (recipientRows.length) {
      const { error: recipientsError } = await supabase.from('ops_broadcast_recipients').insert(recipientRows);
      if (recipientsError) return dbError(recipientsError);
    }

    let sent = 0;
    let failed = 0;
    let skipped = 0;
    if (channel === 'email') {
      for (const row of recipients.slice(0, 50)) {
        if (!row.destination) {
          skipped += 1;
          continue;
        }
        const ok = await sendRegistrationEmail({
          to: row.destination,
          registrationId: 'NOTICE',
          firstName: 'Volunteer',
          lastName: '',
          sector: subject || 'Ethiopia Volunteers notice',
        }).catch(() => false);
        // Reuse registration mailer as a simple delivery path; update recipient row.
        await supabase
          .from('ops_broadcast_recipients')
          .update({ status: ok ? 'sent' : 'failed', error: ok ? '' : 'send_failed' })
          .eq('broadcast_id', broadcast.id)
          .eq('registration_id', row.registration_id);
        if (ok) sent += 1;
        else failed += 1;
      }
      if (recipients.length > 50) {
        // Remainder stay queued for a future job.
      }
    }

    await logActivity({
      actor: gate.session,
      action: 'broadcast.send',
      summary: `${gate.session.fullName} created a ${channel} broadcast (${recipients.length} recipients)`,
      entityType: 'broadcast',
      entityId: broadcast.id,
      metadata: { channel, recipients: recipients.length, sent, failed, skipped, shiftId, cohortId },
      request,
    });

    return NextResponse.json({
      ok: true,
      id: broadcast.id,
      recipients: recipients.length,
      sent,
      failed,
      skipped,
    });
  } catch (error) {
    return dbError(error as { message?: string });
  }
}

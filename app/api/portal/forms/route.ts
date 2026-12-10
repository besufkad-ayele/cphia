import { NextRequest, NextResponse } from 'next/server';
import { loadPortalFormProgress, loadPortalProfile } from '@/app/lib/portal/volunteer-data';
import { portalUnauthorized, verifyPortalSession } from '@/app/lib/portal/session';
import { getSupabaseAdmin } from '@/app/lib/supabase/server';

export const runtime = 'nodejs';

export async function GET(request: NextRequest) {
  const session = await verifyPortalSession(request);
  if (!session) return portalUnauthorized();

  try {
    const supabase = getSupabaseAdmin();
    const profile = await loadPortalProfile(supabase, session.registrationUuid);
    if (!profile) return portalUnauthorized();
    const progress = await loadPortalFormProgress(supabase, session.registrationUuid, profile.cohort);

    const formIds = progress.forms.map((form) => form.id);
    let details: Array<Record<string, unknown>> = [];
    if (formIds.length) {
      const { data, error } = await supabase
        .from('ops_forms')
        .select('id, title, description, fields, status')
        .in('id', formIds);
      if (error) throw error;
      details = data ?? [];
    }

    return NextResponse.json({
      ...progress,
      details: details.map((form) => ({
        id: form.id,
        title: form.title,
        description: form.description || '',
        fields: form.fields,
        status: form.status,
        completed: progress.forms.find((item) => item.id === form.id)?.completed ?? false,
      })),
    });
  } catch (error) {
    console.error('portal_forms_error', error);
    return NextResponse.json({ error: 'FETCH_FAILED' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const session = await verifyPortalSession(request);
  if (!session) return portalUnauthorized();

  const body = await request.json().catch(() => ({}));
  const formId = String(body.formId ?? '').trim();
  const answers = body.answers && typeof body.answers === 'object' ? body.answers : {};
  if (!formId) {
    return NextResponse.json({ error: 'INVALID', message: 'formId is required.' }, { status: 400 });
  }

  try {
    const supabase = getSupabaseAdmin();
    const { data: form, error: formError } = await supabase
      .from('ops_forms')
      .select('id, title, status, required_for_portal')
      .eq('id', formId)
      .maybeSingle();
    if (formError) throw formError;
    if (!form || form.status !== 'published') {
      return NextResponse.json({ error: 'NOT_FOUND', message: 'Form is not available.' }, { status: 404 });
    }

    const profile = await loadPortalProfile(supabase, session.registrationUuid);
    const volunteerName = profile
      ? [profile.first_name, profile.middle_name, profile.last_name].filter(Boolean).join(' ').trim()
      : session.fullName;

    const { data: existing } = await supabase
      .from('ops_form_responses')
      .select('id')
      .eq('form_id', formId)
      .eq('registration_id', session.registrationUuid)
      .maybeSingle();

    if (existing?.id) {
      const { error } = await supabase
        .from('ops_form_responses')
        .update({ answers, volunteer_name: volunteerName })
        .eq('id', existing.id);
      if (error) throw error;
    } else {
      const { error } = await supabase.from('ops_form_responses').insert({
        form_id: formId,
        registration_id: session.registrationUuid,
        volunteer_name: volunteerName,
        answers,
      });
      if (error) throw error;
    }

    const progress = await loadPortalFormProgress(
      supabase,
      session.registrationUuid,
      profile?.cohort ?? null,
    );
    return NextResponse.json({ ok: true, forms: progress });
  } catch (error) {
    console.error('portal_form_submit_error', error);
    return NextResponse.json({ error: 'SAVE_FAILED' }, { status: 500 });
  }
}

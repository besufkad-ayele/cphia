import { ThemeToggle } from '@/components/theme-toggle';
import { getSupabaseAdmin } from '@/app/lib/supabase/server';
import { notFound } from 'next/navigation';
import { z } from 'zod';

export const dynamic = 'force-dynamic';
export const metadata = { robots: { index: false, follow: false } };
export default async function Verify({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  if (!z.string().uuid().safeParse(token).success) notFound();
  const { data, error } = await getSupabaseAdmin()
    .from('training_enrollments')
    .select(
      'completed_at,progress->revoked,training_courses(content->>title,version:content->edition->>number)',
    )
    .eq('certificate', token)
    .maybeSingle();
  if (error) throw Error('Verification unavailable');
  if (!data?.completed_at) notFound();
  const course = Array.isArray(data.training_courses) ? data.training_courses[0] : data.training_courses;
  return (
    <main className="min-h-screen bg-slate-950 text-white grid place-items-center p-6">
      <div className="absolute right-5 top-5"><ThemeToggle /></div>
      <article className="rounded-2xl bg-slate-900 p-8 space-y-4 max-w-lg">
        <p>Ethiopia Volunteers · Training certificate</p>
        <h1 className={'text-3xl font-bold ' + (data.revoked ? 'text-red-300' : 'text-emerald-300')}>
          {data.revoked ? 'Certificate revoked' : 'Valid certificate'}
        </h1>
        <h2 className="text-xl">
          {course?.title} · v{course?.version ?? 1}
        </h2>
        <p>
          Completed{' '}
          {new Date(data.completed_at).toLocaleDateString('en-GB', { timeZone: 'Africa/Addis_Ababa' })}
        </p>
        <small className="break-all">{token}</small>
        <p>
          This check confirms the course and certificate number. Contact the training desk to verify the
          holder.
        </p>
      </article>
    </main>
  );
}

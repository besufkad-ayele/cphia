'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { href } from '@/lib/app-href';

type FormDetail = {
  id: string;
  title: string;
  description: string;
  completed: boolean;
  fields: unknown;
};

export default function PortalFormsPage() {
  const router = useRouter();
  const [forms, setForms] = useState<FormDetail[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  async function load() {
    const response = await fetch('/api/portal/forms');
    if (response.status === 401) {
      router.replace(href('/portal/login'));
      return;
    }
    const payload = await response.json();
    setForms(Array.isArray(payload.details) ? payload.details : []);
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function submitForm(formId: string) {
    setBusyId(formId);
    setMessage(null);
    try {
      const response = await fetch('/api/portal/forms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          formId,
          answers: { acknowledged: true, submittedAt: new Date().toISOString() },
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message || 'Could not save form.');
      setMessage('Form saved.');
      await load();
    } catch (reason) {
      setMessage(reason instanceof Error ? reason.message : 'Save failed.');
    } finally {
      setBusyId(null);
    }
  }

  return (
    <main className="grid gap-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="font-display text-2xl text-white">Required forms</h1>
        <Link href={href('/portal')} className="text-sm text-amber-200 underline">
          Back to portal
        </Link>
      </div>
      {message ? <p className="text-sm text-zinc-300">{message}</p> : null}
      <ul className="grid gap-3">
        {forms.map((form) => (
          <li key={form.id} className="rounded-2xl border border-white/10 bg-black/25 p-4">
            <h2 className="text-lg font-semibold text-white">{form.title}</h2>
            {form.description ? <p className="mt-1 text-sm text-zinc-400">{form.description}</p> : null}
            <div className="mt-4 flex items-center justify-between gap-3">
              <span className={form.completed ? 'text-sm text-emerald-300' : 'text-sm text-amber-200'}>
                {form.completed ? 'Completed' : 'Not completed'}
              </span>
              <Button
                type="button"
                className="h-10"
                disabled={busyId === form.id}
                onClick={() => void submitForm(form.id)}
              >
                {busyId === form.id ? 'Saving…' : form.completed ? 'Update' : 'Mark complete'}
              </Button>
            </div>
          </li>
        ))}
        {!forms.length ? <li className="text-sm text-zinc-500">No required portal forms.</li> : null}
      </ul>
    </main>
  );
}

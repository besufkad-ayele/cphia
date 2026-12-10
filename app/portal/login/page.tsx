'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { Button } from '@/components/ui/button';
import { href } from '@/lib/app-href';

export default function PortalLoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('+251');
  const [registrationId, setRegistrationId] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const response = await fetch('/api/portal/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, phone, registrationId }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) {
        throw new Error(payload.message || 'Could not sign in. Check your details.');
      }
      router.replace(href('/portal'));
      router.refresh();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Sign-in failed.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="mx-auto max-w-md rounded-2xl border border-white/10 bg-black/30 p-6 shadow-xl">
      <h1 className="font-display text-2xl text-white">Volunteer portal</h1>
      <p className="mt-2 text-sm text-zinc-400">
        Sign in with the email, phone, and registration ID from your application.
      </p>
      <form className="mt-6 grid gap-3" onSubmit={(event) => void onSubmit(event)}>
        <label className="grid gap-1 text-sm">
          <span className="text-zinc-400">Registration ID</span>
          <input
            className="h-11 rounded-md border border-white/15 bg-black/40 px-3"
            value={registrationId}
            onChange={(event) => setRegistrationId(event.target.value)}
            placeholder="CPHIA-26-000123"
            required
          />
        </label>
        <label className="grid gap-1 text-sm">
          <span className="text-zinc-400">Email</span>
          <input
            type="email"
            className="h-11 rounded-md border border-white/15 bg-black/40 px-3"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
          />
        </label>
        <label className="grid gap-1 text-sm">
          <span className="text-zinc-400">Phone</span>
          <input
            className="h-11 rounded-md border border-white/15 bg-black/40 px-3"
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
            required
          />
        </label>
        {error ? <p className="text-sm text-rose-300">{error}</p> : null}
        <Button type="submit" className="h-11" disabled={busy}>
          {busy ? 'Signing in…' : 'Sign in'}
        </Button>
      </form>
      <p className="mt-4 text-xs text-zinc-500">
        Need your ID? Check{' '}
        <Link href="/status" className="underline">
          application status
        </Link>
        .
      </p>
    </main>
  );
}

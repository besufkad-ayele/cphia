'use client';

import { ThemeToggle } from '@/components/theme-toggle';
import { FormEvent, useEffect, useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { BrandLogo } from '@/components/brand/brand-logo';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';

const STORAGE_KEY = 'cphia.admin.remembered-email';

export default function AdminLoginPage() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [remember, setRemember] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved) {
        setEmail(saved);
        setRemember(true);
      }
    } catch {
      // Sign-in still works when browser storage is blocked.
    }
  }, []);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setLoading(true);
    const formData = new FormData(event.currentTarget);
    const nextEmail = String(formData.get('email') ?? '');
    let response: Response;
    let payload;
    try {
      response = await fetch('/api/admin/login', { method: 'POST', body: formData });
      payload = await response.json();
    } catch {
      setError('Could not reach the sign-in service. Check your connection and try again.');
      setLoading(false);
      return;
    }
    if (!response.ok || payload?.ok !== true) {
      if (payload?.error === 'CAPTAIN_ROLE_CONFLICT') {
        setError('Your desk role and captain assignment conflict. Ask a super admin to check your account in Team and Operational Spaces.');
      } else if (payload?.error === 'MISCONFIGURED') {
        setError('Admin login is not configured.');
      } else if (response.status === 429) {
        setError(payload.message);
      } else if (response.status === 401) {
        setError('Invalid email or password.');
      } else {
        setError('Sign-in is temporarily unavailable. Please try again.');
      }
      setLoading(false);
      return;
    }
    if (remember) {
      try {
        window.localStorage.setItem(STORAGE_KEY, nextEmail);
      } catch {
        // Remembering an email is optional.
      }
    }
    const redirectTo = payload?.redirectTo === '/leadership' ? '/leadership' : typeof payload?.redirectTo === 'string' && payload.redirectTo.startsWith('/admin')
      ? payload.redirectTo
      : '/admin';
    window.location.assign(redirectTo);
  }

  return (
    <main className="relative grid min-h-screen place-items-center overflow-hidden bg-[#050506] px-4 py-10">
      <div className="pointer-events-none absolute -top-24 left-1/2 h-72 w-[42rem] -translate-x-1/2 rounded-full bg-[#e7c15a]/20 blur-3xl" />
      <div className="pointer-events-none absolute right-[-6rem] bottom-[-4rem] h-80 w-80 rounded-full bg-[#2dae5d]/20 blur-3xl" />
      <div className="pointer-events-none absolute inset-0 bg-[linear-gradient(rgba(255,255,255,0.035)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.035)_1px,transparent_1px)] bg-[size:72px_72px] [mask-image:radial-gradient(circle_at_center,black,transparent_75%)]" />

      <section className="relative w-full max-w-[440px] rounded-[28px] border border-white/15 bg-white/6 p-6 shadow-[inset_0_1px_0_rgba(255,255,255,0.18),0_30px_80px_rgba(0,0,0,0.45)] backdrop-blur-2xl sm:p-8">
        <div className="absolute right-5 top-5"><ThemeToggle /></div>
        <BrandLogo href="/admin/login" tone="auto" className="h-12 w-auto max-w-[65%] object-contain object-left" alt="Ethiopia Volunteers desk" />
        <p className="mt-6 text-sm font-medium text-[#e7c15a]">Admin and leadership desk</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-white">Sign in</h1>
        <p className="mt-2 text-sm leading-6 text-zinc-400">
          Sign in with your desk account. Zone captains and supervisors go directly to their assigned teams. Sessions last 12 hours on this device.
        </p>

        <form method="post" action="/admin/login" onSubmit={handleSubmit} autoComplete="on" className="mt-7 grid gap-4">
          <label className="grid gap-1.5 text-sm text-zinc-300" htmlFor="email">
            Email
            <input
              id="email"
              name="email"
              type="email"
              autoComplete="username"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="h-12 rounded-2xl border border-white/10 bg-black/45 px-3 text-white outline-none focus-visible:border-[#e7c15a]/70 focus-visible:ring-3 focus-visible:ring-[#e7c15a]/25"
            />
          </label>
          <label className="grid gap-1.5 text-sm text-zinc-300" htmlFor="password">
            Password
            <span className="relative">
              <input
                id="password"
                name="password"
                type={showPassword ? 'text' : 'password'}
                autoComplete="current-password"
                required
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                className="h-12 w-full rounded-2xl border border-white/10 bg-black/45 px-3 pr-12 text-white outline-none focus-visible:border-[#e7c15a]/70 focus-visible:ring-3 focus-visible:ring-[#e7c15a]/25"
              />
              <button
                type="button"
                className="absolute top-1/2 right-3 -translate-y-1/2 text-zinc-400"
                onClick={() => setShowPassword((current) => !current)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
              >
                {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              </button>
            </span>
          </label>
          <label className="flex items-start gap-3 text-sm text-zinc-300">
            <input
              type="checkbox"
              checked={remember}
              onChange={(event) => {
                setRemember(event.target.checked);
                if (!event.target.checked) {
                  try {
                    window.localStorage.removeItem(STORAGE_KEY);
                  } catch {
                    // Browser storage is disabled.
                  }
                }
              }}
              className="mt-0.5 size-4 accent-[#e7c15a]"
            />
            <span>
              Remember my email on this device
              <span className="mt-0.5 block text-xs text-zinc-500">
                Use your browser’s password manager for passwords. Desk sessions last 12 hours.
              </span>
            </span>
          </label>
          {error ? <p role="alert" className="text-sm font-medium text-red-300">{error}</p> : null}
          <button type="submit" className={cn(buttonVariants(), 'h-12 rounded-2xl text-base')} disabled={loading}>
            {loading ? 'Signing in...' : 'Enter the desk'}
          </button>
        </form>
      </section>
    </main>
  );
}

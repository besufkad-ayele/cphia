import type { ReactNode } from 'react';
import { BrandLogo } from '@/components/brand/brand-logo';

/* Full-screen notices (404, errors, closed states) in the landing's look: the
   forest ground with a warm light, the white Ethiopia logo, a light Fraunces
   headline and gold actions. */

export function StatusScreen({
  code,
  title,
  description,
  children,
  note,
}: {
  code: string;
  title: string;
  description: string;
  children?: ReactNode;
  note?: string;
}) {
  return (
    <main className="relative grid min-h-dvh place-items-center overflow-hidden bg-[#0b2217] px-4 py-12 text-white">
      <div
        aria-hidden
        className="absolute inset-0 bg-[radial-gradient(60%_50%_at_78%_12%,rgba(200,162,74,0.22),transparent_70%),radial-gradient(80%_60%_at_10%_100%,rgba(26,94,58,0.55),transparent_70%)]"
      />
      <div className="relative z-10 w-full max-w-xl text-center">
        <div className="mx-auto inline-flex">
          <BrandLogo href="/" tone="light" priority className="h-11 w-auto max-w-[200px] object-contain sm:h-12" />
        </div>
        <p className="mt-10 text-sm font-medium text-[#c8a24a]">{code}</p>
        <h1 className="mt-3 font-heading text-4xl font-light leading-[1.08] tracking-tight text-[#fbfaf6] sm:text-5xl">{title}</h1>
        <p className="mx-auto mt-4 max-w-md text-base leading-7 text-white/80">{description}</p>
        {children ? <div className="mt-9 flex flex-wrap items-center justify-center gap-3">{children}</div> : null}
        {note ? <p className="mt-7 font-mono text-xs text-white/50">{note}</p> : null}
      </div>
    </main>
  );
}

export function statusButtonClass(tone: 'solid' | 'ghost' = 'solid') {
  if (tone === 'ghost') {
    return 'inline-flex h-12 items-center justify-center rounded-[10px] px-5 text-sm font-semibold text-white ring-1 ring-white/30 transition-colors hover:bg-white/10';
  }
  return 'inline-flex h-12 items-center justify-center rounded-[10px] bg-[#c8a24a] px-5 text-sm font-semibold text-[#0b2217] shadow-[0_10px_30px_-12px_rgba(200,162,74,0.6)] transition-colors hover:bg-[#d4b35f]';
}

import Image from 'next/image';
import { cn } from '@/lib/utils';

/* The landing's loader: the mark from its nav on a white disc, with a gold ring
   turning around it. The CPHIA loader stays for the registration flow and the
   admin; this one is for screens reached from the landing. */

const SIZE = {
  lg: 'size-44',
  xl: 'size-60 sm:size-72',
} as const;

export function VolunteersLoader({ size = 'lg', label = 'Loading' }: { size?: keyof typeof SIZE; label?: string }) {
  return (
    <div className={cn('relative grid place-items-center', SIZE[size])} role="status" aria-live="polite" aria-busy="true">
      <span className="sr-only">{label}</span>
      <svg className="absolute inset-0 size-full motion-safe:animate-spin [animation-duration:2.6s]" viewBox="0 0 100 100" aria-hidden>
        <circle cx="50" cy="50" r="47" fill="none" stroke="#c8a24a" strokeOpacity="0.18" strokeWidth="1.5" />
        <circle
          cx="50"
          cy="50"
          r="47"
          fill="none"
          stroke="#c8a24a"
          strokeWidth="1.5"
          strokeLinecap="round"
          strokeDasharray="70 225"
        />
      </svg>
      <div className="grid size-[62%] place-items-center rounded-full bg-white shadow-[0_10px_40px_-10px_rgba(0,0,0,0.6)]">
        <Image src="/landing/ethiopia-mark.png" alt="" width={140} height={200} priority className="h-[64%] w-auto" />
      </div>
    </div>
  );
}

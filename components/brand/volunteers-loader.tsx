import { cn } from '@/lib/utils';

/* The landing's loader: the U-Report Volunteers mark assembling itself, piece by
   piece, then fading to start again (the motion lives in the SVG, and stops for
   reduced motion). The CPHIA loader stays for the registration flow and the admin. */

const SIZE = {
  lg: 'w-48',
  xl: 'w-64 sm:w-80',
} as const;

export function VolunteersLoader({ size = 'lg', label = 'Loading' }: { size?: keyof typeof SIZE; label?: string }) {
  return (
    <div className={cn('grid place-items-center', SIZE[size])} role="status" aria-live="polite" aria-busy="true">
      <span className="sr-only">{label}</span>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/landing/volunteers-loader.svg" alt="" width={196} height={157} className="h-auto w-full" />
    </div>
  );
}

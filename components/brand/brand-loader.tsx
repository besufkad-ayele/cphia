import Image from 'next/image';
import { cn } from '@/lib/utils';

/* The loader for every page: the Ethiopia mark on a white disc, with a gold ring
   turning around it (still for reduced motion). */

const SIZE = {
  sm: 'size-16',
  md: 'size-28',
  lg: 'size-44',
  xl: 'size-60 sm:size-72',
} as const;

type BrandLoaderProps = {
  className?: string;
  size?: keyof typeof SIZE;
  label?: string;
  /** Centre it in a tall, plain block, for loading screens inside a page. */
  fullscreen?: boolean;
};

export function BrandLoader({ className, size = 'md', label = 'Loading', fullscreen = false }: BrandLoaderProps) {
  const body = (
    <div className={cn('relative grid place-items-center', SIZE[size], className)} role="status" aria-live="polite" aria-busy="true">
      <span className="sr-only">{label}</span>
      <svg className="absolute inset-0 size-full motion-safe:animate-spin [animation-duration:2.6s]" viewBox="0 0 100 100" aria-hidden>
        <circle cx="50" cy="50" r="47" fill="none" stroke="#c8a24a" strokeOpacity="0.2" strokeWidth="1.5" />
        <circle cx="50" cy="50" r="47" fill="none" stroke="#c8a24a" strokeWidth="1.5" strokeLinecap="round" strokeDasharray="70 225" />
      </svg>
      <div className="grid size-[62%] place-items-center rounded-full bg-white shadow-[0_10px_40px_-10px_rgba(0,0,0,0.45)]">
        <Image src="/brand/ethiopia-mark.png" alt="" width={140} height={200} unoptimized className="h-[64%] w-auto" />
      </div>
    </div>
  );

  if (!fullscreen) return body;

  return <div className="grid min-h-[60vh] w-full place-items-center bg-transparent p-6">{body}</div>;
}

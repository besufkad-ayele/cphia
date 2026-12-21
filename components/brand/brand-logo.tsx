import Image from 'next/image';
import Link from 'next/link';
import type { Route } from 'next';
import { cn } from '@/lib/utils';

/* The Ethiopia Volunteers logo: the Ethiopia brand mark on its own, or with the
 * ETHIOPIA wordmark. `tone="light"` is the white version, for dark grounds;
 * `tone="auto"` follows the workspace light/dark switch. */

const SRC = {
  full: { dark: '/brand/ethiopia-landscape.png', light: '/brand/ethiopia-landscape-white.png', width: 900, height: 362 },
  mark: { dark: '/brand/ethiopia-mark.png', light: '/brand/ethiopia-mark-white.png', width: 140, height: 200 },
};

export const BRAND_NAME = 'Ethiopia Volunteers';

type BrandLogoProps = {
  className?: string;
  variant?: 'full' | 'mark';
  tone?: 'dark' | 'light' | 'auto';
  /** When set, the logo is a link. */
  href?: string | Route;
  /** Above-the-fold logos load eagerly. */
  priority?: boolean;
  onClick?: () => void;
  alt?: string;
};

export function BrandLogo({
  className,
  variant = 'full',
  tone = 'dark',
  href,
  priority = false,
  onClick,
  alt = BRAND_NAME,
}: BrandLogoProps) {
  const src = SRC[variant];
  const draw = (file: string, extra?: string, label = alt) => (
    <Image
      src={file}
      alt={label}
      width={src.width}
      height={src.height}
      unoptimized
      loading={priority ? 'eager' : 'lazy'}
      fetchPriority={priority ? 'high' : 'auto'}
      decoding={priority ? 'sync' : 'async'}
      className={cn(
        variant === 'mark'
          ? 'size-10 object-contain'
          : 'h-12 w-auto max-w-[220px] object-contain object-left sm:h-14 sm:max-w-none',
        className,
        extra,
      )}
    />
  );
  /* auto: the coloured logo in the light workspace theme, the white one in the dark */
  const image =
    tone === 'auto' ? (
      <>
        {draw(src.dark, '[html[data-workspace-theme=dark]_&]:hidden')}
        {/* the twin stays silent, so a screen reader names the logo once */}
        {draw(src.light, 'hidden [html[data-workspace-theme=dark]_&]:block', '')}
      </>
    ) : (
      draw(src[tone])
    );

  if (!href) {
    return onClick ? (
      <button type="button" onClick={onClick} className="inline-flex" aria-label={alt}>
        {image}
      </button>
    ) : (
      image
    );
  }

  return (
    <Link href={href as Route} onClick={onClick} className="inline-flex" aria-label={alt}>
      {image}
    </Link>
  );
}

/** Collapsed sidebar / icon-only mark. */
export function BrandMark({
  className,
  href = '/admin',
  priority = false,
  onClick,
}: {
  className?: string;
  href?: string;
  priority?: boolean;
  onClick?: () => void;
}) {
  return (
    <BrandLogo
      variant="mark"
      href={href}
      priority={priority}
      onClick={onClick}
      className={cn('size-10', className)}
      tone="auto"
      alt={`${BRAND_NAME} desk`}
    />
  );
}

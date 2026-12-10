'use client';

import { useMemo } from 'react';
import { cn } from '@/lib/utils';

/** Compact QR via external renderer (no native qrcode dep required at build time). */
export function VolunteerQr({
  value,
  size = 120,
  className,
  alt = 'Volunteer QR code',
}: {
  value: string;
  size?: number;
  className?: string;
  alt?: string;
}) {
  const src = useMemo(() => {
    const text = value.trim();
    if (!text) return '';
    return `https://api.qrserver.com/v1/create-qr-code/?size=${size}x${size}&margin=8&data=${encodeURIComponent(text)}`;
  }, [value, size]);

  if (!src) {
    return (
      <div
        className={cn('grid place-items-center rounded-md border bg-muted text-[10px] text-muted-foreground', className)}
        style={{ width: size, height: size }}
      >
        No ID
      </div>
    );
  }

  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={src}
      width={size}
      height={size}
      alt={alt}
      className={cn('rounded-md border bg-white p-1', className)}
    />
  );
}

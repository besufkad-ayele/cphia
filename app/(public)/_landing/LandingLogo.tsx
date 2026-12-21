/* The landing's logo: the Ethiopia brand mark in the nav, the mark with the
 * ETHIOPIA wordmark in the footer. The files are shared with every page
 * (components/brand/brand-logo.tsx). */

import { platform } from './copy';

const SRC = {
  mark: { src: '/brand/ethiopia-mark.png', width: 140, height: 200 },
  full: { src: '/brand/ethiopia-landscape.png', width: 900, height: 362 },
};

export function LandingLogo({ variant = 'mark', className }: { variant?: keyof typeof SRC; className?: string }) {
  const { src, width, height } = SRC[variant];
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} width={width} height={height} alt={platform.name} className={className} />;
}

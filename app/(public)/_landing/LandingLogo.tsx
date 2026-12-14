/* Placeholder brand for the landing pages: the Ethiopia national brand mark
 * from ethiopia.gov.et, paired with the platform name in text. Swap the files
 * in public/landing when the real logo is decided. */

import { platform } from './copy';

const SRC = {
  mark: { src: '/landing/ethiopia-mark.png', width: 140, height: 200 },
  'mark-white': { src: '/landing/ethiopia-mark-white.png', width: 140, height: 200 },
  full: { src: '/landing/ethiopia-landscape.png', width: 900, height: 362 },
  'full-white': { src: '/landing/ethiopia-landscape-white.png', width: 900, height: 362 },
};

export function LandingLogo({
  variant = 'mark',
  className,
}: {
  variant?: keyof typeof SRC;
  className?: string;
}) {
  const { src, width, height } = SRC[variant];
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={src} width={width} height={height} alt={platform.name} className={className} />;
}

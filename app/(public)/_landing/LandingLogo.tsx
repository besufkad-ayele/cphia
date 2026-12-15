/* The U-Report Volunteers mark: the gold figure under a green arc of leaves.
 * public/landing/volunteers-mark.svg is the still version of the loader's
 * animation (volunteers-loader.svg), which also feeds the favicon. */

import { platform } from './copy';

export function LandingLogo({ className }: { className?: string }) {
  // eslint-disable-next-line @next/next/no-img-element
  return <img src="/landing/volunteers-mark.svg" width={196} height={157} alt={platform.name} className={className} />;
}

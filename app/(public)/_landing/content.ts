'use client';

/* Landing actions shared by the current page and every lab variant, so a
 * design experiment can't drift from what registration actually does.
 * The words live in copy.ts. */

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { consumePublicFirstTransition, requestBrandTransition } from '@/app/lib/brand-transition';
import { href } from '@/lib/app-href';

/** Registration state plus the two ways off the landing page.
 *  `registrationKnown` stays false until the check answers, so a page can
 *  hold its call-to-action space instead of flipping Apply to Status later. */
export function useLandingActions() {
  const router = useRouter();
  const [registrationOpen, setRegistrationOpen] = useState(true);
  const [registrationKnown, setRegistrationKnown] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/registration-open')
      .then((response) => (response.ok ? response.json() : null))
      .then((payload) => {
        if (cancelled) return;
        if (typeof payload?.open === 'boolean') setRegistrationOpen(payload.open);
        setRegistrationKnown(true);
      })
      .catch(() => {
        if (!cancelled) setRegistrationKnown(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const goToRegister = useCallback(() => {
    if (consumePublicFirstTransition()) {
      requestBrandTransition({ label: 'Opening registration' });
    }
    router.push('/register');
  }, [router]);

  const goToStatus = useCallback(() => {
    if (consumePublicFirstTransition()) {
      requestBrandTransition({ label: 'Checking application status' });
    }
    router.push(href('/status'));
  }, [router]);

  return { registrationOpen, registrationKnown, goToRegister, goToStatus };
}

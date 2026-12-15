'use client';

/* What the landing's buttons do: whether registration is open, and where
 * Register and Check status go. The words live in copy.ts. */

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
      requestBrandTransition({ label: 'Opening registration', mark: 'volunteers' });
    }
    router.push('/register');
  }, [router]);

  const goToStatus = useCallback(() => {
    if (consumePublicFirstTransition()) {
      requestBrandTransition({ label: 'Checking application status', mark: 'volunteers' });
    }
    router.push(href('/status'));
  }, [router]);

  return { registrationOpen, registrationKnown, goToRegister, goToStatus };
}

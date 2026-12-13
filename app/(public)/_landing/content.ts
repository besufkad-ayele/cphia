'use client';

/* Landing copy and actions shared by the current page and every lab variant,
 * so a design experiment can't drift from what registration actually does. */

import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Award,
  BadgeCheck,
  Briefcase,
  Building2,
  Calendar,
  Handshake,
  MapPin,
  Megaphone,
  Presentation,
  Signpost,
  Ticket,
  Users,
} from 'lucide-react';
import { consumePublicFirstTransition, requestBrandTransition } from '@/app/lib/brand-transition';
import { href } from '@/lib/app-href';

export const event = {
  name: 'CPHIA 2026',
  edition: '5th International Conference on Public Health in Africa',
  theme: 'Africa’s Health Security and Sovereignty',
  hosts: 'Africa CDC and the Government of Ethiopia',
  dates: '23–27 November 2026',
  venue: 'Addis International Convention Center',
  city: 'Addis Ababa, Ethiopia',
  heroImage: '/hero.jpg',
};

export const highlights = [
  { icon: Calendar, label: event.dates },
  { icon: Building2, label: event.venue },
  { icon: MapPin, label: event.city },
];

export const reasons = [
  { icon: Users, title: 'Network with global leaders', text: 'Connect with public health pioneers, policymakers, and international delegates.' },
  { icon: Ticket, title: 'Gain inside access', text: 'Support plenary sessions, technical panels, and health innovation exhibitions.' },
  { icon: Award, title: 'Official recognition', text: 'Receive a CPHIA 2026 Certificate of Service and conference-branded attire.' },
  { icon: Briefcase, title: 'Build your career', text: 'Get hands-on experience in conference logistics and global health communication.' },
];

export const roles = [
  { icon: BadgeCheck, label: 'Delegate registration & accreditation' },
  { icon: Presentation, label: 'Session & hall management' },
  { icon: Handshake, label: 'Protocol & VIP liaison' },
  { icon: Megaphone, label: 'Media & digital communications' },
  { icon: Signpost, label: 'Logistics & wayfinding' },
];

export const eligibility = [
  'At least 18 years old by 1 November 2026.',
  'Able to be in Addis Ababa from 21–27 November 2026.',
  'Fluent in English or Amharic; other languages are an advantage.',
  'One registration, one device, one person.',
];

export const stats = [
  ['Delegates', '30,000+'],
  ['Countries', '50+'],
  ['Sessions', '200+'],
  ['Volunteer team', '600+'],
] as const;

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

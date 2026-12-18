import {
  BadgeCheck,
  CalendarDays,
  Handshake,
  MapPin,
  Megaphone,
  Presentation,
  Signpost,
  Users,
} from 'lucide-react';

/* What the landing page says. U-Report facts and recent events come from
 * public sources (UNICEF, Safaricom, AU, UNDP); add an event to recentWork
 * when it is confirmed rather than writing it into a page. */

export const platform = {
  name: 'Ethiopia Volunteers',
  tagline: 'Volunteer for Ethiopia',
  intro:
    'Register once, join a volunteer cohort for summits, conferences and community events in Addis Ababa, and check your status any time. Your shifts, check-ins and hours stay on record.',
};

export const uReport = {
  about:
    'U-Report is a free platform for young people to speak up on the issues that affect them, run by UNICEF with the Ministry of Women and Social Affairs. It launched in Ethiopia in 2024.',
  reporters: '17,000+',
  countries: '99+',
  sms: 'Free SMS for U-Reporters through Safaricom Ethiopia',
  telegram: '@ureportethiopia_bot',
};

export type RecentWork = {
  short: string;
  name: string;
  when: string;
  where: string;
  image: string;
  imageAlt: string;
};

export const recentWork: RecentWork[] = [
  {
    short: 'ACS2',
    name: 'Second Africa Climate Summit',
    when: '8–10 September 2025',
    where: 'Addis Ababa',
    image: '/landing/green-legacy.jpg',
    imageAlt: 'Hands holding a seedling in soil',
  },
  {
    short: 'CPHIA 2026',
    name: 'International Conference on Public Health in Africa',
    when: 'November 2026',
    where: 'Addis International Convention Center',
    image: '/hero.jpg',
    imageAlt: 'Crowds outside the Addis International Convention Center',
  },
];

export const highlights = [
  { icon: Users, label: `${uReport.reporters} U-Reporters` },
  { icon: CalendarDays, label: 'Summits, conferences, community days' },
  { icon: MapPin, label: 'Addis Ababa, Ethiopia' },
];

export const reasons = [
  { title: 'Serve at major events', text: 'Work alongside organisers and delegates at the summits and conferences Addis Ababa hosts.' },
  { title: 'Your service on record', text: 'You check in on the day, and your shifts and hours are logged against your registration.' },
  { title: 'Build real skills', text: 'Get hands-on experience in event logistics, protocol and communications.' },
  { title: 'Join a cohort', text: 'Volunteer with young people from across the country, in teams with a lead.' },
];

export const roles = [
  { icon: BadgeCheck, label: 'Registration & accreditation' },
  { icon: Presentation, label: 'Session & hall management' },
  { icon: Handshake, label: 'Protocol & guest liaison' },
  { icon: Megaphone, label: 'Media & digital communications' },
  { icon: Signpost, label: 'Logistics & wayfinding' },
];

export const stats = [
  ['U-Reporters in Ethiopia', uReport.reporters],
  ['Countries with U-Report', uReport.countries],
  ['People at ACS2', '25,000'],
  ['People at CPHIA 2026', '30,000+'],
] as const;

/* The levels the map flies through, after "one person". */

export const levels = [
  { name: 'Your community', text: 'It starts close to home: your neighbourhood, your school, your kebele.' },
  { name: 'Addis Ababa', text: 'The city hosts the continent, and the city needs hands.' },
  { name: 'Ethiopia', text: 'At national events, volunteers are the first face of the country.' },
  { name: 'Africa', text: 'At continental summits, U-Reporters work alongside delegates from across Africa.' },
];

/* The hero's photo sequence: real photos of young delegates (consent to be
   confirmed before launch); web copies are 1920px with all metadata,
   including GPS, stripped. */
export const hero = {
  photos: [
    '/landing/people/hall-wide.jpg',
    '/landing/people/delegate-speaking.jpg',
    '/landing/people/delegation-hall.jpg',
    '/landing/people/group-together.jpg',
  ],
  alt: 'Young delegates during a session in a conference hall in Addis Ababa',
};

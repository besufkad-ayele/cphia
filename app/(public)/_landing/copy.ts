import {
  BadgeCheck,
  Briefcase,
  Building2,
  CalendarDays,
  Clock,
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
  name: 'U-Report Volunteers',
  tagline: 'Volunteer for Ethiopia',
  intro:
    'Register once, join a volunteer cohort for summits, conferences and community events in Addis Ababa, and check your status any time. Your shifts, check-ins and hours stay on record.',
  heroImage: '/landing/addis-ababa.jpg',
  heroAlt: 'Addis Ababa skyline',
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
  fact: string;
  image: string;
  imageAlt: string;
};

export const recentWork: RecentWork[] = [
  {
    short: 'ACS2',
    name: 'Second Africa Climate Summit',
    when: '8–10 September 2025',
    where: 'Addis Ababa',
    fact: 'About 25,000 people attended',
    image: '/landing/green-legacy.jpg',
    imageAlt: 'Hands holding a seedling in soil',
  },
  {
    short: 'CPHIA 2026',
    name: 'International Conference on Public Health in Africa',
    when: 'November 2026',
    where: 'Addis International Convention Center',
    fact: 'More than 30,000 participants',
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
  { icon: Building2, title: 'Serve at major events', text: 'Work alongside organisers and delegates at the summits and conferences Addis Ababa hosts.' },
  { icon: Clock, title: 'Your service on record', text: 'You check in on the day, and your shifts and hours are logged against your registration.' },
  { icon: Briefcase, title: 'Build real skills', text: 'Get hands-on experience in event logistics, protocol and communications.' },
  { icon: Users, title: 'Join a cohort', text: 'Volunteer with young people from across the country, in teams with a lead.' },
];

export const roles = [
  { icon: BadgeCheck, label: 'Registration & accreditation' },
  { icon: Presentation, label: 'Session & hall management' },
  { icon: Handshake, label: 'Protocol & guest liaison' },
  { icon: Megaphone, label: 'Media & digital communications' },
  { icon: Signpost, label: 'Logistics & wayfinding' },
];

export const eligibility = [
  'At least 18 years old.',
  'Able to be in Addis Ababa for the dates of the cohort you join.',
  'Fluent in English or Amharic; other languages are an advantage.',
  'One registration, one device, one person.',
];

export const stats = [
  ['U-Reporters in Ethiopia', uReport.reporters],
  ['Countries with U-Report', uReport.countries],
  ['People at ACS2', '25,000'],
  ['People at CPHIA 2026', '30,000+'],
] as const;

/* The story: what volunteering means, and the levels it happens at. */

export const principles = [
  { title: 'Given freely', text: 'Nobody is paid to show up. People choose to, and that choice is the point.' },
  { title: 'Done together', text: 'No one runs a summit alone. Teams of volunteers make the day work, shift by shift.' },
  { title: 'For the country', text: 'Every guest you help leaves with an impression of Ethiopia. You are part of it.' },
];


export const levels = [
  { name: 'Your community', text: 'It starts close to home: your neighbourhood, your school, your kebele.' },
  { name: 'Addis Ababa', text: 'The city hosts the continent, and the city needs hands.' },
  { name: 'Ethiopia', text: 'At national events, volunteers are the first face of the country.' },
  { name: 'Africa', text: 'At continental summits, U-Reporters work alongside delegates from across Africa.' },
];

/* Volunteers in their own words. Real quotes and photos only, with consent;
   the section stays hidden while this is empty. */
export type Voice = {
  quote: string;
  name: string;
  role: string;
  event: string;
  image: string;
  imageAlt: string;
};

export const voices: Voice[] = [];

/* The current landing's hero. Change `mode` to switch what production shows;
   the lab panel can override all of this for a preview. Video stays off
   until there is real footage (muted, ~6–8s, 720p, with a poster frame). */
export type HeroMode = 'photo' | 'sequence' | 'type' | 'video';

export const hero = {
  mode: 'sequence' as HeroMode,
  line: 'Summits, conferences and community events across Addis Ababa. Register once, then show up.',
  /* real photos of young delegates (consent to be confirmed before launch);
     web copies are 1920px with all metadata, including GPS, stripped */
  photos: [
    '/landing/people/hall-wide.jpg',
    '/landing/people/delegate-speaking.jpg',
    '/landing/people/delegation-hall.jpg',
    '/landing/people/group-together.jpg',
  ],
  alt: 'Young delegates during a session in a conference hall in Addis Ababa',
  /* 8s portrait clip, 540×960 H.264, no audio, ~1.1 MB */
  video: { src: '/landing/people/session.mp4', poster: '/landing/people/session-poster.jpg' },
  /* one line per role, for the moving-type hero */
  lines: ['Welcome a delegate.', 'Run a session.', 'Look after a guest.', 'Tell the story.', 'Show the way.'],
};

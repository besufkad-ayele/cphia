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

/* The team's COP32 article, as written: the overview after the hero, then why volunteer. */
export const cop32 = {
  paragraphs: [
    'For the 32nd time, leaders, negotiators, scientists, young people, civil society and changemakers from every corner of the globe are coming together under the UN Conference of the Parties to talk about the most urgent issue of our time: climate change.',
    'And this time, it’s historic. For the very first time, a Least Developed Country is hosting this global stage, right here in Addis Ababa, the diplomatic heart of Africa.',
    'For us as Ethiopians, and as Africans, climate change isn’t just a policy debate or a headline in the news. It is our reality, our land, and our future. Bringing COP32 to the world’s youngest continent means bringing the conversation directly to the generation that will live with its outcomes. This is our moment to step forward, to learn, to speak up, and to make the absolute most of having the world in our backyard.',
  ],
};

export const why = {
  lede: 'Let’s be honest: volunteering at a global summit isn’t an easy job. It takes energy, patience, and heart. In fact, it’s one of the biggest ways you can serve your country right now.',
  face: 'You are the face of Ethiopia and Africa.',
  faceText: 'When delegates land in Addis, you are the first smile they see. You are the warmth, the hospitality, the brilliance, and the energy that they will remember long after the conference ends.',
  intro: 'When you join the COP32 volunteer team, you aren’t just helping run a conference, you’re stepping into a once-in-a-lifetime experience. Here is what you get to be a part of:',
  closing: 'This is more than just a volunteer badge. It’s a chance to show the world who we are, to learn from the best, and to help lead our continent into a greener future.',
};

export const reasons = [
  { title: 'A Global Crossroads', text: 'Meet, connect, and work alongside people from every single side of the globe.' },
  { title: 'True Cultural Exchange', text: 'Share our rich Ethiopian heritage and stories while learning about cultures, perspectives, and innovations from around the world.' },
  { title: 'Leveling Up in the Climate Space', text: 'Whether you’re already a climate advocate or just starting out, you’ll gain firsthand knowledge, build new skills, and see how global climate action actually happens.' },
  { title: 'Memories & Networks That Last', text: 'Leave with lifelong friendships, mentors, and a story you’ll be proud to tell for the rest of your life.' },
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

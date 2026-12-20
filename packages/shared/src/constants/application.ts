/** The roles volunteers rank, matching the five on the public landing page. */
export const VOLUNTEER_ROLES = [
  'Registration & accreditation',
  'Session & hall management',
  'Protocol & guest liaison',
  'Media & digital communications',
  'Logistics & wayfinding',
  'Other',
] as const;

/** Whether they can make the training days and the event days. */
export const AVAILABILITY_OPTIONS = ['all', 'some', 'none'] as const;

/** Practical skills we can sort and match on, ticked rather than typed. */
export const VOLUNTEER_SKILLS = [
  'First aid or CPR',
  'Driving licence',
  'Computer and office tools',
  'Photography or video',
  'Social media',
  'Sign language',
  'Event or customer service work',
] as const;

export const UNIFORM_SIZES = ['XS', 'S', 'M', 'L', 'XL', 'XXL', '3XL'] as const;

export type VolunteerRole = (typeof VOLUNTEER_ROLES)[number];
export type Availability = (typeof AVAILABILITY_OPTIONS)[number];
export type VolunteerSkill = (typeof VOLUNTEER_SKILLS)[number];
export type UniformSize = (typeof UNIFORM_SIZES)[number];

import { z } from 'zod';
import { AVAILABILITY_OPTIONS, UNIFORM_SIZES, VOLUNTEER_ROLES, VOLUNTEER_SKILLS } from '../constants/application';

/** What interviews, grouping and scheduling need from an applicant, kept together on the registration. */
export const applicationSchema = z
  .object({
    trainingAvailability: z.enum(AVAILABILITY_OPTIONS, { error: 'Tell us if you can attend the training days' }),
    eventAvailability: z.enum(AVAILABILITY_OPTIONS, { error: 'Tell us if you can attend the event days' }),
    /** In order of preference, first is most wanted. */
    rolePreferences: z
      .array(z.enum(VOLUNTEER_ROLES))
      .min(1, 'Pick at least one role')
      .max(3, 'Pick up to three roles')
      .refine((roles) => new Set(roles).size === roles.length, 'Pick each role once'),
    roleOther: z.string().trim().max(80).default(''),
    volunteeredBefore: z.boolean().nullable().default(null),
    experience: z.string().trim().max(300).default(''),
    skills: z.array(z.enum(VOLUNTEER_SKILLS)).default([]),
    accessibilityNeeds: z.string().trim().max(300).default(''),
    uniformSize: z.enum(UNIFORM_SIZES, { error: 'Choose a uniform size' }),
    motivation: z.string().trim().max(500).default(''),
    dataConsent: z.literal(true, { error: 'You need to agree to how we use your data' }),
    mediaConsent: z.boolean().default(false),
  })
  .refine((data) => !data.rolePreferences.includes('Other') || data.roleOther.length > 0, {
    path: ['roleOther'],
    message: 'Tell us which other role',
  });

export type ApplicationInput = z.infer<typeof applicationSchema>;

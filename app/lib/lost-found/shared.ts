import { z } from 'zod';

export const LOST_FOUND_CATEGORIES = [
  'bag',
  'clothing',
  'document',
  'electronics',
  'keys',
  'phone',
  'wallet',
  'other',
] as const;

export const LOST_FOUND_CATEGORY_LABELS: Record<(typeof LOST_FOUND_CATEGORIES)[number], string> = {
  bag: 'Bag',
  clothing: 'Clothing',
  document: 'ID or document',
  electronics: 'Electronics',
  keys: 'Keys',
  phone: 'Phone',
  wallet: 'Wallet',
  other: 'Other',
};

const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
  const [year, month, day] = value.split('-').map(Number);
  const parsed = new Date(Date.UTC(year!, month! - 1, day!));
  return parsed.getUTCFullYear() === year && parsed.getUTCMonth() === month! - 1 && parsed.getUTCDate() === day;
}, 'Enter a valid date.');

export const lostFoundReportSchema = z.object({
  reportType: z.enum(['lost', 'found']),
  cohortId: z.string().uuid().optional(),
  participantName: z.string().trim().max(160).optional(),
  itemCategory: z.enum(LOST_FOUND_CATEGORIES),
  description: z.string().trim().min(5).max(2000),
  location: z.string().trim().min(2).max(240),
  occurredOn: dateOnly,
  photoPath: z.string().trim().max(512).optional(),
}).superRefine((report, context) => {
  if (report.reportType === 'found' && !report.photoPath) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ['photoPath'],
      message: 'A photo is required when reporting a found item.',
    });
  }
});

export const lostFoundHandoverSchema = z.object({
  participantBadgeId: z.string().trim().min(2).max(80),
  participantName: z.string().trim().max(160).optional(),
  handoverNote: z.string().trim().max(1000).optional(),
  badgeVerified: z.literal(true),
});

export const lostFoundReportStatuses = ['open', 'under_review', 'matched', 'returned', 'closed'] as const;
export type LostFoundReportStatus = (typeof lostFoundReportStatuses)[number];

import type { NextRequest } from 'next/server';
import { deskMessages } from '@/app/lib/messages/server';
export const runtime = 'nodejs';
export function GET(request: NextRequest) {
  return deskMessages(request);
}
export function POST(request: NextRequest) {
  return deskMessages(request);
}

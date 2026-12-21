import type { NextRequest } from 'next/server';
import { portalMessages } from '@/app/lib/messages/server';
export const runtime = 'nodejs';
export function GET(request: NextRequest) {
  return portalMessages(request);
}
export function POST(request: NextRequest) {
  return portalMessages(request);
}

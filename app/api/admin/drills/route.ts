import type { NextRequest } from 'next/server';
import { drillDesk } from '@/app/lib/drills/server';
export const runtime = 'nodejs';
export function GET(request: NextRequest) {
  return drillDesk(request);
}
export function POST(request: NextRequest) {
  return drillDesk(request);
}

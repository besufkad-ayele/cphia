import type { NextRequest } from 'next/server';
import { drillPortal } from '@/app/lib/drills/server';
export const runtime = 'nodejs';
export function GET(request: NextRequest) {
  return drillPortal(request);
}
export function POST(request: NextRequest) {
  return drillPortal(request);
}

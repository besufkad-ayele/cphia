import type { NextRequest } from 'next/server';
import { alertsRequest } from '@/app/lib/alerts/server';
export const runtime = 'nodejs';
export function GET(request: NextRequest) {
  return alertsRequest(request, true);
}
export function POST(request: NextRequest) {
  return alertsRequest(request, true);
}

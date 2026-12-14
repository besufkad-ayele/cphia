import type { NextRequest } from 'next/server';
import { coursesRequest } from '@/app/lib/courses/server';
export function GET(request: NextRequest) {
  return coursesRequest(request, true);
}
export function POST(request: NextRequest) {
  return coursesRequest(request, true);
}

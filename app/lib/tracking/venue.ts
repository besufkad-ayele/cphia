import type { Point } from './model';

// Public directions pin from https://aicc.et/visitors-delegates-information/.
// All offsets and team circles are for rehearsal only, not surveyed boundaries.
export const AICC = { lat: 9.0240862, lng: 38.851157 };
export const venueName = 'Addis International Convention Center (AICC)';
export const foregroundInterval = 10000;
export const sampleRadius = 68;
function offset(p: Point, east: number, north: number): Point {
  return { lat: p.lat + north / 111195, lng: p.lng + east / 109820 };
}
export function teamCenter(team: string) {
  return team === 'gate' ? offset(AICC, -70, -26) : offset(AICC, 70, 26);
}
export function participantPoint(person: string, team: string, outside = false) {
  const n = Number(person.split('-').pop()) || 0;
  const [east, north] = [
    [-32, -14],
    [5, 34],
    [32, -15],
    [0, -34],
    [-31, 24],
    [-30, -19],
    [8, 31],
    [34, -10],
  ][n % 8];
  return outside ? offset(AICC, 0, 85) : offset(teamCenter(team), east, north);
}
export function demoPoint(base: Point, person: string, seconds: number) {
  const phase = Number(person.split('-').pop()) || 0;
  return offset(base, 11 * Math.sin(seconds / 9 + phase), 8 * Math.cos(seconds / 7 + phase));
}

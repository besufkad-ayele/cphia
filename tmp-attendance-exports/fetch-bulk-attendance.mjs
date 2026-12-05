import { createClient } from '@supabase/supabase-js';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(__dirname, '..');
const env = fs.readFileSync(path.join(root, '.env.local'), 'utf8');
const get = (k) => (env.match(new RegExp(`^${k}=(.*)$`, 'm')) || [])[1]?.trim();

const supabase = createClient(get('NEXT_PUBLIC_SUPABASE_URL'), get('SUPABASE_SERVICE_ROLE_KEY'));

const MON_WED = 'b7b628f2-f047-4ea2-8996-924596a7dae4'; // Morning + Afternoon · 2026-11-09 → 2026-11-11
const HEALTH = 'f5d487d6-f44e-4292-907a-43ecf397425a'; // Health

const periodOf = (t) => (Number(String(t).slice(0, 2)) < 13 ? 'morning' : 'afternoon');
const attended = (st) => st === 'present' || st === 'late';
const csvEscape = (v) => {
  const s = v == null ? '' : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

async function fetchAllMarks(shiftIds) {
  let marks = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await supabase
      .from('ops_attendance')
      .select(
        `id,shift_id,registration_id,status,checked_in_at,updated_at,notes,
        registrations!inner(id,registration_id,first_name,middle_name,last_name,sector,health_subsectors,review_status,phone,email)`,
      )
      .in('shift_id', shiftIds)
      .range(from, from + 999);
    if (error) throw error;
    marks = marks.concat(data || []);
    if (!data || data.length < 1000) break;
  }
  return marks;
}

const { data: blocks, error: be } = await supabase
  .from('ops_shift_blocks')
  .select('id,name,start_date,end_date')
  .in('id', [MON_WED, HEALTH]);
if (be) throw be;

console.log('Bulks:');
for (const b of blocks) console.log(`  ${b.name} (${b.start_date} → ${b.end_date})`);

const { data: shifts, error: se } = await supabase
  .from('ops_shifts')
  .select('id,name,shift_date,start_time,end_time,sheet_status,block_id,sectors')
  .in('block_id', [MON_WED, HEALTH])
  .order('shift_date')
  .order('start_time');
if (se) throw se;

const shiftMeta = Object.fromEntries(
  shifts.map((s) => [
    s.id,
    {
      ...s,
      period: periodOf(s.start_time),
      bulk: s.block_id === MON_WED ? 'Mon-Wed' : 'Health',
      bulkName: blocks.find((b) => b.id === s.block_id)?.name,
    },
  ]),
);

console.log('\nShifts:');
for (const s of shifts) {
  const m = shiftMeta[s.id];
  console.log(`  [${m.bulk}] ${s.shift_date} ${m.period} ${s.start_time}-${s.end_time} sheet=${s.sheet_status}`);
}

const marks = await fetchAllMarks(shifts.map((s) => s.id));
console.log(`\nMarks loaded: ${marks.length}`);

const byPerson = new Map();
for (const m of marks) {
  const r = m.registrations;
  if (!byPerson.has(m.registration_id)) {
    byPerson.set(m.registration_id, {
      code: r.registration_id,
      name: [r.first_name, r.middle_name, r.last_name].filter(Boolean).join(' ').replace(/\s+/g, ' ').trim(),
      sector: r.sector,
      review: r.review_status,
      phone: r.phone || '',
      email: r.email || '',
      marks: {},
    });
  }
  byPerson.get(m.registration_id).marks[m.shift_id] = m;
}

const monWedShifts = shifts.filter((s) => s.block_id === MON_WED);
const healthShifts = shifts.filter((s) => s.block_id === HEALTH);
const allShifts = [...monWedShifts, ...healthShifts];

const outDir = __dirname;
const detailRows = [
  [
    'Registration ID',
    'Name',
    'Sector',
    'Review',
    'Phone',
    'Bulk',
    'Bulk Full Name',
    'Shift Date',
    'Period',
    'Shift Name',
    'Sheet Status',
    'Status',
    'Checked In At',
    'Updated At',
    'Day Mode',
  ].join(','),
];

const mwWideHeader = [
  'Registration ID',
  'Name',
  'Sector',
  'Review',
  ...monWedShifts.map((s) => `${s.shift_date} ${periodOf(s.start_time)}`),
  'Present/Late',
  'Absent',
  'Days Came (day-mode)',
  'Afternoon-only Misses',
];
const mwWide = [mwWideHeader.join(',')];

const fullWideHeader = [
  'Registration ID',
  'Name',
  'Sector',
  'Review',
  ...allShifts.map((s) => `${shiftMeta[s.id].bulk} ${s.shift_date} ${shiftMeta[s.id].period}`),
  'Attended',
  'Total',
  'Afternoon Misses',
  'Day Mode All Came?',
];
const fullWide = [fullWideHeader.join(',')];

const healthPeople = [...byPerson.values()]
  .filter((p) => p.sector === 'Health' && monWedShifts.some((s) => p.marks[s.id]))
  .sort((a, b) => a.name.localeCompare(b.name));

console.log(`Health people with Mon-Wed marks: ${healthPeople.length}`);

for (const p of healthPeople) {
  for (const s of allShifts) {
    const meta = shiftMeta[s.id];
    const m = p.marks[s.id];
    const status = m ? m.status : 'not_marked';
    const sameDay = allShifts.filter((x) => x.block_id === s.block_id && x.shift_date === s.shift_date);
    const dayAttended = sameDay.some((x) => attended(p.marks[x.id]?.status));
    const dayLabel = dayAttended ? 'Came' : sameDay.some((x) => p.marks[x.id]) ? 'Missed' : 'Not on sheet';
    detailRows.push(
      [
        p.code,
        p.name,
        p.sector,
        p.review,
        p.phone,
        meta.bulk,
        meta.bulkName,
        s.shift_date,
        meta.period,
        s.name,
        s.sheet_status,
        status,
        m?.checked_in_at || '',
        m?.updated_at || '',
        dayLabel,
      ]
        .map(csvEscape)
        .join(','),
    );
  }

  let present = 0;
  let absent = 0;
  const cells = monWedShifts.map((s) => {
    const st = p.marks[s.id]?.status || 'not_marked';
    if (attended(st)) present += 1;
    else if (st === 'absent') absent += 1;
    return st;
  });
  const dates = [...new Set(monWedShifts.map((s) => s.shift_date))];
  let daysCame = 0;
  const afternoonMisses = [];
  for (const d of dates) {
    const dayShifts = monWedShifts.filter((s) => s.shift_date === d);
    const am = dayShifts.find((s) => periodOf(s.start_time) === 'morning');
    const pm = dayShifts.find((s) => periodOf(s.start_time) === 'afternoon');
    const amSt = am ? p.marks[am.id]?.status : null;
    const pmSt = pm ? p.marks[pm.id]?.status : null;
    if (attended(amSt) || attended(pmSt)) daysCame += 1;
    if (attended(amSt) && pmSt && !attended(pmSt)) afternoonMisses.push(`${d}=${pmSt}`);
  }
  mwWide.push(
    [p.code, p.name, p.sector, p.review, ...cells, present, absent, daysCame, afternoonMisses.join('; ')]
      .map(csvEscape)
      .join(','),
  );

  const fullCells = allShifts.map((s) => p.marks[s.id]?.status || 'not_marked');
  const attCount = fullCells.filter(attended).length;
  const pmMisses = allShifts
    .filter((s) => periodOf(s.start_time) === 'afternoon')
    .filter((s) => !attended(p.marks[s.id]?.status || 'not_marked'))
    .map((s) => `${shiftMeta[s.id].bulk} ${s.shift_date}=${p.marks[s.id]?.status || 'not_marked'}`);

  let allDaysCame = true;
  for (const bulkId of [MON_WED, HEALTH]) {
    const bulkShifts = allShifts.filter((s) => s.block_id === bulkId);
    for (const d of [...new Set(bulkShifts.map((s) => s.shift_date))]) {
      const dayShifts = bulkShifts.filter((s) => s.shift_date === d);
      if (!dayShifts.some((s) => attended(p.marks[s.id]?.status))) allDaysCame = false;
    }
  }
  fullWide.push(
    [
      p.code,
      p.name,
      p.sector,
      p.review,
      ...fullCells,
      attCount,
      allShifts.length,
      pmMisses.join('; '),
      allDaysCame ? 'yes' : 'no',
    ]
      .map(csvEscape)
      .join(','),
  );
}

fs.writeFileSync(path.join(outDir, 'health-both-bulks-detail-long.csv'), detailRows.join('\n'));
fs.writeFileSync(path.join(outDir, 'health-monwed-wide.csv'), mwWide.join('\n'));
fs.writeFileSync(path.join(outDir, 'health-both-bulks-wide.csv'), fullWide.join('\n'));

// Exact one-afternoon-miss report
const exact = [];
for (const p of healthPeople) {
  const timeline = allShifts.map((s) => {
    const st = p.marks[s.id]?.status || 'not_marked';
    return { ...shiftMeta[s.id], status: st, mark: p.marks[s.id] };
  });
  const misses = timeline.filter((t) => !attended(t.status));
  const afternoonMisses = misses.filter((t) => t.period === 'afternoon');
  const morningMisses = misses.filter((t) => t.period === 'morning');
  if (afternoonMisses.length === 1 && morningMisses.length === 0) {
    exact.push({ p, timeline, afternoonMisses });
  }
}

const hist = {};
for (const { afternoonMisses } of exact) {
  const k = `${afternoonMisses[0].bulk} ${afternoonMisses[0].shift_date}`;
  hist[k] = (hist[k] || 0) + 1;
}

const report = [];
report.push('Attendance detail — Health people on both bulks');
report.push('Bulks:');
report.push('  1) Morning + Afternoon · 2026-11-09 → 2026-11-11');
report.push('  2) Health');
report.push(`Generated: ${new Date().toISOString()}`);
report.push(`Health people with Mon-Wed marks: ${healthPeople.length}`);
report.push(`Present everywhere except ONE afternoon: ${exact.length}`);
report.push('Afternoon miss distribution:');
for (const [k, v] of Object.entries(hist).sort((a, b) => b[1] - a[1])) {
  report.push(`  ${k}: ${v}`);
}
report.push('');

for (const { p, timeline, afternoonMisses } of exact.sort((a, b) => a.p.name.localeCompare(b.p.name))) {
  report.push('='.repeat(72));
  report.push(`${p.code} | ${p.name} | ${p.sector} | ${p.review}`);
  report.push(`ONLY MISS: ${afternoonMisses[0].bulk} ${afternoonMisses[0].shift_date} afternoon = ${afternoonMisses[0].status}`);
  report.push('-'.repeat(72));
  for (const t of timeline) {
    const m = t.mark;
    report.push(
      `${String(t.bulkName).slice(0, 28).padEnd(28)} ${t.shift_date} ${t.period.padEnd(9)} ${String(t.status).padEnd(11)} in=${m?.checked_in_at || '-'}`,
    );
  }
  report.push('Day-mode:');
  for (const bulkId of [MON_WED, HEALTH]) {
    const bulkName = blocks.find((b) => b.id === bulkId)?.name;
    const dates = [...new Set(allShifts.filter((s) => s.block_id === bulkId).map((s) => s.shift_date))];
    for (const d of dates) {
      const am = timeline.find((t) => t.block_id === bulkId && t.shift_date === d && t.period === 'morning');
      const pm = timeline.find((t) => t.block_id === bulkId && t.shift_date === d && t.period === 'afternoon');
      const day = attended(am?.status) || attended(pm?.status) ? 'Came' : 'Missed';
      report.push(`  ${bulkName} | ${d}: AM=${am?.status || '-'} PM=${pm?.status || '-'} => ${day}`);
    }
  }
  report.push('');
}

fs.writeFileSync(path.join(outDir, 'one-afternoon-miss-detail-report.txt'), report.join('\n'));

console.log('\nAfternoon miss distribution:');
for (const [k, v] of Object.entries(hist).sort((a, b) => b[1] - a[1])) console.log(`  ${k}: ${v}`);
console.log(`\nWrote files in ${outDir}:`);
console.log('  health-both-bulks-detail-long.csv');
console.log('  health-monwed-wide.csv');
console.log('  health-both-bulks-wide.csv');
console.log('  one-afternoon-miss-detail-report.txt');
console.log('\n--- Sample first person ---');
console.log(report.slice(0, 45).join('\n'));

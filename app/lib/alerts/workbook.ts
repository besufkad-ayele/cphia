import { eat, type Filters, type Analysis } from './analytics';
import type { Workbook } from 'exceljs';

export function populateWorkbook(book: Workbook, a: Analysis, f: Filters, practice: boolean, now: number) {
  const m = a.summary;
  function sheet(name: string, headers: string[], rows: (string | number | null)[][]) {
    const s = book.addWorksheet(name, { views: [{ state: 'frozen', ySplit: 1 }] });
    s.addRow(headers);
    for (const fields of rows) s.addRow(fields);
    s.columns.forEach((column, n) => {
      column.width = Math.min(
        48,
        Math.max(15, headers[n].length + 4, ...rows.slice(0, 200).map((r) => String(r[n] ?? '').length + 3)),
      );
      column.alignment = { vertical: 'middle', wrapText: true };
    });
    s.eachRow((r, index) => {
      r.height = index === 1 ? 30 : 26;
      r.eachCell((c) => {
        c.font = {
          name: 'Calibri',
          size: 11,
          bold: index === 1,
          color: { argb: index === 1 ? 'FFFFFFFF' : 'FF20262B' },
        };
        c.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: index === 1 ? 'FF184741' : index % 2 ? 'FFF2F6F5' : 'FFFFFFFF' },
        };
      });
    });
    s.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: headers.length } };
  }
  const space = a.areas.find((g) => g.id === f.space)?.label;
  sheet(
    'Summary',
    ['Ethiopia Volunteers · ' + (practice ? 'Practice' : 'Operations'), 'Value'],
    [
      ['Generated EAT', eat(now)],
      ['From', f.from],
      ['Through', f.to],
      ['Event', f.event || 'All accessible events'],
      ['Space', space || 'All accessible spaces'],
      ['Category', f.category || 'All'],
      ['Priority', f.priority || 'All'],
      ['Status', f.status || 'All'],
      ['Reports', m.total],
      ['Previous period', a.priorStart + ' to ' + a.priorEnd],
      ['Previous reports', a.previous.total],
      ['Active', m.active],
      ['Critical active', m.critical],
      ['Awaiting closure', m.pending],
      ['Closed', m.closed],
      ['Cancelled', m.cancelled],
      ['Late acknowledgments outstanding', m.late],
      ['Confirmation overdue', m.review],
      ['Unfilled staffing requests (people)', m.need],
      ['Reopened', m.reopened],
      ['Handovers', m.handovers],
      ['Closure overrides', m.overrides],
      ['Median first response (s)', m.median],
      ['Mean first response (s)', m.mean],
      ['Median resolution (s)', m.resolution],
      ['On time', m.onTime],
      ['Missed', m.missed],
      ['On time (%)', m.rate],
    ],
  );
  for (const [title, groups] of [
    ['Spaces', a.areas],
    ['Categories', a.categories],
    ['Priorities', a.priorities],
    ['Recurring issues', a.recurring],
  ] as const)
    sheet(
      title,
      ['Group', 'Total', 'Active', 'Missed', 'On time (%)', 'Median response (s)', 'Resolved', 'Cancelled'],
      groups.map((g) => [g.label, g.total, g.active, g.missed, g.rate, g.median, g.resolved, g.cancelled]),
    );
  sheet(
    'Trend',
    ['Start EAT', 'End EAT', 'Reports', 'Missed', 'Median response (s)'],
    a.trend.map((t) => [t.label, t.until, t.total, t.missed, t.median]),
  );
  sheet(
    'Hours',
    ['Hour EAT', 'Reports excluding cancellations'],
    a.hours.map((h) => [h.hour, h.total]),
  );
  sheet(
    'Incidents',
    [
      'Reference',
      'Created EAT',
      'Space',
      'Category',
      'Priority',
      'Status',
      'First response (s)',
      'Target (s)',
      'Target result',
      'Resolution (s)',
      'Reopened',
      'Handed over',
      'Override',
    ],
    a.rows.map((r) => [
      r.reference,
      eat(r.created),
      r.area,
      r.category,
      r.priority,
      r.status,
      r.response,
      r.target,
      r.result,
      r.resolution,
      r.reopened ? 'Yes' : 'No',
      r.handover ? 'Yes' : 'No',
      r.override ? 'Yes' : 'No',
    ]),
  );
}

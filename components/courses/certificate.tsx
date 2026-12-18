import QRCode from '@/lib/course-qr';
import type { Curriculum, Enrollment } from '@/app/lib/courses/model';
import { Award } from 'lucide-react';
import { useMemo } from 'react';
export function Code({ value }: { value: string }) {
  const matrix = useMemo(() => {
    const code = new QRCode(0, 1);
    code.addData(value);
    code.make();
    return code.modules;
  }, [value]);
  return (
    <svg
      className="training-qr"
      aria-label="QR code"
      role="img"
      viewBox={[-4, -4, matrix.length + 8, matrix.length + 8].join(' ')}
      shapeRendering="crispEdges"
    >
      <rect x="-4" y="-4" width="100%" height="100%" fill="white" />
      <path
        fill="black"
        d={matrix
          .map((line, y) => line.map((dark, x) => (dark ? 'M' + x + ' ' + y + 'h1v1h-1z' : '')).join(''))
          .join('')}
      />
    </svg>
  );
}
export function Certificate({ row, c, name }: { row: Enrollment; c: Curriculum; name: string }) {
  if (!row.certificate || !row.completed_at || row.progress.revoked) return null;
  const url = row.certificate.startsWith('DEMO')
    ? ''
    : window.location.origin + '/verify/training/' + row.certificate;
  return (
    <section className="panel stack certificate">
      <Award />
      <small>Ethiopia Volunteers · Certificate of completion</small>
      <h2>{name}</h2>
      <p>Successfully completed</p>
      <h2>{c.title}</h2>
      <small>Version {c.edition?.number ?? 1}</small>
      <p>{new Date(row.completed_at).toLocaleDateString('en-GB', { timeZone: 'Africa/Addis_Ababa' })}</p>
      {c.signatory && <p>Authorized by {c.signatory}</p>}
      {url && (
        <a href={url} target="_blank" rel="noreferrer">
          <Code value={url} />
          Verify certificate
        </a>
      )}
      <small>{row.certificate}</small>
    </section>
  );
}

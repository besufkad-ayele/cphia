import QRCode from '@/lib/course-qr';
import type { Curriculum, Enrollment } from '@/app/lib/courses/model';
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
  const date = new Date(row.completed_at).toLocaleDateString('en-GB', {
    timeZone: 'Africa/Addis_Ababa',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  return (
    <section className="certificate" aria-label={`Certificate of completion for ${name}`}>
      <div className="cert-frame">
        <img className="cert-logo" src="/brand/ethiopia-landscape.png" alt="Ethiopia Volunteers" width={900} height={362} />
        <p className="cert-kind">Certificate of completion</p>
        <p className="cert-lead">This certifies that</p>
        <h2 className="cert-name">{name}</h2>
        <p className="cert-lead">has completed</p>
        <h3 className="cert-course">{c.title}</h3>
        <div className="cert-foot">
          <p>
            <span>Date</span>
            {date}
          </p>
          <p>
            <span>{c.signatory ? 'Authorized by' : 'Issued by'}</span>
            {c.signatory || 'Ethiopia Volunteers'}
          </p>
          {url && (
            <a className="cert-verify" href={url} target="_blank" rel="noreferrer">
              <Code value={url} />
              <span>Scan to verify</span>
            </a>
          )}
        </div>
        <p className="cert-code">
          Certificate {row.certificate} · Version {c.edition?.number ?? 1}
        </p>
      </div>
    </section>
  );
}

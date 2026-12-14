import { useEffect, useState, useRef } from 'react';
import type { Send } from './courses';
import type { Enrollment } from '@/app/lib/courses/model';
export function Scan({ rows, send }: { rows: { name: string; row: Enrollment }[]; send: Send }) {
  const [scanning, start] = useState(false);
  const [message, warn] = useState('');
  const video = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    if (!scanning) return;
    let stopped = false,
      stream: MediaStream | undefined,
      timer: number | undefined;
    const stop = () => stream?.getTracks().forEach((t) => t.stop());
    async function scan() {
      try {
        const Detector = (
          window as unknown as {
            BarcodeDetector: new (o: { formats: string[] }) => {
              detect: (v: HTMLVideoElement) => Promise<{ rawValue: string }[]>;
            };
          }
        ).BarcodeDetector;
        const detector = new Detector({ formats: ['qr_code'] });
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: 'environment' } },
        });
        if (stopped || !video.current) return stop();
        video.current.srcObject = stream;
        await video.current.play();
        while (!stopped && video.current) {
          const [result] = await detector.detect(video.current);
          if (stopped) return;
          if (result) {
            stop();
            start(false);
            const match = rows.find((x) => 'training:' + x.row.id === result.rawValue);
            if (!match || match.row.progress.arrival)
              return warn('No pending check-in for this QR in the filtered list.');
            if (confirm('Check in ' + match.name + '?'))
              void send({ action: 'arrive', id: match.row.id, method: 'QR' });
            return;
          }
          await new Promise((resolve) => {
            timer = window.setTimeout(resolve, 300);
          });
        }
      } catch {
        if (!stopped) {
          warn('Scanning unavailable. Use manual check-in.');
          start(false);
        }
      }
    }
    void scan();
    return () => {
      stopped = true;
      stop();
      clearTimeout(timer);
    };
  }, [scanning, rows, send]);
  return (
    <>
      <button
        onClick={() => {
          warn('');
          start(!scanning);
        }}
      >
        {scanning ? 'Stop scanning' : 'Scan attendance QR'}
      </button>
      {scanning && <video ref={video} playsInline muted className="w-full max-w-sm" />}
      {message && <p>{message}</p>}
    </>
  );
}

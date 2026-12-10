'use client';

import { useEffect, useRef, useState } from 'react';
import { toast } from 'sonner';
import { adminFetch } from '@/app/lib/admin/messages';
import { normalizeRegistrationId } from '@/app/lib/public-status';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

type ScanPerson = {
  name?: string;
  registrationId?: string;
};

type ScanResult = {
  status?: string;
  person?: ScanPerson;
  message?: string;
};

type BarcodeDetectorLike = {
  detect: (source: ImageBitmapSource) => Promise<Array<{ rawValue?: string }>>;
};

declare global {
  interface Window {
    BarcodeDetector?: new (options?: { formats?: string[] }) => BarcodeDetectorLike;
  }
}

function parseScanPayload(raw: string) {
  const text = String(raw || '').trim();
  if (!text) return '';
  const match = text.toUpperCase().match(/CPHIA-?26-?\d{6}/);
  if (match) return normalizeRegistrationId(match[0]);
  return normalizeRegistrationId(text);
}

export function AttendanceScanDialog({
  open,
  onOpenChange,
  shiftId,
  onMarked,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  shiftId: string;
  onMarked: () => Promise<void> | void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const detectorRef = useRef<BarcodeDetectorLike | null>(null);
  const rafRef = useRef<number | null>(null);
  const busyRef = useRef(false);

  const [starting, setStarting] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraHint, setCameraHint] = useState<string | null>(null);
  const [lastOk, setLastOk] = useState<string | null>(null);

  useEffect(() => {
    if (!open) {
      stopCamera();
      setCameraReady(false);
      setCameraHint(null);
      setLastOk(null);
      setStarting(false);
      setSubmitting(false);
      busyRef.current = false;
      return;
    }

    let cancelled = false;
    setLastOk(null);
    setCameraHint(null);
    setCameraReady(false);
    setStarting(true);

    async function start() {
      if (!window.isSecureContext && !/^(localhost|127\.0\.0\.1)$/i.test(window.location.hostname)) {
        if (!cancelled) {
          setCameraHint('Camera needs HTTPS (or localhost). Use the search box on this page instead.');
          setStarting(false);
        }
        return;
      }
      if (!navigator.mediaDevices?.getUserMedia) {
        if (!cancelled) {
          setCameraHint('This browser cannot open the camera. Use the search box on this page instead.');
          setStarting(false);
        }
        return;
      }
      if (typeof window.BarcodeDetector !== 'function') {
        if (!cancelled) {
          setCameraHint('Live QR is not supported in this browser. Use the search box on this page instead.');
          setStarting(false);
        }
        return;
      }

      try {
        detectorRef.current = new window.BarcodeDetector({ formats: ['qr_code'] });
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: { ideal: 'environment' } },
        });
        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        streamRef.current = stream;
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          await video.play().catch(() => undefined);
        }
        if (!cancelled) {
          setCameraReady(true);
          setStarting(false);
          tick();
        }
      } catch {
        if (!cancelled) {
          setCameraHint('Camera permission denied. Use the search box on this page instead.');
          setStarting(false);
        }
      }
    }

    void start();
    return () => {
      cancelled = true;
      stopCamera();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, shiftId]);

  function stopCamera() {
    if (rafRef.current != null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    detectorRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  }

  function tick() {
    rafRef.current = requestAnimationFrame(async () => {
      const video = videoRef.current;
      const detector = detectorRef.current;
      if (video && detector && video.readyState >= 2 && !busyRef.current) {
        try {
          const codes = await detector.detect(video);
          const raw = codes[0]?.rawValue;
          if (raw) {
            const parsed = parseScanPayload(raw);
            if (parsed) await submitCode(parsed);
          }
        } catch {
          // Keep looping; transient detect failures are normal.
        }
      }
      if (streamRef.current) tick();
    });
  }

  async function submitCode(raw: string) {
    const registrationId = parseScanPayload(raw);
    if (!registrationId || !shiftId || busyRef.current) return;
    busyRef.current = true;
    setSubmitting(true);
    try {
      const payload = await adminFetch<ScanResult>('/api/admin/attendance/scan', {
        method: 'POST',
        body: JSON.stringify({ shiftId, registrationId }),
      });
      const label = payload.person?.name || payload.person?.registrationId || registrationId;
      const status = payload.status || 'present';
      setLastOk(`${label} → ${status}`);
      toast.success(`${label} → ${status}`);
      await onMarked();
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : 'Scan failed');
    } finally {
      setSubmitting(false);
      window.setTimeout(() => {
        busyRef.current = false;
      }, 900);
    }
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) stopCamera();
        onOpenChange(next);
      }}
    >
      <DialogContent className="gap-0 overflow-hidden border-white/10 bg-zinc-950 p-0 text-zinc-100 sm:max-w-md">
        <div className="border-b border-white/10 px-4 py-3">
          <DialogHeader className="gap-1 text-left">
            <DialogTitle className="text-white">Scan volunteer ID</DialogTitle>
            <DialogDescription className="text-zinc-400">
              Point the camera at the badge QR. Keep this open to scan many people.
            </DialogDescription>
          </DialogHeader>
        </div>

        <div className="grid gap-3 p-4">
          <div className="relative overflow-hidden rounded-xl border border-white/10 bg-black">
            <video
              ref={videoRef}
              className="aspect-[4/3] w-full object-cover"
              muted
              playsInline
            />
            {!cameraReady ? (
              <div className="absolute inset-0 grid place-items-center bg-black/70 px-4 text-center text-sm text-zinc-300">
                {starting ? 'Starting camera…' : cameraHint || 'Camera unavailable'}
              </div>
            ) : null}
            {cameraReady && submitting ? (
              <div className="absolute inset-x-0 bottom-0 bg-black/70 px-3 py-2 text-center text-sm text-[#e7c15a]">
                Marking…
              </div>
            ) : null}
            <div className="pointer-events-none absolute inset-0 ring-1 ring-inset ring-[#e7c15a]/35" />
          </div>

          {cameraHint && cameraReady === false && !starting ? (
            <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-100">
              {cameraHint}
            </p>
          ) : null}

          {lastOk ? (
            <p className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-100">
              Last: {lastOk}
            </p>
          ) : null}
        </div>

        <DialogFooter className="border-t border-white/10 p-4 sm:justify-stretch">
          <Button
            type="button"
            variant="outline"
            className="w-full border-white/15 bg-white/5 text-white"
            onClick={() => onOpenChange(false)}
          >
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

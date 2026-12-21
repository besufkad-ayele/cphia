'use client';

import { useEffect, useRef, useState } from 'react';
import { MapPin, User } from 'lucide-react';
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
  id?: string;
  name?: string;
  registrationId?: string;
  sector?: string;
  photoUrl?: string | null;
  assignedSpace?: string;
  captainName?: string;
};

type ScanPreview = {
  suggestedStatus: 'present' | 'late';
  currentStatus: string | null;
  person: ScanPerson;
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
  const pendingRef = useRef(false);

  const [starting, setStarting] = useState(false);
  const [lookingUp, setLookingUp] = useState(false);
  const [saving, setSaving] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const [cameraHint, setCameraHint] = useState<string | null>(null);
  const [pending, setPending] = useState<ScanPreview | null>(null);
  const [manualId, setManualId] = useState('');
  const [lastOk, setLastOk] = useState<string | null>(null);

  useEffect(() => {
    pendingRef.current = Boolean(pending);
  }, [pending]);

  useEffect(() => {
    if (!open) {
      stopCamera();
      setCameraReady(false);
      setCameraHint(null);
      setPending(null);
      setManualId('');
      setLastOk(null);
      setStarting(false);
      setLookingUp(false);
      setSaving(false);
      busyRef.current = false;
      pendingRef.current = false;
      return;
    }

    let cancelled = false;
    setLastOk(null);
    setPending(null);
    setCameraHint(null);
    setCameraReady(false);
    setStarting(true);

    async function start() {
      if (!window.isSecureContext && !/^(localhost|127\.0\.0\.1)$/i.test(window.location.hostname)) {
        if (!cancelled) {
          setCameraHint('Camera needs HTTPS (or localhost). Enter the badge ID below instead.');
          setStarting(false);
        }
        return;
      }
      if (!navigator.mediaDevices?.getUserMedia) {
        if (!cancelled) {
          setCameraHint('This browser cannot open the camera. Enter the badge ID below instead.');
          setStarting(false);
        }
        return;
      }
      if (typeof window.BarcodeDetector !== 'function') {
        if (!cancelled) {
          setCameraHint('Live QR is not supported in this browser. Enter the badge ID below instead.');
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
          setCameraHint('Camera permission denied. Enter the badge ID below instead.');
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
      if (video && detector && video.readyState >= 2 && !busyRef.current && !pendingRef.current) {
        try {
          const codes = await detector.detect(video);
          const raw = codes[0]?.rawValue;
          if (raw) {
            const parsed = parseScanPayload(raw);
            if (parsed) await lookupCode(parsed);
          }
        } catch {
          // Keep looping; transient detect failures are normal.
        }
      }
      if (streamRef.current) tick();
    });
  }

  async function lookupCode(raw: string) {
    const registrationId = parseScanPayload(raw);
    if (!registrationId || !shiftId || busyRef.current) return;
    busyRef.current = true;
    setLookingUp(true);
    try {
      const payload = await adminFetch<ScanPreview>('/api/admin/attendance/scan', {
        method: 'POST',
        body: JSON.stringify({ shiftId, registrationId, preview: true }),
      });
      setPending(payload);
      setManualId('');
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : 'Lookup failed');
    } finally {
      setLookingUp(false);
      window.setTimeout(() => {
        busyRef.current = false;
      }, 600);
    }
  }

  async function confirmStatus(status: 'present' | 'late' | 'excused' | 'absent') {
    const registrationId = pending?.person.registrationId;
    if (!registrationId || !shiftId || saving) return;
    setSaving(true);
    try {
      const payload = await adminFetch<ScanResult>('/api/admin/attendance/scan', {
        method: 'POST',
        body: JSON.stringify({ shiftId, registrationId, status }),
      });
      const label = payload.person?.name || payload.person?.registrationId || registrationId;
      setLastOk(`${label} → ${status}`);
      toast.success(`${label} marked ${status}`);
      setPending(null);
      await onMarked();
    } catch (reason) {
      toast.error(reason instanceof Error ? reason.message : 'Could not save attendance');
    } finally {
      setSaving(false);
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
              Scan a QR badge or enter the ID, then choose Present, Late, Excused, or Absent.
            </DialogDescription>
          </DialogHeader>
        </div>

        <div className="grid gap-3 p-4">
          {pending ? (
            <div className="grid gap-3 rounded-2xl border border-[#e7c15a]/40 bg-black/40 p-4">
              <div className="flex items-start gap-3">
                {pending.person.photoUrl ? (
                  <img
                    src={pending.person.photoUrl}
                    alt={pending.person.name || 'Volunteer'}
                    className="h-24 w-20 shrink-0 rounded-xl border border-white/15 object-cover object-top"
                  />
                ) : (
                  <div className="grid h-24 w-20 shrink-0 place-items-center rounded-xl border border-white/15 bg-white/5 text-zinc-400">
                    <User className="size-6" />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <p className="text-base font-semibold text-white">{pending.person.name || 'Volunteer'}</p>
                  <p className="font-mono text-sm text-[#e7c15a]">{pending.person.registrationId}</p>
                  {pending.person.sector ? (
                    <p className="mt-1 text-xs text-zinc-300">{pending.person.sector}</p>
                  ) : null}
                  {pending.person.assignedSpace ? (
                    <p className="mt-1 flex items-center gap-1 text-xs text-emerald-300">
                      <MapPin className="size-3.5 shrink-0" />
                      {pending.person.assignedSpace}
                      {pending.person.captainName ? ` · ${pending.person.captainName}` : ''}
                    </p>
                  ) : null}
                  <p className="mt-1.5 text-[11px] text-zinc-400">
                    Current: <span className="capitalize text-zinc-200">{pending.currentStatus || 'Unmarked'}</span>
                    {' · '}Suggested: <span className="capitalize text-[#e7c15a]">{pending.suggestedStatus}</span>
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <Button
                  type="button"
                  disabled={saving}
                  className="h-10 bg-emerald-600 text-white hover:bg-emerald-500"
                  onClick={() => void confirmStatus('present')}
                >
                  Present
                </Button>
                <Button
                  type="button"
                  disabled={saving}
                  className="h-10 bg-amber-500 text-zinc-950 hover:bg-amber-400"
                  onClick={() => void confirmStatus('late')}
                >
                  Late
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={saving}
                  className="h-10 border-sky-400/40 bg-sky-500/15 text-sky-200 hover:bg-sky-500/25"
                  onClick={() => void confirmStatus('excused')}
                >
                  Excused
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  disabled={saving}
                  className="h-10 border-rose-400/40 bg-rose-500/15 text-rose-200 hover:bg-rose-500/25"
                  onClick={() => void confirmStatus('absent')}
                >
                  Absent
                </Button>
              </div>
              <Button
                type="button"
                variant="ghost"
                disabled={saving}
                className="h-9 text-zinc-300"
                onClick={() => setPending(null)}
              >
                Cancel / Scan another
              </Button>
            </div>
          ) : (
            <>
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
                {cameraReady && lookingUp ? (
                  <div className="absolute inset-x-0 bottom-0 bg-black/70 px-3 py-2 text-center text-sm text-[#e7c15a]">
                    Looking up volunteer…
                  </div>
                ) : null}
                <div className="pointer-events-none absolute inset-0 ring-1 ring-inset ring-[#e7c15a]/35" />
              </div>

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void lookupCode(manualId);
                }}
                className="flex gap-2"
              >
                <input
                  type="text"
                  value={manualId}
                  onChange={(e) => setManualId(e.target.value)}
                  placeholder="Enter ID (e.g. CPHIA-26-945824)"
                  className="h-10 flex-1 rounded-xl border border-white/15 bg-black/40 px-3 text-sm text-white outline-none placeholder:text-zinc-500 focus:border-[#e7c15a]/60"
                />
                <Button type="submit" disabled={lookingUp || !manualId.trim()} className="h-10">
                  {lookingUp ? 'Checking…' : 'Look up'}
                </Button>
              </form>
            </>
          )}

          {lastOk ? (
            <p className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 py-2 text-sm text-emerald-100">
              Last saved: {lastOk}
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

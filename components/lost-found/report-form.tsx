'use client';

import { useEffect, useRef, useState } from 'react';
import { prepareUploadFile } from '@/app/lib/prepare-upload';
import { IMAGE_ACCEPT } from '@/app/lib/uploads';
import { uploadFileDirect } from '@/app/lib/storage/direct-upload';
import { LOST_FOUND_CATEGORIES, LOST_FOUND_CATEGORY_LABELS } from '@/app/lib/lost-found/shared';
import { Button } from '@/components/ui/button';

type Cohort = { id: string; name: string; code: string };

export function LostFoundReportForm({
  endpoint,
  uploadIntentUrl,
  cohorts,
  onSaved,
}: {
  endpoint: string;
  uploadIntentUrl: string;
  cohorts?: Cohort[];
  onSaved: () => void | Promise<void>;
}) {
  const [cohortId, setCohortId] = useState(cohorts?.[0]?.id || '');
  const [reportType, setReportType] = useState<'lost' | 'found'>('found');
  const [participantName, setParticipantName] = useState('');
  const [itemCategory, setItemCategory] = useState<(typeof LOST_FOUND_CATEGORIES)[number]>('other');
  const [description, setDescription] = useState('');
  const [location, setLocation] = useState('');
  const [occurredOn, setOccurredOn] = useState(new Date().toISOString().slice(0, 10));
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoPreviewUrl, setPhotoPreviewUrl] = useState<string | null>(null);
  const [preparingPhoto, setPreparingPhoto] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedReferenceCode, setSavedReferenceCode] = useState<string | null>(null);
  const photoInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!photo) {
      setPhotoPreviewUrl(null);
      return;
    }

    const previewUrl = URL.createObjectURL(photo);
    setPhotoPreviewUrl(previewUrl);
    return () => URL.revokeObjectURL(previewUrl);
  }, [photo]);

  async function choosePhoto(file: File | null) {
    setError(null);
    setPhoto(null);
    if (!file) return;
    setPreparingPhoto(true);
    try {
      const prepared = await prepareUploadFile(file, { imagesOnly: true, compress: true });
      if ('error' in prepared) {
        setError(prepared.message);
        return;
      }
      setPhoto(prepared.file);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not prepare the photo.');
    } finally {
      setPreparingPhoto(false);
    }
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (reportType === 'found' && !photo) {
      setError('Attach a clear photo when reporting a found item.');
      return;
    }
    setBusy(true);
    setError(null);
    setSavedReferenceCode(null);
    try {
      let photoPath: string | undefined;
      if (photo) {
        const uploaded = await uploadFileDirect({
          file: photo,
          slot: 'lostFound',
          intentUrl: uploadIntentUrl,
          objectPrefix: `lost-found-${crypto.randomUUID()}`,
          extraIntentBody: cohortId ? { cohortId } : undefined,
        });
        photoPath = uploaded.path;
      }

      const response = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(cohortId ? { cohortId } : {}),
          reportType,
          ...(reportType === 'lost' && participantName.trim() ? { participantName: participantName.trim() } : {}),
          itemCategory,
          description,
          location,
          occurredOn,
          ...(photoPath ? { photoPath } : {}),
        }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message || 'Could not submit the report.');

      setSavedReferenceCode(typeof payload.referenceCode === 'string' ? payload.referenceCode : null);
      setDescription('');
      setLocation('');
      setParticipantName('');
      setPhoto(null);
      if (photoInputRef.current) photoInputRef.current.value = '';
      await onSaved();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not submit the report.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <form className="grid gap-4 rounded-2xl border border-white/10 bg-black/25 p-5" onSubmit={(event) => void submit(event)}>
      {cohorts ? (
        <label className="grid gap-1 text-sm text-zinc-300">
          Event
          <select
            className="h-11 rounded-xl border border-white/10 bg-zinc-950 px-3 text-white"
            value={cohortId}
            onChange={(event) => setCohortId(event.target.value)}
            required
          >
            <option value="">Choose an event</option>
            {cohorts.map((cohort) => (
              <option key={cohort.id} value={cohort.id}>{cohort.code} · {cohort.name}</option>
            ))}
          </select>
        </label>
      ) : null}
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-sm text-zinc-300">
          Report type
          <select
            className="h-11 rounded-xl border border-white/10 bg-zinc-950 px-3 text-white"
            value={reportType}
            onChange={(event) => setReportType(event.target.value as 'lost' | 'found')}
          >
            <option value="found">Volunteer found an item</option>
            <option value="lost">Participant reported a lost item</option>
          </select>
        </label>
        <label className="grid gap-1 text-sm text-zinc-300">
          Item category
          <select
            className="h-11 rounded-xl border border-white/10 bg-zinc-950 px-3 text-white"
            value={itemCategory}
            onChange={(event) => setItemCategory(event.target.value as (typeof LOST_FOUND_CATEGORIES)[number])}
          >
            {LOST_FOUND_CATEGORIES.map((category) => (
              <option key={category} value={category}>{LOST_FOUND_CATEGORY_LABELS[category]}</option>
            ))}
          </select>
        </label>
      </div>
      {reportType === 'lost' ? (
        <label className="grid gap-1 text-sm text-zinc-300">
          Participant name (optional)
          <input
            className="h-11 rounded-xl border border-white/10 bg-zinc-950 px-3 text-white"
            value={participantName}
            onChange={(event) => setParticipantName(event.target.value)}
            maxLength={160}
          />
        </label>
      ) : null}
      <label className="grid gap-2 text-sm text-zinc-300">
        <span>{reportType === 'found' ? 'Item photo (required for found items)' : 'Item photo (optional)'}</span>
        <input
          className="rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-white file:mr-3 file:rounded-lg file:border-0 file:bg-white/10 file:px-3 file:py-2"
          type="file"
          accept={IMAGE_ACCEPT}
          ref={photoInputRef}
          required={reportType === 'found'}
          onChange={(event) => void choosePhoto(event.target.files?.[0] ?? null)}
        />
        {photoPreviewUrl ? (
          <img src={photoPreviewUrl} alt="Preview of the item photo" className="h-56 w-full rounded-xl bg-black/40 object-contain" />
        ) : null}
      </label>
      {preparingPhoto ? <p className="text-sm text-zinc-400">Preparing photo…</p> : null}
      {photo ? <p className="text-sm text-zinc-400">Ready to upload: {photo.name}</p> : null}
      {reportType === 'found' && !photo && !preparingPhoto ? (
        <p className="text-sm text-amber-200">Attach a clear photo so volunteers can help identify the item.</p>
      ) : null}
      <label className="grid gap-1 text-sm text-zinc-300">
        Describe the item
        <textarea
          className="min-h-24 rounded-xl border border-white/10 bg-zinc-950 px-3 py-2 text-white"
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          placeholder="Include details that can help the desk verify ownership. This is private to Lost & Found staff."
          minLength={5}
          maxLength={2000}
          required
        />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1 text-sm text-zinc-300">
          Where was it lost or found?
          <input
            className="h-11 rounded-xl border border-white/10 bg-zinc-950 px-3 text-white"
            value={location}
            onChange={(event) => setLocation(event.target.value)}
            placeholder="Exact area or nearby landmark (private)"
            minLength={2}
            maxLength={240}
            required
          />
        </label>
        <label className="grid gap-1 text-sm text-zinc-300">
          Date lost or found
          <input
            className="h-11 rounded-xl border border-white/10 bg-zinc-950 px-3 text-white"
            type="date"
            value={occurredOn}
            onChange={(event) => setOccurredOn(event.target.value)}
            required
          />
        </label>
      </div>
      {error ? <p className="text-sm text-rose-300" role="alert">{error}</p> : null}
      {savedReferenceCode ? (
        <p className="rounded-xl border border-emerald-400/20 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-100" role="status">
          Report saved. Reference ID: <strong>{savedReferenceCode}</strong>
        </p>
      ) : null}
      <p className="text-xs text-zinc-500">
        Reports are visible to approved volunteers in this event and authorized Lost &amp; Found staff. Avoid recording unnecessary personal details.
      </p>
      <Button type="submit" className="h-11 w-fit" disabled={busy || preparingPhoto || (Boolean(cohorts) && !cohortId)}>
        {busy ? 'Submitting…' : 'Submit report'}
      </Button>
    </form>
  );
}

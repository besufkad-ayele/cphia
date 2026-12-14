'use client';

import { FormEvent, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { LOST_FOUND_CATEGORIES, LOST_FOUND_CATEGORY_LABELS } from '@/app/lib/lost-found/shared';
import { LostFoundReportForm } from '@/components/lost-found/report-form';
import { href } from '@/lib/app-href';

type Report = {
  id: string;
  reference_code: string;
  report_type: 'lost' | 'found';
  item_category: keyof typeof LOST_FOUND_CATEGORY_LABELS;
  description: string;
  location: string;
  occurred_on: string;
  status: string;
  participant_name: string | null;
  photoUrl: string | null;
  created_at: string;
};

type FoundItem = {
  id: string;
  reference_code: string;
  item_category: keyof typeof LOST_FOUND_CATEGORY_LABELS;
  description: string;
  location: string;
  occurred_on: string;
  status: string;
  photoUrl: string | null;
};

type PortalLostFoundData = {
  configured: boolean;
  reports: Report[];
  foundItems: FoundItem[];
};

function statusLabel(status: string) {
  return status.replace(/_/g, ' ');
}

export default function PortalLostFoundPage() {
  const router = useRouter();
  const [data, setData] = useState<PortalLostFoundData | null>(null);
  const [searchText, setSearchText] = useState('');
  const [selectedCategory, setSelectedCategory] = useState('');
  const [hasSearched, setHasSearched] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function load(query = '', category = '') {
    const params = new URLSearchParams();
    if (query.trim()) params.set('q', query.trim());
    if (category) params.set('category', category);
    const response = await fetch(`/api/portal/lost-found${params.size ? `?${params}` : ''}`);
    if (response.status === 401) {
      router.replace(href('/portal/login'));
      return;
    }
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.message || 'Could not load Lost & Found.');
    setData(payload as PortalLostFoundData);
    setError(null);
  }

  useEffect(() => {
    load().catch((reason: Error) => setError(reason.message));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (searchText.trim().length < 2 && !selectedCategory) {
      setError('Enter at least two search characters or choose a category.');
      return;
    }
    setHasSearched(true);
    try {
      await load(searchText, selectedCategory);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not search found items.');
    }
  }

  return (
    <main className="grid gap-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-wide text-amber-200">Volunteer portal</p>
          <h1 className="font-display text-3xl text-white">Lost &amp; Found</h1>
          <p className="mt-1 max-w-2xl text-sm text-zinc-400">
            Search found-item reports when helping a participant, record new items, and track reports you submitted.
          </p>
        </div>
        <Link href={href('/portal')} className="text-sm text-amber-200 underline">Back to portal</Link>
      </header>

      {error ? <p className="rounded-xl border border-rose-400/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-200" role="alert">{error}</p> : null}
      {!data ? <p className="text-sm text-zinc-400">Loading Lost &amp; Found…</p> : null}
      {data && !data.configured ? (
        <p className="rounded-xl border border-amber-400/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-100">
          Lost &amp; Found has not been configured for your event yet. Please contact the event desk.
        </p>
      ) : null}

      {data?.configured ? (
        <>
          <section className="grid gap-3">
            <div>
              <h2 className="text-xl font-semibold text-white">Search found items</h2>
              <p className="mt-1 text-sm text-zinc-400">
                Use details provided by the participant to search this event’s active found-item reports. Results, locations, and photos are for volunteer assistance only.
              </p>
            </div>
            <form className="grid gap-3 rounded-2xl border border-white/10 bg-black/25 p-4 sm:grid-cols-[1fr_220px_auto]" onSubmit={(event) => void search(event)}>
              <label className="grid gap-1 text-sm text-zinc-300">
                Keywords
                <input
                  className="h-11 rounded-xl border border-white/10 bg-zinc-950 px-3 text-white"
                  value={searchText}
                  onChange={(event) => setSearchText(event.target.value)}
                  placeholder="Item ID, color, brand, description, or area"
                  maxLength={100}
                />
              </label>
              <label className="grid gap-1 text-sm text-zinc-300">
                Category
                <select
                  className="h-11 rounded-xl border border-white/10 bg-zinc-950 px-3 text-white"
                  value={selectedCategory}
                  onChange={(event) => setSelectedCategory(event.target.value)}
                >
                  <option value="">All categories</option>
                  {LOST_FOUND_CATEGORIES.map((category) => (
                    <option key={category} value={category}>{LOST_FOUND_CATEGORY_LABELS[category]}</option>
                  ))}
                </select>
              </label>
              <button type="submit" className="h-11 self-end rounded-xl bg-amber-300 px-5 font-semibold text-zinc-950">
                Search
              </button>
            </form>

            {hasSearched ? (
              <div className="grid gap-3">
                {data.foundItems.map((item) => (
                  <article key={item.id} className="grid gap-4 rounded-2xl border border-white/10 bg-black/25 p-4 md:grid-cols-[minmax(0,1.2fr)_minmax(260px,1fr)]">
                    {item.photoUrl ? (
                      <img src={item.photoUrl} alt={`Photo of ${LOST_FOUND_CATEGORY_LABELS[item.item_category] || 'found item'}`} className="h-64 w-full rounded-xl bg-black/40 object-contain md:h-80" />
                    ) : (
                      <div className="grid h-64 place-items-center rounded-xl bg-zinc-900 text-sm text-zinc-500 md:h-80">No item photo</div>
                    )}
                    <div className="grid content-start gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="font-medium text-white">{LOST_FOUND_CATEGORY_LABELS[item.item_category] || 'Found item'}</h3>
                        <span className="rounded-full bg-white/10 px-2 py-1 text-xs capitalize text-amber-200">{statusLabel(item.status)}</span>
                      </div>
                      <p className="text-sm font-semibold tracking-wide text-amber-200">Item ID · {item.reference_code}</p>
                      <p className="text-sm text-zinc-300">{item.description}</p>
                      <p className="text-sm text-zinc-400">Found near {item.location} · {item.occurred_on}</p>
                    </div>
                  </article>
                ))}
                {!data.foundItems.length ? (
                  <p className="rounded-xl border border-white/10 bg-black/20 p-4 text-sm text-zinc-400">
                    No active found-item reports match. Try another description or category, or record the participant’s lost-item report for follow-up.
                  </p>
                ) : null}
              </div>
            ) : null}
          </section>

          <section className="grid gap-3">
            <div>
              <h2 className="text-xl font-semibold text-white">Record an item</h2>
              <p className="mt-1 text-sm text-zinc-400">
                Log an item a volunteer found, or record a participant’s lost-item report if there is no match yet.
              </p>
            </div>
            <LostFoundReportForm
              endpoint="/api/portal/lost-found"
              uploadIntentUrl="/api/portal/lost-found/upload-intent"
              onSaved={async () => {
                await load(searchText, selectedCategory);
                if (searchText.trim().length >= 2 || selectedCategory) setHasSearched(true);
              }}
            />
          </section>

          <section className="grid gap-3">
            <h2 className="text-xl font-semibold text-white">Reports you submitted</h2>
            {data.reports.map((report) => (
              <article key={report.id} className="grid gap-3 rounded-2xl border border-white/10 bg-black/25 p-4 sm:grid-cols-[minmax(0,1fr)_minmax(220px,0.7fr)]">
                {report.photoUrl ? <img src={report.photoUrl} alt="Photo of reported item" className="h-48 w-full rounded-xl bg-black/40 object-contain" /> : null}
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-medium text-white">
                      {report.report_type === 'lost' ? 'Participant-reported lost item' : 'Found item'} · {LOST_FOUND_CATEGORY_LABELS[report.item_category] || 'Item'}
                    </h3>
                    <span className="rounded-full bg-white/10 px-2 py-1 text-xs capitalize text-amber-200">{statusLabel(report.status)}</span>
                  </div>
                  <p className="mt-2 text-sm font-semibold tracking-wide text-amber-200">Item ID · {report.reference_code}</p>
                  {report.participant_name ? <p className="mt-2 text-sm text-zinc-300">Participant: {report.participant_name}</p> : null}
                  <p className="mt-2 text-sm text-zinc-300">{report.description}</p>
                  <p className="mt-1 text-sm text-zinc-400">{report.location} · {report.occurred_on}</p>
                </div>
              </article>
            ))}
            {!data.reports.length ? <p className="text-sm text-zinc-500">You have not submitted any reports yet.</p> : null}
          </section>
        </>
      ) : null}
    </main>
  );
}

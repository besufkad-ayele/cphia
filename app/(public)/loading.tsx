import { VolunteersLoader } from '@/components/brand/volunteers-loader';

export default function PublicLoading() {
  return (
    <main className="grid min-h-dvh place-items-center bg-[#fbfaf6] p-4" aria-busy="true" aria-live="polite">
      <VolunteersLoader size="lg" label="Loading U-Report Volunteers" />
    </main>
  );
}

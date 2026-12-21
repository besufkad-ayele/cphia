import { BrandLoader } from '@/components/brand/brand-loader';

export default function PublicLoading() {
  return (
    <main className="grid min-h-dvh place-items-center bg-[#0b2217] p-4" aria-busy="true" aria-live="polite">
      <BrandLoader size="lg" label="Loading Ethiopia Volunteers" />
    </main>
  );
}

import { BrandLoader } from '@/components/brand/brand-loader';

export default function RegisterLoading() {
  return (
    <main className="grid min-h-screen place-items-center bg-muted/40 p-4" aria-busy="true" aria-live="polite">
      <BrandLoader size="lg" label="Loading volunteer registration" />
    </main>
  );
}

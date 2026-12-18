import { BrandLoader } from '@/components/brand/brand-loader';

export default function AdminLoginLoading() {
  return (
    <main className="grid min-h-screen place-items-center bg-primary p-4" aria-busy="true" aria-live="polite">
      <BrandLoader size="lg" label="Loading admin sign in" />
    </main>
  );
}

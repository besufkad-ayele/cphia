import { ThemeToggle } from '@/components/theme-toggle';
import { notFound } from 'next/navigation';
import { AlertCenter } from '@/components/alerts/center';
export default async function Preview({ searchParams }: { searchParams: Promise<{ role?: string }> }) {
  if (process.env.NODE_ENV !== 'development' || process.env.TRACKING_MODE !== 'sample') notFound();
  const { role } = await searchParams;
  return (
    <div className="admin-dark min-h-screen p-4 md:p-6">
      <div className="mb-3 flex justify-end"><ThemeToggle /></div>
      <AlertCenter key={role} practice desk previewRole={role} />
    </div>
  );
}

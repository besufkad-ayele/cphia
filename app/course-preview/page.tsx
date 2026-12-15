import { ThemeToggle } from '@/components/theme-toggle';
import { notFound } from 'next/navigation';
import { Practice } from './practice';

export default function CoursePreview() {
  if (process.env.NODE_ENV !== 'development' || process.env.TRACKING_MODE !== 'sample') notFound();
  return (
    <div className="admin-dark min-h-screen p-4 md:p-6">
      <div className="mb-3 flex justify-end"><ThemeToggle /></div>
      <Practice />
    </div>
  );
}

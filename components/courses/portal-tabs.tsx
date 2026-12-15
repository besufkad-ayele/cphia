'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { href } from '@/lib/app-href';

export function PortalTabs() {
  const path = usePathname();
  if (path === '/portal/login') return null;
  return (
    <>
      <nav
        aria-label="Volunteer"
        className="mb-6 flex gap-1 rounded-xl border border-white/10 bg-black/25 p-1"
      >
        {['Overview', 'Courses', 'Forms', 'Alerts', 'Translate'].map((name, index) => {
          const url = index ? '/portal/' + name.toLowerCase() : '/portal';
          return (
            <Link
              key={url}
              href={href(url)}
              aria-current={path === url ? 'page' : undefined}
              className="flex-1 rounded-lg py-2 text-center text-sm text-zinc-300 aria-[current=page]:bg-amber-200 aria-[current=page]:font-semibold aria-[current=page]:text-black"
            >
              {name}
            </Link>
          );
        })}
      </nav>
      {path !== '/portal/alerts' && (
        <Link
          href={href('/portal/alerts?new=1')}
          aria-label="SOS · Report an incident"
          className="fixed z-40 right-4 bottom-[calc(1rem+env(safe-area-inset-bottom))] rounded-full border border-rose-300 bg-rose-700 px-5 py-3 text-sm font-bold text-white shadow-lg"
        >
          SOS
        </Link>
      )}
    </>
  );
}

'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { ClipboardList, GraduationCap, Languages, LayoutDashboard, PanelLeftClose, PanelLeftOpen, Siren } from 'lucide-react';
import { href } from '@/lib/app-href';
import { cn } from '@/lib/utils';

const tabs = [
  { name: 'Overview', url: '/portal', icon: LayoutDashboard },
  { name: 'Courses', url: '/portal/courses', icon: GraduationCap },
  { name: 'Forms', url: '/portal/forms', icon: ClipboardList },
  { name: 'Alerts', url: '/portal/alerts', icon: Siren },
  { name: 'Translate', url: '/portal/translate', icon: Languages },
];

export function PortalTabs() {
  const path = usePathname();
  const [expanded, setExpanded] = useState(false);
  if (path === '/portal/login') return null;
  const Toggle = expanded ? PanelLeftClose : PanelLeftOpen;
  return (
    <>
      <aside className={cn(
        'fixed inset-x-3 bottom-[calc(0.625rem+env(safe-area-inset-bottom))] z-30 rounded-xl bg-zinc-950/95',
        'md:sticky md:inset-x-auto md:top-0 md:bottom-auto md:h-dvh md:shrink-0 md:overflow-y-auto md:rounded-none md:border-r md:border-white/10 md:p-3 print:hidden',
        expanded ? 'md:w-52' : 'md:w-[92px]',
      )}>
        <button
          type="button"
          className="mb-4 hidden h-11 w-full items-center justify-center gap-3 rounded-xl hover:bg-white/10 md:flex"
          aria-label={expanded ? 'Collapse sidebar' : 'Expand sidebar'}
          aria-expanded={expanded}
          aria-controls="volunteer-navigation"
          onClick={() => setExpanded(!expanded)}
        >
          <Toggle size={20} aria-hidden />
          {expanded && 'Volunteer'}
        </button>
        <nav id="volunteer-navigation" aria-label="Volunteer"
          className="flex gap-1 rounded-xl border border-white/10 bg-black/25 p-1 md:flex-col">
          {tabs.map(({ name, url, icon: Icon }) => (
            <Link
              key={url}
              href={href(url)}
              title={name}
              aria-current={path === url || (url !== '/portal' && path.startsWith(url + '/')) ? 'page' : undefined}
              className={cn(
                'flex min-h-11 flex-1 flex-col items-center justify-center gap-1 rounded-lg py-2 text-xs text-zinc-300 hover:bg-white/5 md:flex-none md:gap-1 md:text-[11px]',
                'min-w-0 max-[365px]:text-[10px] aria-[current=page]:font-semibold',
                expanded && 'md:flex-row md:justify-start md:gap-3 md:px-3 md:text-sm',
              )}
            >
              <Icon size={19} aria-hidden />
              <span>{name}</span>
            </Link>
          ))}
          {/* on phones SOS docks into the bar, so it never covers a page's own buttons */}
          {path !== '/portal/alerts' && (
            <Link
              href={href('/portal/alerts?new=1')}
              aria-label="SOS · Report an incident"
              className="flex min-h-11 shrink-0 items-center justify-center self-center rounded-full bg-rose-700 px-3.5 text-sm font-bold text-white md:hidden"
            >
              SOS
            </Link>
          )}
        </nav>
      </aside>
      {path !== '/portal/alerts' && (
        <Link
          href={href('/portal/alerts?new=1')}
          aria-label="SOS · Report an incident"
          className="fixed bottom-[calc(1rem+env(safe-area-inset-bottom))] right-4 z-40 hidden rounded-full border border-rose-300 bg-rose-700 px-5 py-3 text-sm font-bold text-white shadow-lg md:block"
        >
          SOS
        </Link>
      )}
    </>
  );
}

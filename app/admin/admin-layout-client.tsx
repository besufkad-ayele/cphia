'use client';

import { LocationPrompt } from '@/components/tracking/prompt';
import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { AdminShell } from '@/components/admin/admin-shell';
import type { PermissionKey } from '@/app/lib/admin/permissions';

export default function AdminLayoutClient({ children, sampleCourses }: { children: React.ReactNode; sampleCourses: boolean }) {
  const pathname = usePathname();
  const [admin, setAdmin] = useState<{
    fullName: string;
    email: string;
    role: string;
    roleKey: string;
    permissions: PermissionKey[];
  } | null>(null);

  useEffect(() => {
    document.documentElement.classList.add('admin-dark');
    return () => {
      document.documentElement.classList.remove('admin-dark');
    };
  }, []);

  useEffect(() => {
    if (pathname === '/admin/login') return;
    let cancelled = false;
    fetch('/api/admin/me')
      .then(async (response) => {
        if (cancelled) return null;
        // Only a real auth rejection should bounce to login — network/DB blips keep the desk open.
        if (response.status === 401) {
          window.location.replace('/admin/login');
          return null;
        }
        return response.ok ? response.json() : null;
      })
      .then((payload) => {
        if (cancelled || !payload?.email) return;
        setAdmin({
          fullName: payload.fullName,
          email: payload.email,
          role: payload.role,
          roleKey: payload.roleKey || payload.role,
          permissions: Array.isArray(payload.permissions) ? payload.permissions : [],
        });
      })
      .catch(() => null);
    return () => {
      cancelled = true;
    };
  }, [pathname]);

  return (
    <>
      {pathname === '/admin/login' ? (
        children
      ) : (
        <AdminShell
          sampleCourses={sampleCourses}
          name={admin?.fullName || 'Admin'}
          email={admin?.email || ''}
          role={admin?.role || 'admin'}
          roleKey={admin?.roleKey || admin?.role || 'admin'}
          permissions={admin?.permissions ?? null}
        >
          {admin && <LocationPrompt view="lead" />}
          {children}
        </AdminShell>
      )}
    </>
  );
}

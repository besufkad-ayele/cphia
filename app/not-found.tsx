import type { Metadata } from 'next';
import Link from 'next/link';
import { StatusScreen, statusButtonClass } from '@/components/status/status-screen';

export const metadata: Metadata = {
  title: 'Page not found · Ethiopia Volunteers',
  description: 'This address is not part of the Ethiopia Volunteers site.',
};

export default function NotFound() {
  return (
    <StatusScreen
      code="404 · Page not found"
      title="This page isn't here."
      description="The address may be mistyped, or the page may have moved. You can still register to volunteer or check your status."
    >
      <Link href="/" className={statusButtonClass()}>
        Back to home
      </Link>
      <Link href="/register" className={statusButtonClass('ghost')}>
        Register as a volunteer
      </Link>
    </StatusScreen>
  );
}

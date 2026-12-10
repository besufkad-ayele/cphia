'use client';

import { Download, Smartphone } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { usePwaInstall, type PwaApp } from '@/components/pwa/use-pwa-install';
import { cn } from '@/lib/utils';

export function InstallAppButton({
  app,
  label,
  detailed = true,
  className,
  variant = 'outline',
}: {
  app: PwaApp;
  label?: string;
  detailed?: boolean;
  className?: string;
  variant?: 'outline' | 'ghost' | 'default';
}) {
  const { ready, installed, canPrompt, ios, install } = usePwaInstall(app);
  const text = label || (app === 'admin' ? 'Install desk app' : 'Install portal app');

  if (!ready || installed) return null;

  return (
    <Button
      type="button"
      variant={variant}
      className={cn(
        detailed ? 'h-10 w-full justify-start gap-2' : 'size-11',
        className,
      )}
      onClick={() => {
        if (canPrompt) {
          void install().then((result) => {
            if (result.ok) toast.success('App install started');
          });
          return;
        }
        if (ios) {
          toast.message('Add to Home Screen', {
            description: 'Tap Share, then “Add to Home Screen” to install this app.',
          });
          return;
        }
        toast.message('Install not ready yet', {
          description: 'Open this page in Chrome/Edge on your phone, or use the browser menu → Install app.',
        });
      }}
      aria-label={text}
    >
      {ios ? <Smartphone className="size-4 shrink-0" /> : <Download className="size-4 shrink-0" />}
      {detailed ? text : <span className="sr-only">{text}</span>}
    </Button>
  );
}

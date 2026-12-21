'use client';

import { useState } from 'react';
import { Download, Smartphone } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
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
  const { ready, installed, canPrompt, ios, secure, install } = usePwaInstall();
  const [helpOpen, setHelpOpen] = useState(false);
  const appName = { admin: 'COP 32 Admin', leads: 'COP 32 Leads', portal: 'COP 32 Volunteer' }[app];
  const text = label || { admin: 'Install Admin app', leads: 'Install Leads app', portal: 'Install Volunteer app' }[app];

  if (!ready || installed) return null;

  return (
    <>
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
              else if (result.reason === 'unavailable') setHelpOpen(true);
            });
            return;
          }
          setHelpOpen(true);
        }}
        aria-label={text}
      >
        {ios ? <Smartphone className="size-4 shrink-0" /> : <Download className="size-4 shrink-0" />}
        {detailed ? text : <span className="sr-only">{text}</span>}
      </Button>

      <Dialog open={helpOpen} onOpenChange={setHelpOpen}>
        <DialogContent className="gap-0 overflow-hidden border-white/10 bg-zinc-950 p-0 text-zinc-100 sm:max-w-md">
          <div className="border-b border-white/10 px-4 py-3">
            <DialogHeader className="gap-1 text-left">
              <DialogTitle className="text-white">Install {appName}</DialogTitle>
              <DialogDescription className="text-zinc-400">
                {!secure
                  ? 'Open the HTTPS version of this site before installing.'
                  : ios
                    ? 'Use Safari to add this app to your Home Screen.'
                    : 'Use your browser menu if the install prompt has not appeared yet.'}
              </DialogDescription>
            </DialogHeader>
          </div>

          <div className="grid gap-3 p-4 text-sm text-zinc-300">
            {!secure ? (
              <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-amber-100">
                You are on <span className="font-mono">http://</span> (LAN IP). Browsers block the automatic
                install prompt until the site is served over HTTPS or localhost.
              </p>
            ) : null}

            {ios ? (
              <ol className="list-decimal space-y-2 pl-5">
                <li>In Safari, tap <strong className="text-white">Share</strong>. It may be under More (…).</li>
                <li>Choose <strong className="text-white">Add to Home Screen</strong>.</li>
                <li>Enable <strong className="text-white">Open as Web App</strong> if shown, then tap <strong className="text-white">Add</strong>.</li>
              </ol>
            ) : (
              <ol className="list-decimal space-y-2 pl-5">
                <li>Open the browser menu (⋮ or ⋯).</li>
                <li>
                  Tap <strong className="text-white">Install app</strong> or{' '}
                  <strong className="text-white">Add to Home screen</strong>.
                </li>
                <li>Confirm — {appName} is added with its own icon.</li>
              </ol>
            )}
          </div>

          <DialogFooter className="border-t border-white/10 p-4 sm:justify-stretch">
            <Button
              type="button"
              variant="outline"
              className="w-full border-white/15 bg-white/5 text-white"
              onClick={() => setHelpOpen(false)}
            >
              Got it
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

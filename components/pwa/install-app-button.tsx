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
  const { ready, installed, canPrompt, ios, secure, install } = usePwaInstall(app);
  const [helpOpen, setHelpOpen] = useState(false);
  const text = label || (app === 'admin' ? 'Install desk app' : 'Install portal app');
  const appName = app === 'admin' ? 'CPHIA Desk' : 'CPHIA Volunteer';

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
                  ? 'One-tap install needs HTTPS. On this phone network you can still add it from the browser menu.'
                  : ios
                    ? 'iPhone/iPad does not show an install button. Add it from Share.'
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
                <li>Tap the <strong className="text-white">Share</strong> button in Safari.</li>
                <li>Choose <strong className="text-white">Add to Home Screen</strong>.</li>
                <li>Confirm — {appName} opens like an app with its own icon.</li>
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

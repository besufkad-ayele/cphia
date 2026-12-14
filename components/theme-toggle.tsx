'use client';

import { Moon, Sun } from 'lucide-react';
import { useEffect } from 'react';

const key = 'cphia.theme';

function apply(dark: boolean) {
  document.documentElement.dataset.workspaceTheme = dark ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#101113' : '#eff8f6');
}

export function ThemeToggle() {
  useEffect(() => {
    apply(document.documentElement.dataset.workspaceTheme === 'dark');
    function sync(event: StorageEvent) {
      if (event.key === key || event.key === null) apply(event.newValue === 'dark');
    }
    window.addEventListener('storage', sync);
    return () => window.removeEventListener('storage', sync);
  }, []);

  function toggle() {
    const dark = document.documentElement.dataset.workspaceTheme !== 'dark';
    apply(dark);
    try {
      localStorage.setItem(key, dark ? 'dark' : 'light');
    } catch {
      // Switching still works for this page when browser storage is disabled.
    }
  }

  return (
    <button type="button" className="theme-switch print:hidden" onClick={toggle}>
      <span className="to-dark">
        <Moon size={19} aria-hidden /><span className="sr-only">Switch to dark mode</span>
      </span>
      <span className="to-light">
        <Sun size={19} aria-hidden /><span className="sr-only">Switch to light mode</span>
      </span>
    </button>
  );
}

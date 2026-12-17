import { useEffect, useState } from 'react';
import { installMode } from '@/lib/install';

// Fired once per page load, often before React renders: keep the event.
let deferredPrompt = null;
const listeners = new Set();
const notify = () => listeners.forEach((fn) => fn());

if (typeof window !== 'undefined') {
  window.addEventListener('beforeinstallprompt', (event) => {
    // Suppresses the browser's own install banner.
    event.preventDefault();
    deferredPrompt = event;
    notify();
  });
  window.addEventListener('appinstalled', () => {
    deferredPrompt = null;
    notify();
  });
}

const isStandalone = () =>
  window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone === true;

const currentMode = () =>
  installMode({
    userAgent: navigator.userAgent,
    maxTouchPoints: navigator.maxTouchPoints,
    standalone: isStandalone(),
    hasPrompt: Boolean(deferredPrompt),
  });

export function useInstall() {
  const [mode, setMode] = useState(currentMode);
  useEffect(() => {
    const update = () => setMode(currentMode());
    listeners.add(update);
    return () => listeners.delete(update);
  }, []);

  const prompt = async () => {
    const event = deferredPrompt;
    if (!event) return;
    // A prompt works once, whatever the answer.
    deferredPrompt = null;
    await event.prompt();
    notify();
  };

  return { mode, prompt };
}

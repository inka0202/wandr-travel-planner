import { useEffect } from 'react';

const SHOW_MS = 4000;

// The live region stays in the page, so screen readers announce each new message.
export function Toast({ message, onDone }) {
  useEffect(() => {
    if (!message) return undefined;
    const timer = setTimeout(onDone, SHOW_MS);
    return () => clearTimeout(timer);
  }, [message, onDone]);

  return (
    <div
      role="status"
      className="pointer-events-none fixed inset-x-0 bottom-6 z-50 flex justify-center px-4"
    >
      {message && (
        <p className="rounded-lg border border-l-4 border-navy-100 border-l-orange-600 bg-white px-4 py-3 text-sm font-medium text-navy-900 shadow-lift">
          {message}
        </p>
      )}
    </div>
  );
}

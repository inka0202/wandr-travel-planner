import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import clsx from 'clsx';

const SHOW_MS = 4000;
const WITH_ACTION_MS = 8000;

// The live region stays in the page, so screen readers announce each new message.
export function Toast({ message, action, onDone }) {
  useEffect(() => {
    if (!message) return undefined;
    const timer = setTimeout(onDone, action ? WITH_ACTION_MS : SHOW_MS);
    return () => clearTimeout(timer);
  }, [message, action, onDone]);

  return (
    <div
      role="status"
      className="pointer-events-none fixed inset-x-0 bottom-6 z-50 flex justify-center px-4"
    >
      {message && (
        <p
          className={clsx(
            'flex items-center gap-4 rounded-lg border border-l-4 border-navy-100 border-l-orange-600 bg-white px-4 py-3 text-sm font-medium text-navy-900 shadow-lift',
            action && 'pointer-events-auto',
          )}
        >
          {message}
          {action && (
            <Link
              to={action.to}
              className="inline-flex min-h-11 items-center font-semibold text-orange-700 underline hover:text-orange-800"
            >
              {action.label}
            </Link>
          )}
        </p>
      )}
    </div>
  );
}

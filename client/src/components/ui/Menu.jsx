import { useEffect, useId, useRef, useState } from 'react';
import { MoreHorizontal } from 'lucide-react';
import clsx from 'clsx';

// A disclosure, not role="menu": plain buttons in Tab order, so no arrow-key handling is needed.
// align: 'end' opens towards the left (button at the right edge), 'start' towards the right.
export function Menu({ label, items, className, align = 'end' }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef(null);
  const buttonRef = useRef(null);
  const listId = useId();

  useEffect(() => {
    if (!open) return undefined;
    const onPointer = (event) => {
      if (!rootRef.current?.contains(event.target)) setOpen(false);
    };
    document.addEventListener('pointerdown', onPointer);
    return () => document.removeEventListener('pointerdown', onPointer);
  }, [open]);

  const onKeyDown = (event) => {
    if (event.key !== 'Escape' || !open) return;
    event.stopPropagation();
    setOpen(false);
    buttonRef.current?.focus();
  };

  const onBlur = (event) => {
    if (!rootRef.current?.contains(event.relatedTarget)) setOpen(false);
  };

  return (
    // eslint-disable-next-line jsx-a11y/no-static-element-interactions -- Esc for the buttons inside
    <div
      ref={rootRef}
      className={clsx('relative', className)}
      onKeyDown={onKeyDown}
      onBlur={onBlur}
    >
      <button
        ref={buttonRef}
        type="button"
        aria-label={label}
        aria-expanded={open}
        aria-controls={listId}
        onClick={() => setOpen((v) => !v)}
        className="inline-flex size-11 items-center justify-center rounded-full text-navy-500 hover:bg-navy-50 hover:text-navy-900 focus:outline-none focus:ring-2 focus:ring-orange-600"
      >
        <MoreHorizontal size={20} aria-hidden="true" />
      </button>
      {/* Above sticky bars like the trip tabs (z-20), below the navbar (z-30). */}
      <ul
        id={listId}
        hidden={!open}
        className={clsx(
          'absolute top-full z-[25] mt-1 min-w-48 rounded-xl border border-navy-100 bg-white py-1 shadow-lift',
          align === 'start' ? 'left-0' : 'right-0',
        )}
      >
        {items.map((item) => (
          <li key={item.label}>
            <button
              type="button"
              disabled={item.disabled}
              onClick={() => {
                setOpen(false);
                item.onSelect();
              }}
              className={clsx(
                'flex min-h-11 w-full items-center px-4 text-left text-sm font-medium hover:bg-navy-50 disabled:cursor-not-allowed disabled:text-navy-300 disabled:hover:bg-transparent',
                item.danger ? 'text-red-700' : 'text-navy-900',
              )}
            >
              {item.label}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

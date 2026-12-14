import { useEffect, useRef } from 'react';
import clsx from 'clsx';

// A modal <dialog>: the page behind is inert, focus stays inside, a click outside does nothing.
// Esc only calls onEscape; without it, Esc does nothing.
export function Dialog({ open, onEscape, labelledBy, className, children }) {
  const ref = useRef(null);

  useEffect(() => {
    const dialog = ref.current;
    if (open && !dialog.open) dialog.showModal();
    if (!open && dialog.open) dialog.close();
  }, [open]);

  const handleCancel = (event) => {
    event.preventDefault();
    onEscape?.();
  };

  // Some browsers close it anyway on a repeated Esc: open it again while it should be open.
  const handleClose = () => {
    if (open) ref.current.showModal();
  };

  return (
    <dialog
      ref={ref}
      aria-labelledby={labelledBy}
      onCancel={handleCancel}
      onClose={handleClose}
      className={clsx(
        'w-full max-w-md rounded-2xl bg-white p-6 shadow-lift backdrop:bg-navy-900/60',
        className,
      )}
    >
      {children}
    </dialog>
  );
}

import { useEffect, useRef } from 'react';
import clsx from 'clsx';

// A modal <dialog>: the page behind is inert, focus stays inside, a click outside does nothing.
// Esc only calls onEscape; without it, Esc does nothing.
// sheet: a bottom sheet on phones, and on md+ a side panel ('side') or a centred box ('center').
export function Dialog({ open, onEscape, labelledBy, className, sheet, children }) {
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
        'bg-white p-6 shadow-lift backdrop:bg-navy-900/60',
        !sheet && 'w-full max-w-md rounded-2xl',
        sheet &&
          'mb-0 max-h-[85dvh] w-full max-w-none overflow-y-auto rounded-t-2xl md:max-h-[90dvh] md:max-w-md',
        sheet === 'side' && 'md:my-0 md:mr-0 md:h-dvh md:max-h-none md:rounded-none',
        sheet === 'center' && 'md:mb-auto md:rounded-2xl',
        className,
      )}
    >
      {children}
    </dialog>
  );
}

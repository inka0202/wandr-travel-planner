import { useId } from 'react';
import { Dialog } from './Dialog';
import { Button } from './Button';

// Esc counts as the safe choice (onCancel).
export function ConfirmDialog({
  open,
  title,
  text,
  confirmLabel,
  cancelLabel,
  onConfirm,
  onCancel,
  confirmVariant = 'danger',
  busy = false,
}) {
  const titleId = useId();
  return (
    <Dialog open={open} onEscape={onCancel} labelledBy={titleId}>
      <h2 id={titleId} className="mb-3 font-serif text-2xl text-navy-900">
        {title}
      </h2>
      <p className="text-navy-700">{text}</p>
      <div className="mt-6 flex flex-col gap-3 sm:flex-row-reverse">
        <Button variant={confirmVariant} className="min-h-11" disabled={busy} onClick={onConfirm}>
          {confirmLabel}
        </Button>
        <Button variant="secondary" className="min-h-11" onClick={onCancel}>
          {cancelLabel}
        </Button>
      </div>
    </Dialog>
  );
}

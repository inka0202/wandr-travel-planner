import { useCallback } from 'react';
import { deleteTrip } from '@/api/trips';
import { useAction } from '@/hooks/useAction';
import { Dialog } from '@/components/ui/Dialog';
import { Button } from '@/components/ui/Button';
import { MESSAGES } from '@/lib/messages';
import { collaboratorCount } from '@/lib/tripView';

const codeOf = (err) => err?.response?.data?.error?.code;

export default function DeleteTripDialog({ trip, open, onClose, onDeleted }) {
  const remove = useCallback(async () => {
    try {
      await deleteTrip(trip._id);
    } catch (err) {
      if (codeOf(err) !== 'TRIP_NOT_FOUND') throw err;
    }
    onDeleted();
  }, [trip._id, onDeleted]);
  const { status, run } = useAction(remove);
  const deleting = status === 'pending';

  const close = () => {
    if (!deleting) onClose();
  };

  const people = collaboratorCount(trip);
  const titleId = `delete-trip-${trip._id}`;

  return (
    <Dialog open={open} onEscape={close} labelledBy={titleId}>
      <h2 id={titleId} className="mb-3 font-serif text-2xl text-navy-900">
        {MESSAGES.DELETE_TRIP_TITLE}
      </h2>
      <p className="text-navy-700">{people ? MESSAGES.M50a(people) : MESSAGES.M50}</p>
      {status === 'failed' && (
        <p role="alert" className="mt-3 text-sm text-red-700">
          {MESSAGES.M49}
        </p>
      )}
      <div className="mt-6 flex flex-col gap-3 sm:flex-row-reverse">
        <Button variant="danger" className="min-h-11" onClick={run} disabled={deleting}>
          {deleting ? MESSAGES.DELETING : MESSAGES.DELETE_TRIP}
        </Button>
        <Button variant="secondary" className="min-h-11" onClick={close} disabled={deleting}>
          {MESSAGES.CANCEL}
        </Button>
      </div>
    </Dialog>
  );
}

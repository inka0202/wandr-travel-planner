import { useId, useState } from 'react';
import { Dialog } from '@/components/ui/Dialog';
import { Button } from '@/components/ui/Button';
import { useOnline } from '@/hooks/useOnline';
import { moveTrip } from '@/api/folders';
import { sortFolders } from '@/lib/folders';
import { errorMessage, MESSAGES } from '@/lib/messages';
import { FolderNameDialog } from './FolderNameDialog';

const codeOf = (err) => err?.response?.data?.error?.code;
// After these the list is out of date: close and reload.
const GONE = new Set(['FOLDER_NOT_FOUND', 'TRIP_NOT_FOUND', 'PLUS_REQUIRED']);
const UNSORTED = '';

export function MoveToFolderDialog({ trip, folders, onClose, onMoved, onFolderCreated, onGone }) {
  const online = useOnline();
  const [selected, setSelected] = useState(trip.folderId ?? UNSORTED);
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const titleId = useId();
  const name = useId();

  const move = async () => {
    if (busy) return;
    setBusy(true);
    setError(null);
    const folderId = selected || null;
    try {
      await moveTrip(trip._id, folderId);
      onMoved(trip._id, folderId);
    } catch (err) {
      setBusy(false);
      if (GONE.has(codeOf(err))) return onGone(errorMessage(err, { on: 'folders' }));
      setError(errorMessage(err, { on: 'folders' }));
    }
  };

  const close = () => {
    if (!busy) onClose();
  };

  const created = (folder) => {
    setCreating(false);
    onFolderCreated(folder);
    setSelected(folder._id);
  };

  const options = [
    ...sortFolders(folders).map((f) => ({ value: f._id, label: f.name })),
    { value: UNSORTED, label: MESSAGES.UNSORTED },
  ];

  return (
    <Dialog open onEscape={close} labelledBy={titleId} sheet="center">
      <h2 id={titleId} className="mb-4 font-serif text-2xl text-navy-900">
        {MESSAGES.MOVE_TO_FOLDER}
      </h2>
      <fieldset aria-labelledby={titleId}>
        <ul className="-mx-2 max-h-[45dvh] overflow-y-auto">
          {options.map((option) => (
            <li key={option.value || 'unsorted'}>
              <label className="flex min-h-11 cursor-pointer items-center gap-3 rounded-lg px-2 hover:bg-navy-50">
                <input
                  type="radio"
                  name={name}
                  value={option.value}
                  checked={selected === option.value}
                  onChange={() => setSelected(option.value)}
                  className="text-orange-600 focus:ring-orange-600"
                />
                <span className="min-w-0 truncate text-navy-900">{option.label}</span>
              </label>
            </li>
          ))}
        </ul>
      </fieldset>
      <button
        type="button"
        onClick={() => setCreating(true)}
        disabled={!online || busy}
        className="mt-2 min-h-11 text-sm font-semibold text-orange-700 hover:text-orange-800 disabled:text-navy-300"
      >
        {MESSAGES.NEW_FOLDER_IN_LIST}
      </button>
      {!online && (
        <p role="status" className="mt-3 text-sm text-navy-700">
          {MESSAGES.OFFLINE}
        </p>
      )}
      {error && (
        <p role="alert" className="mt-3 text-sm text-red-700">
          {error}
        </p>
      )}
      <div className="mt-6 flex flex-col gap-3 sm:flex-row-reverse">
        <Button className="min-h-11" onClick={move} disabled={busy || !online}>
          {busy ? MESSAGES.MOVING : MESSAGES.MOVE}
        </Button>
        <Button variant="secondary" className="min-h-11" onClick={close} disabled={busy}>
          {MESSAGES.CANCEL}
        </Button>
      </div>
      {creating && (
        <FolderNameDialog onClose={() => setCreating(false)} onSaved={created} onGone={onGone} />
      )}
    </Dialog>
  );
}

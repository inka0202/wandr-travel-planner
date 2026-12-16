import { useId, useState } from 'react';
import { Dialog } from '@/components/ui/Dialog';
import { Button } from '@/components/ui/Button';
import { FormField } from '@/components/ui/FormField';
import { useAuth } from '@/contexts/AuthContext';
import { useOnline } from '@/hooks/useOnline';
import { createFolder, renameFolder } from '@/api/folders';
import { nameError } from '@/lib/folders';
import { errorMessage, MESSAGES } from '@/lib/messages';

const codeOf = (err) => err?.response?.data?.error?.code;

// Create (no `folder`) or rename. Mounted per opening, so the field starts fresh.
export function FolderNameDialog({ folder, onClose, onSaved, onGone }) {
  const { plan } = useAuth();
  const online = useOnline();
  const max = plan?.fixed.folderNameMaxChars;
  const [name, setName] = useState(folder?.name ?? '');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const titleId = useId();
  const fieldId = useId();
  const renaming = Boolean(folder);

  const submit = async (event) => {
    event.preventDefault();
    if (busy) return;
    const invalid = nameError(name, max);
    if (invalid) return setError(invalid);
    setBusy(true);
    setError(null);
    try {
      const saved = renaming
        ? await renameFolder(folder._id, name.trim())
        : await createFolder(name.trim());
      onSaved(saved);
    } catch (err) {
      setBusy(false);
      if (codeOf(err) === 'FOLDER_NOT_FOUND' || codeOf(err) === 'PLUS_REQUIRED') {
        return onGone(errorMessage(err));
      }
      setError(errorMessage(err, { on: 'folders', folderNameMaxChars: max }));
    }
  };

  const close = () => {
    if (!busy) onClose();
  };

  let submitLabel = renaming ? MESSAGES.SAVE : MESSAGES.CREATE;
  if (busy) submitLabel = renaming ? MESSAGES.SAVING : MESSAGES.CREATING;

  return (
    <Dialog open onEscape={close} labelledBy={titleId} sheet="center">
      <form onSubmit={submit} noValidate>
        <h2 id={titleId} className="mb-4 font-serif text-2xl text-navy-900">
          {renaming ? MESSAGES.RENAME_FOLDER_TITLE : MESSAGES.NEW_FOLDER}
        </h2>
        <FormField
          id={fieldId}
          label={MESSAGES.FOLDER_NAME_LABEL}
          placeholder={MESSAGES.FOLDER_NAME_PLACEHOLDER}
          value={name}
          onChange={(e) => setName(e.target.value)}
          error={error}
          autoComplete="off"
        />
        {!online && (
          <p role="status" className="mt-3 text-sm text-navy-700">
            {MESSAGES.OFFLINE}
          </p>
        )}
        <div className="mt-6 flex flex-col gap-3 sm:flex-row-reverse">
          <Button type="submit" className="min-h-11" disabled={busy || !online}>
            {submitLabel}
          </Button>
          <Button
            type="button"
            variant="secondary"
            className="min-h-11"
            onClick={close}
            disabled={busy}
          >
            {MESSAGES.CANCEL}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

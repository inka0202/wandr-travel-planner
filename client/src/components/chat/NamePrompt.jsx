import { useId, useState } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { updateAccount } from '@/api/account';
import { Dialog } from '@/components/ui/Dialog';
import { Button } from '@/components/ui/Button';
import { FormField } from '@/components/ui/FormField';
import { normalizeDisplayName } from '@/lib/account';
import { MESSAGES, errorMessage } from '@/lib/messages';

export function NamePrompt({ open, onClose }) {
  const { updateUser } = useAuth();
  const titleId = useId();
  const [name, setName] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  const value = normalizeDisplayName(name);

  const save = async (event) => {
    event.preventDefault();
    if (!value || saving) return;
    setSaving(true);
    setError(null);
    try {
      updateUser(await updateAccount({ displayName: value }));
      onClose();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onEscape={onClose} labelledBy={titleId}>
      <form onSubmit={save} className="space-y-4" noValidate>
        <p id={titleId} className="text-navy-900">
          {MESSAGES.NAME_PROMPT}
        </p>
        <FormField
          label={MESSAGES.DISPLAY_NAME}
          name="chat-display-name"
          hint={MESSAGES.DISPLAY_NAME_HINT}
          maxLength={60}
          value={name}
          error={error}
          onChange={(event) => setName(event.target.value)}
        />
        <div className="flex justify-end gap-3">
          <Button type="button" variant="secondary" className="min-h-11" onClick={onClose}>
            {MESSAGES.NAME_PROMPT_CANCEL}
          </Button>
          <Button type="submit" className="min-h-11" disabled={!value || saving}>
            {MESSAGES.NAME_PROMPT_SAVE}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

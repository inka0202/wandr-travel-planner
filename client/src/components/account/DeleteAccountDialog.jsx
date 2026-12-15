import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { useAction } from '@/hooks/useAction';
import { deleteAccount } from '@/api/account';
import { Dialog } from '@/components/ui/Dialog';
import { Button } from '@/components/ui/Button';
import { FormField } from '@/components/ui/FormField';
import { deleteOutcome, deleteTexts } from '@/lib/account';
import { MESSAGES } from '@/lib/messages';

export default function DeleteAccountDialog({ open, onClose }) {
  const { user, plan, trips, logout, refreshUser } = useAuth();
  const navigate = useNavigate();

  // The shared-trip count in M31a may be older than this visit.
  useEffect(() => {
    if (open) refreshUser();
  }, [open, refreshUser]);
  const [password, setPassword] = useState('');
  const [message, setMessage] = useState(null);

  const remove = useCallback(async () => {
    setMessage(null);
    let outcome;
    try {
      await deleteAccount(password);
      outcome = deleteOutcome(null);
    } catch (err) {
      outcome = deleteOutcome(err);
    }
    if (!outcome.logout) {
      setMessage(outcome.message);
      return;
    }
    // Leave the protected page first, or clearing the user would send it to /login.
    navigate('/', { replace: true, state: { notice: outcome.notice } });
    await logout();
  }, [password, logout, navigate]);
  const { status, run } = useAction(remove);
  const deleting = status === 'pending';

  const close = () => {
    if (deleting) return;
    setPassword('');
    setMessage(null);
    onClose();
  };

  const texts = deleteTexts(user, plan?.key, trips?.sharedOwned);

  return (
    <Dialog open={open} onEscape={close} labelledBy="delete-title">
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (password) run();
        }}
        noValidate
      >
        <h2 id="delete-title" className="mb-3 font-serif text-2xl text-navy-900">
          {MESSAGES.DELETE_TITLE}
        </h2>
        {texts.map((text) => (
          <p key={text} className="mb-4 text-navy-700">
            {text}
          </p>
        ))}
        <FormField
          label="Password"
          name="delete-password"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          disabled={deleting}
          error={message}
        />
        <div className="mt-6 flex flex-col gap-3 sm:flex-row-reverse">
          <Button
            type="submit"
            variant="danger"
            className="min-h-11"
            disabled={!password || deleting}
          >
            {deleting ? MESSAGES.DELETING : MESSAGES.DELETE_CONFIRM}
          </Button>
          <Button
            type="button"
            variant="secondary"
            className="min-h-11"
            onClick={close}
            disabled={deleting}
          >
            {MESSAGES.CANCEL}
          </Button>
        </div>
      </form>
    </Dialog>
  );
}

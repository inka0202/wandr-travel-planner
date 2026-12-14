import { useCallback, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { useAction } from '@/hooks/useAction';
import { updateAccount } from '@/api/account';
import { Dialog } from '@/components/ui/Dialog';
import { Button } from '@/components/ui/Button';
import { TermsCheckbox } from '@/components/auth/TermsCheckbox';
import { showsTermsModal } from '@/lib/account';
import { MESSAGES, errorMessage } from '@/lib/messages';

// Existing accounts confirm the terms once. Continue or Log out are the only ways out.
export default function TermsModal() {
  const { user, updateUser, logout } = useAuth();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [ticked, setTicked] = useState(false);

  const accept = useCallback(
    async () => updateUser(await updateAccount({ termsAccepted: true })),
    [updateUser],
  );
  const { status, error, run } = useAction(accept);

  const handleLogout = async () => {
    await logout();
    navigate('/', { replace: true });
  };

  return (
    <Dialog open={showsTermsModal(user, pathname)} labelledBy="terms-title">
      <h2 id="terms-title" className="mb-3 font-serif text-2xl text-navy-900">
        {MESSAGES.TERMS_TITLE}
      </h2>
      <p className="mb-4 text-navy-700">{MESSAGES.TERMS_TEXT}</p>
      <TermsCheckbox
        id="terms-modal"
        checked={ticked}
        onChange={(event) => setTicked(event.target.checked)}
      />
      {status === 'failed' && (
        <p role="alert" className="mt-4 text-sm text-red-700">
          {errorMessage(error)}
        </p>
      )}
      <div className="mt-6 flex flex-col gap-3 sm:flex-row-reverse">
        <Button
          variant="primary"
          className="min-h-11"
          disabled={!ticked || status === 'pending'}
          onClick={() => run()}
        >
          {MESSAGES.TERMS_CONTINUE}
        </Button>
        <Button variant="ghost" className="min-h-11" onClick={handleLogout}>
          {MESSAGES.TERMS_LOG_OUT}
        </Button>
      </div>
    </Dialog>
  );
}

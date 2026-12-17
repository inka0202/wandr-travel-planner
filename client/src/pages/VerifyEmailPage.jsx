import { useCallback } from 'react';
import { Link } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { useAction } from '@/hooks/useAction';
import { useLinkToken } from '@/hooks/useLinkToken';
import { verifyEmail } from '@/api/auth';
import { Button } from '@/components/ui/Button';
import { buttonClasses } from '@/components/ui/buttonClasses';
import { ResendVerification } from '@/components/auth/ResendVerification';
import { MESSAGES, errorMessage } from '@/lib/messages';

const isTokenInvalid = (err) => err?.response?.data?.error?.code === 'TOKEN_INVALID';

// Logged out, login picks the landing page by account type.
const goOn = (user) => {
  const partner = user?.accountType === 'partner';
  return (
    <Link
      to={!user ? '/login' : partner ? '/reports' : '/trips'}
      className={buttonClasses({ variant: 'primary' })}
    >
      {partner ? MESSAGES.GO_TO_REPORTS : MESSAGES.GO_TO_TRIPS}
    </Link>
  );
};

// Opening the link sends nothing: only pressing Confirm uses the token, so email scanners
// that open links can't use it up.
export default function VerifyEmailPage() {
  const token = useLinkToken();
  const { user, refreshUser } = useAuth();

  const confirm = useCallback(async () => {
    await verifyEmail(token);
    // Confirms the link's account; if that's this session, the banner goes at once.
    if (user) await refreshUser();
  }, [token, user, refreshUser]);
  const { status, error, run } = useAction(confirm, { once: true, isFinal: isTokenInvalid });

  let body;
  if (!token) {
    body = <p>{MESSAGES.LINK_INCOMPLETE}</p>;
  } else if (status === 'done') {
    body = (
      <>
        <p className="mb-6">{MESSAGES.VERIFY_DONE}</p>
        {goOn(user)}
      </>
    );
  } else if (status === 'failed' && isTokenInvalid(error)) {
    body = (
      <>
        <p className="mb-6">{errorMessage(error, { loggedIn: Boolean(user) })}</p>
        {user && !user.emailVerified && <ResendVerification />}
        {user?.emailVerified && goOn(user)}
      </>
    );
  } else {
    body = (
      <>
        {status === 'failed' && (
          <p className="mb-4 text-red-700">{errorMessage(error, { on: 'authToken' })}</p>
        )}
        <Button variant="primary" onClick={() => run()} disabled={status === 'pending'}>
          {status === 'pending' ? 'Confirming…' : MESSAGES.VERIFY_CONFIRM}
        </Button>
      </>
    );
  }

  return (
    <div className="mx-auto mt-16 max-w-md px-4">
      <div className="rounded-2xl bg-white p-8 shadow-card">
        <h1 className="mb-6 font-serif text-3xl text-navy-900">{MESSAGES.VERIFY_TITLE}</h1>
        <div role="status" className="text-navy-700">
          {body}
        </div>
      </div>
    </div>
  );
}

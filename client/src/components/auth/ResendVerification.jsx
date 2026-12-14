import { useEffect } from 'react';
import { useAuth } from '@/contexts/AuthContext';
import { useAction } from '@/hooks/useAction';
import { resendVerification } from '@/api/auth';
import { Button } from '@/components/ui/Button';
import { MESSAGES, errorMessage } from '@/lib/messages';

const codeOf = (err) => err?.response?.data?.error?.code;

export function ResendVerification({ className }) {
  const { user, refreshUser } = useAuth();
  const { status, error, run } = useAction(resendVerification);

  // Already confirmed elsewhere: /me hides the banner and the button.
  const alreadyVerified = status === 'failed' && codeOf(error) === 'ALREADY_VERIFIED';
  useEffect(() => {
    if (alreadyVerified) refreshUser();
  }, [alreadyVerified, refreshUser]);

  const result =
    status === 'done'
      ? MESSAGES.VERIFY_RESENT(user.email)
      : status === 'failed'
        ? errorMessage(error, { on: 'resendVerification' })
        : null;

  return (
    <div className={className}>
      <Button
        variant="secondary"
        size="sm"
        className="min-h-11"
        onClick={() => run()}
        disabled={status === 'pending'}
        aria-busy={status === 'pending'}
      >
        {status === 'pending' ? 'Sending…' : MESSAGES.RESEND_VERIFICATION}
      </Button>
      <p role="status" className="mt-1 text-sm">
        {result}
      </p>
    </div>
  );
}

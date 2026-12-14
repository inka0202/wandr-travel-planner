import { useCallback } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { useAuth } from '@/contexts/AuthContext';
import { useAction } from '@/hooks/useAction';
import { useLinkToken } from '@/hooks/useLinkToken';
import { resetPassword } from '@/api/auth';
import { FormField } from '@/components/ui/FormField';
import { Button } from '@/components/ui/Button';
import { MESSAGES, errorMessage } from '@/lib/messages';

const isTokenInvalid = (err) => err?.response?.data?.error?.code === 'TOKEN_INVALID';

const passwordRules = {
  required: 'Password is required',
  minLength: { value: 8, message: 'At least 8 characters' },
  maxLength: { value: 128, message: 'Maximum 128 characters' },
};

// Like the verify page, opening the link sends nothing: the token goes only with the form.
export default function ResetPasswordPage() {
  const token = useLinkToken();
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const {
    register,
    handleSubmit,
    getValues,
    formState: { errors },
  } = useForm({ mode: 'onBlur' });

  const reset = useCallback(
    async ({ password }) => {
      await resetPassword(token, password);
      // The reset logged out every session, this one included.
      if (user) await logout();
      navigate('/login', { replace: true, state: { notice: 'passwordReset' } });
    },
    [token, user, logout, navigate],
  );
  const { status, error, run } = useAction(reset, { once: true, isFinal: isTokenInvalid });

  let body;
  if (!token) {
    body = <p role="status">{MESSAGES.LINK_INCOMPLETE}</p>;
  } else if (status === 'failed' && isTokenInvalid(error)) {
    body = (
      <div role="status">
        <p className="mb-4">{errorMessage(error, { on: 'resetPassword' })}</p>
        <Link
          to="/forgot-password"
          className="font-medium text-orange-700 underline hover:text-orange-800"
        >
          {MESSAGES.REQUEST_NEW_LINK}
        </Link>
      </div>
    );
  } else {
    body = (
      <form onSubmit={handleSubmit((data) => run(data))} className="space-y-4" noValidate>
        <FormField
          label="New password"
          type="password"
          autoComplete="new-password"
          hint="At least 8 characters."
          error={errors.password?.message}
          {...register('password', passwordRules)}
        />
        <FormField
          label="Repeat new password"
          type="password"
          autoComplete="new-password"
          error={errors.repeat?.message}
          {...register('repeat', {
            required: 'Repeat the new password',
            validate: (value) => value === getValues('password') || MESSAGES.PASSWORDS_DONT_MATCH,
          })}
        />

        {status === 'failed' && (
          <div
            role="alert"
            className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
          >
            {errorMessage(error, { on: 'resetPassword' })}
          </div>
        )}

        <Button type="submit" variant="primary" fullWidth disabled={status === 'pending'}>
          {status === 'pending' ? 'Saving…' : MESSAGES.RESET_SUBMIT}
        </Button>
      </form>
    );
  }

  return (
    <div className="mx-auto mt-16 max-w-md px-4">
      <div className="rounded-2xl bg-white p-8 shadow-card">
        <h1 className="mb-6 font-serif text-3xl text-navy-900">{MESSAGES.RESET_TITLE}</h1>
        <div className="text-navy-700">{body}</div>
      </div>
    </div>
  );
}

import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { forgotPassword } from '@/api/auth';
import { FormField } from '@/components/ui/FormField';
import { Button } from '@/components/ui/Button';
import { EMAIL_RE } from '@/lib/email';
import { MESSAGES, errorMessage } from '@/lib/messages';

// The answer is the same whether the address has an account or not.
export default function ForgotPasswordPage() {
  const location = useLocation();
  const [sentTo, setSentTo] = useState(null);
  const [submitError, setSubmitError] = useState(null);

  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm({ mode: 'onBlur', defaultValues: { email: location.state?.email ?? '' } });

  const onSubmit = async ({ email }) => {
    setSubmitError(null);
    try {
      await forgotPassword(email.trim());
      setSentTo(email.trim());
    } catch (err) {
      setSubmitError(errorMessage(err, { on: 'forgotPassword' }));
    }
  };

  return (
    <div className="mx-auto mt-16 max-w-md px-4">
      <div className="rounded-2xl bg-white p-8 shadow-card">
        <h1 className="mb-6 font-serif text-3xl text-navy-900">{MESSAGES.FORGOT_TITLE}</h1>

        <div role="status">
          {sentTo && <p className="mb-6 text-navy-700">{MESSAGES.FORGOT_SENT(sentTo)}</p>}
        </div>

        {!sentTo && (
          <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
            <FormField
              label="Email"
              type="email"
              autoComplete="email"
              error={errors.email?.message}
              {...register('email', {
                required: 'Email is required',
                pattern: { value: EMAIL_RE, message: 'Enter a valid email address' },
              })}
            />

            {submitError && (
              <div
                role="alert"
                className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
              >
                {submitError}
              </div>
            )}

            <Button type="submit" variant="primary" fullWidth disabled={isSubmitting}>
              {isSubmitting ? 'Sending…' : MESSAGES.FORGOT_SUBMIT}
            </Button>
          </form>
        )}

        <p className="mt-6 text-center text-sm">
          <Link to="/login" className="font-medium text-orange-700 hover:text-orange-800">
            {MESSAGES.BACK_TO_LOGIN}
          </Link>
        </p>
      </div>
    </div>
  );
}

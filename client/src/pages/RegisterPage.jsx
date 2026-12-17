import { Link, useLocation } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { useAuth } from '@/contexts/AuthContext';
import { useAuthSubmit } from '@/hooks/useAuthSubmit';
import { FormField } from '@/components/ui/FormField';
import { Button } from '@/components/ui/Button';
import { TermsCheckbox } from '@/components/auth/TermsCheckbox';
import { EMAIL_RE } from '@/lib/email';
import { MESSAGES, errorMessage } from '@/lib/messages';
import { withNext } from '@/lib/safeRedirect';

const describeRegisterError = (err, loginLink) =>
  err.response?.data?.error?.code === 'EMAIL_EXISTS' ? (
    <>
      {MESSAGES.EMAIL_EXISTS}{' '}
      <Link to={loginLink} className="font-medium underline">
        {MESSAGES.EMAIL_EXISTS_LINK}
      </Link>
    </>
  ) : (
    errorMessage(err, { on: 'register' })
  );

export default function RegisterPage() {
  const { register: registerUser } = useAuth();
  const { search } = useLocation();
  const loginLink = withNext('/login', search);
  const { submitError, onSubmit } = useAuthSubmit(
    (data) => registerUser(data.email, data.password, data.displayName),
    (err) => describeRegisterError(err, loginLink),
  );

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors, isSubmitting },
  } = useForm({ mode: 'onBlur' });
  const termsAccepted = watch('termsAccepted', false);

  return (
    <div className="mx-auto mt-16 max-w-md px-4">
      <div className="rounded-2xl bg-white p-8 shadow-card">
        <h1 className="mb-2 font-serif text-3xl text-navy-900">Create your account</h1>
        <p className="mb-6 text-navy-500">Save trips and pick up where you left off.</p>

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
          <FormField
            label="Display name (optional)"
            hint="Shown on your profile. Max 60 characters."
            error={errors.displayName?.message}
            {...register('displayName', {
              maxLength: { value: 60, message: 'Maximum 60 characters' },
            })}
          />

          <FormField
            label="Email"
            type="email"
            autoComplete="email"
            error={errors.email?.message}
            {...register('email', {
              required: 'Email is required',
              pattern: {
                value: EMAIL_RE,
                message: 'Enter a valid email address',
              },
            })}
          />

          <FormField
            label="Password"
            type="password"
            autoComplete="new-password"
            hint="At least 8 characters."
            error={errors.password?.message}
            {...register('password', {
              required: 'Password is required',
              minLength: { value: 8, message: 'At least 8 characters' },
              maxLength: { value: 128, message: 'Maximum 128 characters' },
            })}
          />

          <TermsCheckbox id="termsAccepted" {...register('termsAccepted', { required: true })} />

          {submitError && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
            >
              {submitError}
            </div>
          )}

          <Button
            type="submit"
            variant="primary"
            fullWidth
            disabled={isSubmitting || !termsAccepted}
          >
            {isSubmitting ? 'Creating account…' : 'Create account'}
          </Button>
        </form>

        <p className="mt-6 text-center text-sm text-navy-500">
          Already have an account?{' '}
          <Link to={loginLink} className="font-medium text-orange-700 hover:text-orange-800">
            Log in
          </Link>
        </p>
        <p className="mt-3 text-center text-sm text-navy-500">
          {MESSAGES.REGISTER_PARTNER_ASK}{' '}
          <Link
            to={withNext('/register-partner', search)}
            className="font-medium text-orange-700 hover:text-orange-800"
          >
            {MESSAGES.REGISTER_PARTNER}
          </Link>
        </p>
      </div>
    </div>
  );
}

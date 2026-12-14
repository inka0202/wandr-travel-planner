import { Link, useLocation } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { useAuth } from '@/contexts/AuthContext';
import { useAuthSubmit } from '@/hooks/useAuthSubmit';
import { FormField } from '@/components/ui/FormField';
import { Button } from '@/components/ui/Button';
import { MESSAGES, errorMessage } from '@/lib/messages';
import { withNext } from '@/lib/safeRedirect';

// Generic message — never reveal whether email or password was wrong
const describeLoginError = (err) => errorMessage(err, { on: 'login' });

export default function LoginPage() {
  const { login } = useAuth();
  const location = useLocation();
  const passwordWasReset = location.state?.notice === 'passwordReset';
  const { submitError, onSubmit } = useAuthSubmit(
    (data) => login(data.email, data.password),
    describeLoginError,
  );

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors, isSubmitting },
  } = useForm({ mode: 'onBlur' });

  return (
    <div className="mx-auto mt-16 max-w-md px-4">
      <div className="rounded-2xl bg-white p-8 shadow-card">
        <h1 className="mb-2 font-serif text-3xl text-navy-900">Welcome back</h1>
        <p className="mb-6 text-navy-500">Log in to your Wandr account.</p>

        {passwordWasReset && (
          <p
            role="status"
            className="mb-6 rounded-lg border border-green-200 bg-green-50 p-3 text-sm text-green-800"
          >
            {MESSAGES.PASSWORD_RESET_DONE}
          </p>
        )}

        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
          <FormField
            label="Email"
            type="email"
            autoComplete="email"
            error={errors.email?.message}
            {...register('email', { required: 'Email is required' })}
          />

          <FormField
            label="Password"
            type="password"
            autoComplete="current-password"
            error={errors.password?.message}
            {...register('password', { required: 'Password is required' })}
          />
          {/* Router state, never the URL: the address stays out of history and logs. */}
          <Link
            to="/forgot-password"
            state={{ email: watch('email') }}
            className="inline-block text-sm font-medium text-orange-700 hover:text-orange-800"
          >
            {MESSAGES.FORGOT_PASSWORD_LINK}
          </Link>

          {submitError && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700"
            >
              {submitError}
            </div>
          )}

          <Button type="submit" variant="primary" fullWidth disabled={isSubmitting}>
            {isSubmitting ? 'Logging in…' : 'Log in'}
          </Button>
        </form>

        <p className="mt-6 text-center text-sm text-navy-500">
          No account yet?{' '}
          <Link
            to={withNext('/register', location.search)}
            className="font-medium text-orange-700 hover:text-orange-800"
          >
            Create one
          </Link>
        </p>
      </div>
    </div>
  );
}

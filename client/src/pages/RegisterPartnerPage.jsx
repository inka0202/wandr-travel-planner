import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { useAuth } from '@/contexts/AuthContext';
import { useAuthSubmit } from '@/hooks/useAuthSubmit';
import { useFetch } from '@/hooks/useFetch';
import { getPlans } from '@/api/billing';
import { FormField } from '@/components/ui/FormField';
import { Button } from '@/components/ui/Button';
import { TermsCheckbox } from '@/components/auth/TermsCheckbox';
import { EMAIL_RE } from '@/lib/email';
import { MESSAGES, errorMessage } from '@/lib/messages';
import { organisationNameError } from '@/lib/reports';
import { withNext } from '@/lib/safeRedirect';

const linkClass = 'font-medium text-orange-700 hover:text-orange-800';

function LoggedIn() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const logOut = async () => {
    await logout();
    navigate('/register-partner', { replace: true });
  };
  return (
    <>
      <p className="mb-4 text-navy-700">{MESSAGES.PARTNER_LOGGED_IN(user.email)}</p>
      <Button variant="primary" onClick={logOut}>
        {MESSAGES.LOG_OUT}
      </Button>
    </>
  );
}

function PartnerForm() {
  const { registerPartner } = useAuth();
  const search = useLocation().search;
  const loginLink = withNext('/login', search);
  // Only for the instant check; the server checks again.
  const { data: plans } = useFetch(getPlans, []);
  const { submitError, onSubmit } = useAuthSubmit(
    (data) => registerPartner(data.email, data.password, data.organisationName.trim()),
    (err) =>
      err.response?.data?.error?.code === 'EMAIL_EXISTS' ? (
        <>
          {MESSAGES.EMAIL_EXISTS}{' '}
          <Link to={loginLink} className="font-medium underline">
            {MESSAGES.EMAIL_EXISTS_LINK}
          </Link>
        </>
      ) : (
        errorMessage(err, { on: 'register' })
      ),
  );

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors, isSubmitting },
  } = useForm({ mode: 'onBlur' });
  const termsAccepted = watch('termsAccepted', false);

  return (
    <>
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        <FormField
          label={MESSAGES.ORGANISATION_NAME}
          autoComplete="organization"
          placeholder={MESSAGES.ORGANISATION_PLACEHOLDER}
          error={errors.organisationName?.message}
          {...register('organisationName', {
            validate: (value) => organisationNameError(value ?? '', plans?.fixed) ?? true,
          })}
        />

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

        <Button type="submit" variant="primary" fullWidth disabled={isSubmitting || !termsAccepted}>
          {isSubmitting ? MESSAGES.CREATING_ACCOUNT : MESSAGES.CREATE_PARTNER_ACCOUNT}
        </Button>
      </form>

      <p className="mt-6 text-center text-sm text-navy-500">
        {MESSAGES.PLANNING_A_TRIP}{' '}
        <Link to={withNext('/register', search)} className={linkClass}>
          {MESSAGES.REGISTER_TRAVELLER}
        </Link>
      </p>
    </>
  );
}

export default function RegisterPartnerPage() {
  const { user, isLoading } = useAuth();

  return (
    <div className="mx-auto mt-16 max-w-md px-4">
      <div className="rounded-2xl bg-white p-8 shadow-card">
        <h1 className="mb-2 font-serif text-3xl text-navy-900">{MESSAGES.REGISTER_PARTNER}</h1>
        <p className="mb-6 text-navy-500">{MESSAGES.PARTNER_SUBTITLE}</p>
        {!isLoading && (user ? <LoggedIn /> : <PartnerForm />)}
      </div>
    </div>
  );
}

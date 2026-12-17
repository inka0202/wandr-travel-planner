import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useForm } from 'react-hook-form';
import { useAuth } from '@/contexts/AuthContext';
import { updateAccount, changePassword } from '@/api/account';
import { FormField } from '@/components/ui/FormField';
import { Button } from '@/components/ui/Button';
import { ResendVerification } from '@/components/auth/ResendVerification';
import DeleteAccountDialog from '@/components/account/DeleteAccountDialog';
import { UpgradeButton } from '@/components/billing/UpgradeButton';
import { buttonClasses } from '@/components/ui/buttonClasses';
import { displayNameChanged, normalizeDisplayName } from '@/lib/account';
import { organisationNameError } from '@/lib/reports';
import { InstallButton } from '@/components/install/InstallButton';
import { MESSAGES, errorMessage } from '@/lib/messages';

function Section({ title, children }) {
  return (
    <section className="rounded-2xl bg-white p-6 shadow-card sm:p-8">
      <h2 className="mb-4 font-serif text-2xl text-navy-900">{title}</h2>
      {children}
    </section>
  );
}

function nameField(user, plan) {
  if (user.accountType !== 'partner') {
    return {
      key: 'displayName',
      label: 'Display name',
      hint: MESSAGES.DISPLAY_NAME_HINT,
      maxLength: 60,
      changed: (name) => displayNameChanged(user.displayName, name),
      value: normalizeDisplayName,
      error: () => null,
    };
  }
  const fixed = plan?.fixed;
  return {
    key: 'organisationName',
    label: MESSAGES.ORGANISATION_NAME,
    hint: null,
    maxLength: fixed?.organisationNameMaxChars,
    changed: (name) => name.trim() !== (user.organisationName ?? ''),
    value: (name) => name.trim(),
    error: (name) => organisationNameError(name, fixed),
  };
}

function ProfileSection() {
  const { user, plan, updateUser } = useAuth();
  const field = nameField(user, plan);
  const [name, setName] = useState(user[field.key] ?? '');
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState(null);

  const changed = field.changed(name);
  const invalid = field.error(name);

  const save = async (event) => {
    event.preventDefault();
    if (invalid) {
      setResult({ ok: false, text: invalid });
      return;
    }
    setSaving(true);
    setResult(null);
    try {
      updateUser(await updateAccount({ [field.key]: field.value(name) }));
      setResult({ ok: true, text: MESSAGES.SAVED });
    } catch (err) {
      // The field keeps what was typed, so Save can be pressed again.
      setResult({ ok: false, text: errorMessage(err) });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Section title="Profile">
      <dl className="mb-6 space-y-3">
        <div>
          <dt className="text-sm font-medium text-navy-700">Email</dt>
          <dd className="break-all text-navy-900">{user.email}</dd>
        </div>
        <div>
          <dt className="text-sm font-medium text-navy-700">Email status</dt>
          <dd className="text-navy-900">
            {user.emailVerified ? (
              MESSAGES.EMAIL_CONFIRMED
            ) : (
              <>
                {MESSAGES.EMAIL_NOT_CONFIRMED}
                <ResendVerification className="mt-2" />
              </>
            )}
          </dd>
        </div>
      </dl>

      <form onSubmit={save} className="space-y-3" noValidate>
        <FormField
          label={field.label}
          name={field.key}
          hint={field.hint}
          maxLength={field.maxLength}
          value={name}
          onChange={(event) => {
            setName(event.target.value);
            setResult(null);
          }}
        />
        <div className="flex items-center gap-3">
          <Button type="submit" variant="primary" disabled={!changed || saving}>
            Save
          </Button>
          <p role="status" className={result?.ok ? 'text-navy-700' : 'text-red-700'}>
            {result?.text}
          </p>
        </div>
      </form>
    </Section>
  );
}

function PasswordSection() {
  const { setToken } = useAuth();
  const [result, setResult] = useState(null);
  const {
    register,
    handleSubmit,
    getValues,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({ mode: 'onBlur' });

  const onSubmit = async ({ currentPassword, newPassword }) => {
    setResult(null);
    try {
      setToken(await changePassword(currentPassword, newPassword));
      reset();
      setResult({ ok: true, text: MESSAGES.PASSWORD_CHANGED });
    } catch (err) {
      setResult({ ok: false, text: errorMessage(err, { on: 'changePassword' }) });
    }
  };

  return (
    <Section title="Password">
      <form onSubmit={handleSubmit(onSubmit)} className="space-y-4" noValidate>
        <FormField
          label="Current password"
          type="password"
          autoComplete="current-password"
          error={errors.currentPassword?.message}
          {...register('currentPassword', { required: 'Password is required' })}
        />
        <FormField
          label="New password"
          type="password"
          autoComplete="new-password"
          hint="At least 8 characters."
          error={errors.newPassword?.message}
          {...register('newPassword', {
            required: 'Password is required',
            minLength: { value: 8, message: 'At least 8 characters' },
            maxLength: { value: 128, message: 'Maximum 128 characters' },
          })}
        />
        <FormField
          label="Repeat new password"
          type="password"
          autoComplete="new-password"
          error={errors.repeatPassword?.message}
          {...register('repeatPassword', {
            required: 'Repeat the new password',
            validate: (value) =>
              value === getValues('newPassword') || MESSAGES.PASSWORDS_DONT_MATCH,
          })}
        />
        <p role="status" className={result?.ok ? 'text-navy-700' : 'text-red-700'}>
          {result?.text}
        </p>
        <Button type="submit" variant="primary" disabled={isSubmitting}>
          {isSubmitting ? 'Saving…' : 'Change password'}
        </Button>
      </form>
    </Section>
  );
}

// Partners have no plan to buy; unverified users get M11 from the upgrade button.
function PlanSection() {
  const { user, plan } = useAuth();
  if (user.accountType === 'partner' || !plan) return null;
  const onPlus = plan.key === 'plus';

  return (
    <Section title={MESSAGES.PLAN_TITLE}>
      <p className="mb-4 text-navy-900">{onPlus ? MESSAGES.PLUS_TITLE : MESSAGES.PLAN_FREE}</p>
      <div className="flex flex-wrap items-start gap-3">
        <UpgradeButton />
        {user.emailVerified && (
          <Link
            to="/billing"
            className={buttonClasses({ variant: 'secondary', className: 'min-h-11' })}
          >
            {MESSAGES.BILLING_TITLE}
          </Link>
        )}
      </div>
    </Section>
  );
}

function DeleteSection() {
  const [open, setOpen] = useState(false);

  return (
    <Section title={MESSAGES.DELETE_ACCOUNT}>
      <p className="mb-4 text-navy-700">{MESSAGES.DELETE_ACCOUNT_TEXT}</p>
      <Button variant="danger" className="min-h-11" onClick={() => setOpen(true)}>
        {MESSAGES.DELETE_ACCOUNT}
      </Button>
      <DeleteAccountDialog open={open} onClose={() => setOpen(false)} />
    </Section>
  );
}

export default function AccountPage() {
  return (
    <div className="container max-w-2xl space-y-6 py-12">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-serif text-4xl text-navy-900">{MESSAGES.ACCOUNT_TITLE}</h1>
        <InstallButton className="min-h-11" />
      </div>
      <ProfileSection />
      <PlanSection />
      <PasswordSection />
      <DeleteSection />
    </div>
  );
}

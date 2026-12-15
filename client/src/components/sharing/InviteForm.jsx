import { useCallback, useState } from 'react';
import { inviteMember } from '@/api/sharing';
import { useAction } from '@/hooks/useAction';
import { Button } from '@/components/ui/Button';
import { FormField } from '@/components/ui/FormField';
import { MESSAGES, errorMessage } from '@/lib/messages';
import { inviteError, roleLabel } from '@/lib/sharing';

export function InviteForm({ tripId, disabled, onAdded, onFailed }) {
  const [email, setEmail] = useState('');
  const [role, setRole] = useState('editor');
  const [fieldError, setFieldError] = useState(null);

  const add = useCallback(async () => {
    try {
      const { emailSent } = await inviteMember(tripId, { email: email.trim(), role });
      setEmail('');
      onAdded(emailSent);
    } catch (err) {
      onFailed(err);
      throw err;
    }
  }, [tripId, email, role, onAdded, onFailed]);
  const { status, error, run } = useAction(add);
  const adding = status === 'pending';

  const submit = (event) => {
    event.preventDefault();
    const invalid = inviteError(email);
    setFieldError(invalid);
    if (!invalid) run();
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-3">
      <FormField
        name="invite-email"
        type="email"
        autoComplete="off"
        label={MESSAGES.INVITE_EMAIL}
        placeholder={MESSAGES.INVITE_PLACEHOLDER}
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        error={fieldError}
      />
      <fieldset>
        <legend className="sr-only">{MESSAGES.ROLE_HINT}</legend>
        <div className="flex gap-4">
          {['editor', 'viewer'].map((value) => (
            <label key={value} className="flex min-h-11 items-center gap-2 text-sm text-navy-800">
              <input
                type="radio"
                name="invite-role"
                value={value}
                checked={role === value}
                onChange={() => setRole(value)}
              />
              {roleLabel(value)}
            </label>
          ))}
        </div>
        <p className="text-xs text-navy-500">{MESSAGES.ROLE_HINT}</p>
      </fieldset>
      {status === 'failed' && (
        <p role="alert" className="text-sm text-red-700">
          {errorMessage(error)}
        </p>
      )}
      <Button type="submit" className="min-h-11 w-full sm:w-auto" disabled={disabled || adding}>
        {adding ? MESSAGES.ADDING : MESSAGES.ADD}
      </Button>
    </form>
  );
}

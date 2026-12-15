import { useCallback, useState } from 'react';
import { X } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { useFetch } from '@/hooks/useFetch';
import { useOnline } from '@/hooks/useOnline';
import { getPlans } from '@/api/billing';
import { changeRole, removeMember } from '@/api/sharing';
import { UpgradeButton } from '@/components/billing/UpgradeButton';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { Dialog } from '@/components/ui/Dialog';
import { Toast } from '@/components/ui/Toast';
import { MESSAGES, errorMessage } from '@/lib/messages';
import { panelState } from '@/lib/sharing';
import { InviteForm } from './InviteForm';
import { LinkSection } from './LinkSection';
import { MemberList } from './MemberList';

// These mean the trip or the owner's plan changed: the trip is read again.
const RELOAD_CODES = new Set(['SHARING_FROZEN', 'PLUS_REQUIRED', 'MEMBER_NOT_FOUND']);

export function SharePanel({ trip, access, open, onClose, onChanged }) {
  const { user, plan } = useAuth();
  const online = useOnline();
  const state = panelState(access);
  const ownMax = plan?.limits?.maxMembers;
  // A frozen owner's own plan has no member limit; the Plus one is the one that applied.
  const plans = useFetch(getPlans, [], { skip: !open || Boolean(ownMax) });
  const max = ownMax ?? plans.data?.plus?.maxMembers;

  const [toast, setToast] = useState(null);
  const hideToast = useCallback(() => setToast(null), []);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState(null);
  const [removing, setRemoving] = useState(null);

  const onFailed = useCallback(
    (err) => {
      if (RELOAD_CODES.has(err?.response?.data?.error?.code)) onChanged();
    },
    [onChanged],
  );

  const act = async (action, message) => {
    setBusy(true);
    setActionError(null);
    try {
      await action();
      if (message) setToast(message);
    } catch (err) {
      setActionError(errorMessage(err));
    } finally {
      setBusy(false);
      onChanged();
    }
  };

  const manage = {
    disabled: busy || !online,
    rolesLocked: state !== 'open',
    onRoleChange: (member, role) =>
      act(() => changeRole(trip._id, member.userId, role), MESSAGES.ROLE_UPDATED),
    onRemove: (member) => setRemoving(member),
  };

  const onAdded = useCallback(
    (emailSent) => {
      setToast(emailSent ? MESSAGES.M56 : MESSAGES.M56a);
      onChanged();
    },
    [onChanged],
  );

  const members = trip.members;
  const title = trip.title || trip.destination.name;

  return (
    <Dialog
      open={open}
      onEscape={onClose}
      labelledBy="share-title"
      className="max-sm:fixed max-sm:inset-0 max-sm:m-0 max-sm:h-full max-sm:max-h-none max-sm:max-w-none max-sm:rounded-none sm:max-w-lg"
    >
      <div className="mb-4 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 id="share-title" className="font-serif text-2xl text-navy-900">
            {MESSAGES.SHARE_TRIP}
          </h2>
          <p className="truncate text-sm text-navy-500">{title}</p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={MESSAGES.CLOSE}
          className="-mr-2 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-navy-500 hover:bg-navy-50"
        >
          <X size={20} />
        </button>
      </div>

      {state === 'upgrade' ? (
        <div className="space-y-3">
          <p className="text-navy-800">{MESSAGES.M12}</p>
          <UpgradeButton />
        </div>
      ) : (
        <div className="space-y-6">
          {state === 'frozen' && (
            <div className="rounded-lg border border-navy-200 bg-navy-50 p-3 text-sm text-navy-800">
              <p>{MESSAGES.M24}</p>
              <UpgradeButton size="sm" className="mt-3" />
            </div>
          )}
          {!online && (
            <p role="status" className="text-sm text-navy-700">
              {MESSAGES.OFFLINE}
            </p>
          )}

          <section aria-labelledby="share-people">
            <div className="flex items-baseline justify-between gap-2">
              <h3 id="share-people" className="font-serif text-lg text-navy-900">
                {MESSAGES.PEOPLE}
              </h3>
              {max && (
                <p className="text-sm text-navy-500">
                  {MESSAGES.PEOPLE_COUNT(members.length, max)}
                </p>
              )}
            </div>
            <MemberList members={members} currentUserId={user?._id} manage={manage} />
            {members.length === 1 && (
              <p className="mb-3 text-sm text-navy-600">{MESSAGES.SHARE_EMPTY}</p>
            )}
            {actionError && (
              <p role="alert" className="mb-3 text-sm text-red-700">
                {actionError}
              </p>
            )}
            {state === 'open' && (
              <InviteForm
                tripId={trip._id}
                disabled={!online}
                onAdded={onAdded}
                onFailed={onFailed}
              />
            )}
          </section>

          <section aria-labelledby="share-link-title">
            <h3 id="share-link-title" className="mb-2 font-serif text-lg text-navy-900">
              {MESSAGES.PUBLIC_LINK}
            </h3>
            <LinkSection
              tripId={trip._id}
              link={trip.link}
              canCreate={state === 'open'}
              disabled={!online}
              onChanged={onChanged}
              onFailed={onFailed}
              notify={setToast}
            />
          </section>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(removing)}
        title={MESSAGES.REMOVE_TITLE}
        text={MESSAGES.M58}
        confirmLabel={MESSAGES.REMOVE}
        cancelLabel={MESSAGES.CANCEL}
        onConfirm={() => {
          const member = removing;
          setRemoving(null);
          act(() => removeMember(trip._id, member.userId));
        }}
        onCancel={() => setRemoving(null)}
      />
      <Toast message={toast} onDone={hideToast} />
    </Dialog>
  );
}

import { useCallback, useRef, useState } from 'react';
import { createLink, revokeLink } from '@/api/sharing';
import { useAction } from '@/hooks/useAction';
import { Button } from '@/components/ui/Button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { MESSAGES, errorMessage } from '@/lib/messages';
import { shareUrl } from '@/lib/sharing';

export function LinkSection({ tripId, link, canCreate, disabled, onChanged, onFailed, notify }) {
  const [confirming, setConfirming] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const input = useRef(null);

  const create = useCallback(async () => {
    try {
      await createLink(tripId);
    } catch (err) {
      onFailed(err);
      throw err;
    }
    onChanged();
  }, [tripId, onChanged, onFailed]);
  const creating = useAction(create);

  const revoke = useCallback(async () => {
    setConfirming(false);
    try {
      await revokeLink(tripId);
    } catch (err) {
      onFailed(err);
      throw err;
    }
    onChanged();
  }, [tripId, onChanged, onFailed]);
  const revoking = useAction(revoke);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(input.current.value);
      setCopyFailed(false);
      notify(MESSAGES.LINK_COPIED);
    } catch {
      setCopyFailed(true);
      input.current.select();
    }
  };

  const failed = [creating, revoking].find((a) => a.status === 'failed');
  const busy = creating.status === 'pending' || revoking.status === 'pending';

  return (
    <div className="space-y-3">
      <p className="text-sm text-navy-600">{MESSAGES.LINK_HINT}</p>
      {link ? (
        <>
          <label htmlFor="share-link" className="sr-only">
            {MESSAGES.PUBLIC_LINK}
          </label>
          <input
            id="share-link"
            ref={input}
            readOnly
            value={shareUrl(window.location.origin, link.token)}
            onFocus={(e) => e.target.select()}
            className="block w-full rounded-lg border-navy-200 text-sm"
          />
          {copyFailed && (
            <p role="alert" className="text-sm text-red-700">
              {MESSAGES.COPY_FAILED}
            </p>
          )}
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button className="min-h-11 w-full sm:w-auto" onClick={copy}>
              {MESSAGES.COPY_LINK}
            </Button>
            <Button
              variant="ghost"
              className="min-h-11"
              disabled={disabled || busy}
              onClick={() => setConfirming(true)}
            >
              {MESSAGES.REVOKE_LINK}
            </Button>
          </div>
        </>
      ) : (
        canCreate && (
          <Button
            variant="secondary"
            className="min-h-11"
            disabled={disabled || busy}
            onClick={() => creating.run()}
          >
            {MESSAGES.CREATE_LINK}
          </Button>
        )
      )}
      {failed && (
        <p role="alert" className="text-sm text-red-700">
          {errorMessage(failed.error)}
        </p>
      )}
      <ConfirmDialog
        open={confirming}
        title={MESSAGES.REVOKE_TITLE}
        text={MESSAGES.M59}
        confirmLabel={MESSAGES.REVOKE_LINK}
        cancelLabel={MESSAGES.CANCEL}
        onConfirm={() => revoking.run()}
        onCancel={() => setConfirming(false)}
      />
    </div>
  );
}

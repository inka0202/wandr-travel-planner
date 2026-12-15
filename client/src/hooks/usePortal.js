import { useAction } from '@/hooks/useAction';
import { openPortal } from '@/api/billing';
import { errorMessage } from '@/lib/messages';

const goToPortal = async () => window.location.assign(await openPortal());

export function usePortal() {
  const { status, error, run } = useAction(goToPortal);
  return {
    open: () => run(),
    leaving: status === 'pending' || status === 'done',
    error: status === 'failed' ? errorMessage(error) : null,
  };
}

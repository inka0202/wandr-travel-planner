import { WifiOff } from 'lucide-react';
import { useOnline } from '@/hooks/useOnline';
import { MESSAGES } from '@/lib/messages';

export default function OfflineBanner() {
  const online = useOnline();
  return (
    <div role="status">
      {!online && (
        <p className="flex items-center justify-center gap-2 bg-navy-800 px-4 py-2 text-center text-sm text-cream">
          <WifiOff size={16} aria-hidden="true" className="shrink-0" />
          {MESSAGES.M81}
        </p>
      )}
    </div>
  );
}

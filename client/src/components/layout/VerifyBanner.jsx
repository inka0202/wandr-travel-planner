import { useState } from 'react';
import { useLocation } from 'react-router-dom';
import { X } from 'lucide-react';
import { useAuth } from '@/contexts/AuthContext';
import { ResendVerification } from '@/components/auth/ResendVerification';
import { verifyBannerMessage } from '@/lib/messages';

// Dismissed in memory only (nothing stored on the device), so a reload shows it again.
export default function VerifyBanner() {
  const { user, emailDelivery } = useAuth();
  const { pathname } = useLocation();
  const [dismissed, setDismissed] = useState(false);

  if (!user || user.emailVerified || dismissed || pathname === '/verify-email') return null;

  return (
    <div className="border-b border-orange-200 bg-orange-50">
      <div className="container flex items-start gap-3 py-3">
        <div className="flex-1 text-sm text-navy-800">
          <p role="status">{verifyBannerMessage(user.email, emailDelivery, user.accountType)}</p>
          <ResendVerification className="mt-2" />
        </div>
        <button
          type="button"
          onClick={() => setDismissed(true)}
          aria-label="Dismiss"
          className="flex size-11 shrink-0 items-center justify-center rounded-lg text-navy-600 hover:bg-orange-100 focus:outline-none focus:ring-2 focus:ring-orange-600"
        >
          <X size={18} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

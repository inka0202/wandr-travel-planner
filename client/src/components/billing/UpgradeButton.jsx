import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { useUpgrade } from '@/contexts/UpgradeContext';
import { ResendVerification } from '@/components/auth/ResendVerification';
import { Button } from '@/components/ui/Button';
import { buttonClasses } from '@/components/ui/buttonClasses';
import { upgradeAction } from '@/lib/billing';
import { MESSAGES } from '@/lib/messages';

export function UpgradeButton({ size = 'md', className }) {
  const { user, plan } = useAuth();
  const openUpgrade = useUpgrade();
  const location = useLocation();
  const [askVerify, setAskVerify] = useState(false);
  const action = upgradeAction(user, plan?.key);
  const classes = buttonClasses({ size, className: `min-h-11 ${className ?? ''}` });

  if (action === 'none') return null;
  if (action === 'login') {
    const next = encodeURIComponent(`${location.pathname}${location.search}`);
    return (
      <Link to={`/login?next=${next}`} className={classes}>
        {MESSAGES.UPGRADE}
      </Link>
    );
  }
  if (action === 'verify') {
    return (
      <div>
        <button type="button" className={classes} onClick={() => setAskVerify(true)}>
          {MESSAGES.UPGRADE}
        </button>
        {askVerify && (
          <div className="mt-2 text-sm text-navy-800">
            <p role="status">{MESSAGES.M11_PLUS}</p>
            <ResendVerification className="mt-2" />
          </div>
        )}
      </div>
    );
  }
  return (
    <Button size={size} className={`min-h-11 ${className ?? ''}`} onClick={openUpgrade}>
      {MESSAGES.UPGRADE}
    </Button>
  );
}

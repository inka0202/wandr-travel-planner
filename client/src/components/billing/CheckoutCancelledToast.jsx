import { useCallback, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { Toast } from '@/components/ui/Toast';
import { MESSAGES } from '@/lib/messages';

// Any page can be the one Checkout returns to, so the toast lives in the layout.
export default function CheckoutCancelledToast() {
  const location = useLocation();
  const navigate = useNavigate();
  const [message, setMessage] = useState(null);
  const hide = useCallback(() => setMessage(null), []);

  useEffect(() => {
    if (!location.state?.checkoutCancelled) return;
    setMessage(MESSAGES.M53);
    // Once: a reload or Back must not bring it back.
    const rest = { ...location.state };
    delete rest.checkoutCancelled;
    navigate(`${location.pathname}${location.search}`, {
      replace: true,
      state: Object.keys(rest).length ? rest : null,
    });
  }, [location, navigate]);

  return <Toast message={message} onDone={hide} />;
}

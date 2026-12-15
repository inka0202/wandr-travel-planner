import { createContext, useCallback, useContext, useState } from 'react';
import { useLocation } from 'react-router-dom';
import PlanPicker from '@/components/billing/PlanPicker';

const UpgradeContext = createContext(null);

export function UpgradeProvider({ children }) {
  const location = useLocation();
  const [next, setNext] = useState(null);
  // A new key per opening, so an earlier error or choice doesn't stay.
  const [opening, setOpening] = useState(0);

  const openUpgrade = useCallback(() => {
    setNext(`${location.pathname}${location.search}`);
    setOpening((n) => n + 1);
  }, [location.pathname, location.search]);
  const close = useCallback(() => setNext(null), []);

  return (
    <UpgradeContext.Provider value={openUpgrade}>
      {children}
      <PlanPicker key={opening} open={next !== null} next={next} onClose={close} />
    </UpgradeContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export const useUpgrade = () => {
  const ctx = useContext(UpgradeContext);
  if (!ctx) throw new Error('useUpgrade must be used inside <UpgradeProvider>');
  return ctx;
};

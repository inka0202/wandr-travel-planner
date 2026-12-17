import { useId, useState } from 'react';
import { Download } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Dialog } from '@/components/ui/Dialog';
import { useInstall } from '@/hooks/useInstall';
import { MESSAGES } from '@/lib/messages';

export function InstallSteps({ open, onClose }) {
  const titleId = useId();
  return (
    <Dialog open={open} onEscape={onClose} labelledBy={titleId} sheet="center">
      <h2 id={titleId} className="mb-4 font-serif text-xl text-navy-900">
        {MESSAGES.INSTALL_WANDR}
      </h2>
      <ol className="mb-6 list-decimal space-y-2 pl-5 text-navy-800">
        <li>{MESSAGES.INSTALL_IOS_STEP_1}</li>
        <li>{MESSAGES.INSTALL_IOS_STEP_2}</li>
        <li>{MESSAGES.INSTALL_IOS_STEP_3}</li>
      </ol>
      <Button variant="secondary" className="min-h-11 w-full" onClick={onClose}>
        {MESSAGES.CLOSE}
      </Button>
    </Dialog>
  );
}

export function InstallButton({ compact = false, className }) {
  const { mode, prompt } = useInstall();
  const [steps, setSteps] = useState(false);
  if (mode === 'none') return null;

  return (
    <>
      <Button
        variant="ghost"
        size="sm"
        className={className}
        aria-label={compact ? MESSAGES.INSTALL_APP : undefined}
        onClick={() => (mode === 'prompt' ? prompt() : setSteps(true))}
      >
        <Download size={16} aria-hidden="true" />
        <span className={compact ? 'sr-only sm:not-sr-only' : undefined}>
          {MESSAGES.INSTALL_APP}
        </span>
      </Button>
      {mode === 'ios' && <InstallSteps open={steps} onClose={() => setSteps(false)} />}
    </>
  );
}

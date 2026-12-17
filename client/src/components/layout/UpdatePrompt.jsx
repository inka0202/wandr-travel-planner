import { useEffect, useState } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';
import { Button } from '@/components/ui/Button';
import { MESSAGES } from '@/lib/messages';
import { hasUnsavedEdits, onUnsavedEdits, shouldPromptUpdate } from '@/lib/unsavedEdits';

export default function UpdatePrompt() {
  const {
    needRefresh: [needRefresh],
    updateServiceWorker,
  } = useRegisterSW();
  const [editing, setEditing] = useState(hasUnsavedEdits);
  useEffect(() => onUnsavedEdits(setEditing), []);

  return (
    <div
      role="status"
      className="pointer-events-none fixed inset-x-0 bottom-6 z-50 flex justify-center px-4"
    >
      {shouldPromptUpdate({ needRefresh, dirty: editing }) && (
        <p className="pointer-events-auto flex items-center gap-4 rounded-lg border border-l-4 border-navy-100 border-l-orange-600 bg-white py-2 pl-4 pr-2 text-sm font-medium text-navy-900 shadow-lift">
          {MESSAGES.M83}
          <Button size="sm" className="min-h-11" onClick={() => updateServiceWorker(true)}>
            {MESSAGES.RELOAD}
          </Button>
        </p>
      )}
    </div>
  );
}

import { Sparkles, X } from 'lucide-react';
import { Dialog } from '@/components/ui/Dialog';
import { Button } from '@/components/ui/Button';
import { MESSAGES } from '@/lib/messages';

export function PlanWithAiPrompt({ kind, busy, onPlan, onNotNow, onCancel }) {
  if (kind === 'popup') {
    return (
      <Dialog open onEscape={onCancel} labelledBy="ai-popup-title" className="max-w-sm">
        <div className="text-center">
          <Sparkles size={28} className="mx-auto mb-3 text-orange-600" aria-hidden="true" />
          <p id="ai-popup-title" className="mb-5 text-navy-900">
            {MESSAGES.AI_TRIP_POPUP}
          </p>
          <div className="flex flex-col gap-2 sm:flex-row sm:justify-center">
            <Button className="min-h-11" disabled={busy} onClick={onPlan}>
              {MESSAGES.AI_TRIP_POPUP_PLAN}
            </Button>
            <Button variant="ghost" className="min-h-11" disabled={busy} onClick={onNotNow}>
              {MESSAGES.AI_TRIP_POPUP_NOT_NOW}
            </Button>
          </div>
        </div>
      </Dialog>
    );
  }
  return (
    <div className="flex items-center gap-1">
      <Button size="sm" variant="secondary" className="min-h-11" disabled={busy} onClick={onPlan}>
        <Sparkles size={16} aria-hidden="true" /> {MESSAGES.AI_TRIP_PROMPT_PLUS}
      </Button>
      <button
        type="button"
        onClick={onNotNow}
        aria-label={MESSAGES.AI_TRIP_POPUP_NOT_NOW}
        className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-navy-500 hover:bg-navy-50 hover:text-navy-700"
      >
        <X size={16} aria-hidden="true" />
      </button>
    </div>
  );
}

import { forwardRef } from 'react';
import { MESSAGES } from '@/lib/messages';

const [BEFORE, AFTER] = MESSAGES.TERMS_CHECKBOX.split(MESSAGES.PRIVACY_POLICY);

// The 18+ / Privacy Policy box: Register page and the terms modal.
export const TermsCheckbox = forwardRef(function TermsCheckbox({ id, ...rest }, ref) {
  return (
    <div className="flex items-start gap-3">
      <input
        ref={ref}
        id={id}
        type="checkbox"
        className="mt-0.5 size-5 shrink-0 rounded border-navy-300 text-orange-600 focus:ring-orange-600"
        {...rest}
      />
      <label htmlFor={id} className="text-sm text-navy-700">
        {BEFORE}
        {/* A new tab, so a half-filled form isn't lost. */}
        <a
          href="/privacy"
          target="_blank"
          rel="noopener noreferrer"
          className="font-medium text-orange-700 underline hover:text-orange-800"
        >
          {MESSAGES.PRIVACY_POLICY}
        </a>
        {AFTER}
      </label>
    </div>
  );
});

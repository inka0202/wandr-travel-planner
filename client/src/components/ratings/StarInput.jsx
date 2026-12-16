import { useId } from 'react';
import clsx from 'clsx';
import { starsLabel } from '@/lib/ratings';
import { MESSAGES } from '@/lib/messages';

export function StarInput({ value, onChange, min, max, disabled }) {
  const name = useId();
  const stars = Array.from({ length: max - min + 1 }, (_, i) => min + i);
  return (
    <fieldset disabled={disabled}>
      <legend className="mb-1 text-sm font-medium text-navy-800">{MESSAGES.YOUR_RATING}</legend>
      <div className="flex">
        {stars.map((n) => (
          <label
            key={n}
            className="relative inline-flex h-11 w-11 cursor-pointer items-center justify-center rounded-full focus-within:ring-2 focus-within:ring-orange-500"
          >
            <input
              type="radio"
              name={name}
              value={n}
              checked={value === n}
              onChange={() => onChange(n)}
              className="sr-only"
            />
            <span className="sr-only">{starsLabel(n)}</span>
            <span
              aria-hidden="true"
              className={clsx(
                'text-3xl leading-none',
                value >= n ? 'text-orange-600' : 'text-navy-200',
              )}
            >
              ★
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}

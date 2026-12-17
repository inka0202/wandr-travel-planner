// No `@/` imports and no JSX: `node --test` loads this file directly.

let dirty = false;
const listeners = new Set();

export const setUnsavedEdits = (value) => {
  if (dirty === value) return;
  dirty = value;
  for (const fn of listeners) fn(dirty);
};

export const hasUnsavedEdits = () => dirty;

export const onUnsavedEdits = (fn) => {
  listeners.add(fn);
  return () => listeners.delete(fn);
};

export const shouldPromptUpdate = ({ needRefresh, dirty: editing }) => needRefresh && !editing;

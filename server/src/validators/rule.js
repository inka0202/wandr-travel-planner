// Turns a pure check (returns message or null) into an express-validator custom rule
export const rule = (check) => (value, meta) => {
  const message = check(value, meta);
  if (message) throw new Error(message);
  return true;
};

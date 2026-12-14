// Empty values are left out: the server rejects an empty `place`.
export const attractionsParams = ({ lat, lng, start, end, place }) =>
  Object.fromEntries(
    Object.entries({ lat, lng, start, end, place }).filter(([, v]) => v !== undefined && v !== ''),
  );

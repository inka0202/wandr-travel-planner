const day = new Intl.DateTimeFormat('en-US', {
  month: 'short',
  day: 'numeric',
  year: 'numeric',
  timeZone: 'UTC',
});

// Trip dates are stored as UTC midnight, so they are formatted in UTC.
export const dateRange = (start, end) =>
  `${day.format(new Date(start))} – ${day.format(new Date(end))}`;

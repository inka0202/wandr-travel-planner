import { escapeHtml } from '../utils/escapeHtml.js';
import { dateRange } from './dates.js';

const FOOTER =
  "You're getting this because forecast alerts are on for these trips and notifications are off on your devices. To stop them, turn off Forecast alerts on the trip page.";

// trips: [{ title, startDate, endDate, text, link }]
export const forecastAlert = ({ trips }) => {
  const subject =
    trips.length === 1
      ? `Forecast update for "${trips[0].title}"`
      : `Forecast updates for ${trips.length} of your trips`;

  const text = trips
    .map((t) => `${t.title}\n${dateRange(t.startDate, t.endDate)}\n${t.text}\nOpen trip: ${t.link}`)
    .join('\n\n');
  const html = trips
    .map(
      (t) =>
        `<p><strong>${escapeHtml(t.title)}</strong><br>${escapeHtml(dateRange(t.startDate, t.endDate))}</p>` +
        `<p>${escapeHtml(t.text)}</p>` +
        `<p><a href="${escapeHtml(t.link)}">Open trip</a></p>`,
    )
    .join('');

  return {
    subject,
    text: `${text}\n\n${FOOTER}\n`,
    html: `${html}<p><small>${escapeHtml(FOOTER)}</small></p>`,
  };
};

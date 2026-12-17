import { escapeHtml } from '../utils/escapeHtml.js';
import { dateRange } from './dates.js';

const FALLBACK_NAME = 'A Wandr user';

export const tripShared = ({ ownerName, title, startDate, endDate, role, link }) => {
  const owner = ownerName || FALLBACK_NAME;
  const as = role === 'viewer' ? 'as a viewer.' : 'as an editor.';
  const added = `${owner} added you to "${title}" on Wandr ${as}`;
  const dates = dateRange(startDate, endDate);
  const leave = 'You can leave this trip at any time from the trip page.';

  return {
    subject: `${owner} shared "${title}" with you`,
    text: `${added}\n\n${dates}\n\nOpen trip: ${link}\n\n${leave}\n`,
    html:
      `<p>${escapeHtml(added)}</p>` +
      `<p>${escapeHtml(dates)}</p>` +
      `<p><a href="${escapeHtml(link)}">Open trip</a></p>` +
      `<p><small>${escapeHtml(leave)}</small></p>`,
  };
};

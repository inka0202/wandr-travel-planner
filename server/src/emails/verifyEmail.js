import { LIMITS } from '../config/plans.js';
import { escapeHtml } from '../utils/escapeHtml.js';

export const verifyEmail = ({ name, link }) => {
  const hi = name ? `Hi ${name},` : 'Hi,';
  const ask = 'please confirm this email address for your Wandr account.';
  const valid = `The link is valid for ${LIMITS.verifyTokenHours} hours.`;
  const ignore = "If you didn't create a Wandr account, you can ignore this email.";

  return {
    subject: 'Confirm your Wandr email',
    text: `${hi} ${ask}\n\nOpen the link and press Confirm email: ${link}\n\n${valid} ${ignore}\n`,
    html:
      `<p>${escapeHtml(hi)} ${ask}</p>` +
      `<p>Open the link and press Confirm email: <a href="${escapeHtml(link)}">${escapeHtml(link)}</a></p>` +
      `<p>${valid} ${escapeHtml(ignore)}</p>`,
  };
};

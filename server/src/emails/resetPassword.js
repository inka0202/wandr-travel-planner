import { LIMITS } from '../config/plans.js';
import { escapeHtml } from '../utils/escapeHtml.js';

export const resetPassword = ({ link }) => {
  const ask = 'Someone asked to reset the password for your Wandr account.';
  const open = 'Open the link and set a new password:';
  const valid = `The link is valid for ${LIMITS.resetTokenMinutes} minutes and works once.`;
  const ignore = "If it wasn't you, ignore this email; your password stays the same.";

  return {
    subject: 'Reset your Wandr password',
    text: `${ask} ${open} ${link}\n\n${valid} ${ignore}\n`,
    html:
      `<p>${ask} ${open} <a href="${escapeHtml(link)}">${escapeHtml(link)}</a></p>` +
      `<p>${valid} ${escapeHtml(ignore)}</p>`,
  };
};

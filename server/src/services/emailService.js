import { env } from '../config/env.js';
import { BUDGETS } from '../config/plans.js';
import { fetchWithTimeout } from '../utils/fetchWithTimeout.js';
import { spendBudget, refundBudget, budgetUsed } from './quotaService.js';
import { templates } from '../emails/index.js';

const BREVO_URL = 'https://api.brevo.com/v3/smtp/email';

const limitFor = (priority) => {
  const limit = BUDGETS.email.stopAfter[priority];
  if (!limit) throw new Error(`Unknown email priority: ${priority}`);
  return limit;
};

const log = (template, reason, status) =>
  console.warn('[email]', JSON.stringify({ template, reason, ...(status && { status }) }));

export const hasRoom = async (priority) => (await budgetUsed('email')) < limitFor(priority);

/**
 * @param {object} options
 * @param {1 | 2 | 3} options.priority  1 = verification and reset, which always keep room
 * @param {string} options.template  a key of emails/index.js
 * @param {string} options.to
 * @param {object} [options.data]  passed to the template
 * @returns {Promise<{ sent: true } | { sent: false, reason: 'BUDGET' | 'PROVIDER' | 'NOT_CONFIGURED' }>}
 */
export const send = async ({ priority, template, to, data = {} }) => {
  const render = templates[template];
  if (!render) throw new Error(`Unknown email template: ${template}`);
  const limit = limitFor(priority);
  const { subject, text, html } = render(data);

  if (!env.BREVO_API_KEY || !env.EMAIL_FROM) {
    log(template, 'NOT_CONFIGURED');
    return { sent: false, reason: 'NOT_CONFIGURED' };
  }

  try {
    await spendBudget('email', limit);
  } catch (err) {
    if (err.code !== 'EMAIL_BUDGET_EXHAUSTED') throw err;
    log(template, 'BUDGET');
    return { sent: false, reason: 'BUDGET' };
  }

  let status;
  try {
    const res = await fetchWithTimeout(BREVO_URL, undefined, {
      method: 'POST',
      headers: { 'api-key': env.BREVO_API_KEY, accept: 'application/json' },
      body: {
        sender: { email: env.EMAIL_FROM, name: env.EMAIL_FROM_NAME },
        to: [{ email: to }],
        subject,
        textContent: text,
        htmlContent: html,
      },
      service: 'brevo',
      redact: [env.BREVO_API_KEY, to],
    });
    if (res.ok) return { sent: true };
    status = res.status;
  } catch {
    // No answer (timeout or network): handled below, like a refused email.
  }

  // Brevo didn't take the email, so it doesn't count against the day.
  await refundBudget('email');
  log(template, 'PROVIDER', status);
  return { sent: false, reason: 'PROVIDER' };
};

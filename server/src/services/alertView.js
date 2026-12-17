import { can } from '../access/can.js';
import { alertWindow } from '../utils/alertRules.js';

export const alertSummary = async (ctx, now = new Date()) => {
  if (ctx.role !== 'owner') return null;
  const allowed = await can(ctx, 'toggleAlerts');
  return {
    enabled: Boolean(ctx.trip.alerts?.enabled),
    canToggle: allowed.ok,
    deniedCode: allowed.ok ? null : allowed.code,
    window: alertWindow(ctx.trip, now),
  };
};

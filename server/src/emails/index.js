import { verifyEmail } from './verifyEmail.js';
import { resetPassword } from './resetPassword.js';
import { tripShared } from './tripShared.js';
import { forecastAlert } from './forecastAlert.js';

// One entry per email: (data) => ({ subject, text, html }). Features add their own.
export const templates = { verifyEmail, resetPassword, tripShared, forecastAlert };

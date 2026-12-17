import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { MESSAGES as M, errorMessage, verifyBannerMessage } from '../src/lib/messages.js';

const DOC = fs.readFileSync(new URL('../../docs/architecture.md', import.meta.url), 'utf8');

// Rows like "| M23a | When … | Message | Source |"
const docMessages = new Map(
  [...DOC.matchAll(/^\| (M\d+a?) +\|[^|]*\| ([^|]+?) +\|/gm)].map(([, id, text]) => [id, text]),
);

// Templates filled with the document's own placeholders.
const filled = {
  M28: M.M28('[date]'),
  M31a: M.M31a('[n]'),
  M34: M.M34('[time]'),
  M38: M.M38('[destination]'),
  M50a: M.M50a('[n]'),
  M54: M.M54('[date]'),
  M44a: M.M44a('[n]'),
  M44b: M.M44b('[n]'),
  M45a: M.M45a('[n]'),
  M45c: M.M45c('[years]'),
  M46: M.M46('[n]'),
  M68a: M.M68a('[n]'),
  M73a: M.M73a('[n]'),
  M76: M.M76('[n]'),
  M78: M.M78('[min]', '[max]'),
  M79: M.M79('[min]', '[max]'),
  M94a: M.M94a('[date]'),
  M97: M.M97('[city]'),
  M98a: M.M98a('[n]'),
};

describe('messages match the architecture doc word for word', () => {
  it('every numbered message in the doc exists here with the same text', () => {
    assert.ok(docMessages.size >= 50, `found only ${docMessages.size} rows`);
    for (const [id, text] of docMessages) {
      const ours = filled[id] ?? M[id];
      assert.equal(typeof ours, 'string', `${id} is missing`);
      assert.equal(ours, text, id);
    }
  });

  it('every other text appears in the doc', () => {
    const named = Object.entries(M).filter(([key]) => !/^M\d+a?(_|$)/.test(key));
    const samples = {
      DRAFT_BANNER: M.DRAFT_BANNER('[destination]'),
      ADD_ATTRACTIONS_NEAR: M.ADD_ATTRACTIONS_NEAR('[destination]'),
      SEARCH_HINT: M.SEARCH_HINT('[used]', '[limit]'),
      M44b: M.M44b('[n]'),
      M45c: M.M45c('[years]'),
      CHAT_FORECAST_UPDATE: M.CHAT_FORECAST_UPDATE('rain', 'Sat, Dec 14'),
      CHAT_REMOVED: M.CHAT_REMOVED('[Name]'),
      CHAT_LEFT: M.CHAT_LEFT('[Name]'),
      VERIFY_BANNER_SENT: M.VERIFY_BANNER_SENT('[email]'),
      VERIFY_BANNER_NOT_SENT: M.VERIFY_BANNER_NOT_SENT('[email]'),
      VERIFY_RESENT: M.VERIFY_RESENT('[email]'),
      FORGOT_SENT: M.FORGOT_SENT('[email]'),
      SAVE_PERCENT: M.SAVE_PERCENT('[n]'),
      PER_MONTH: M.PER_MONTH('[price]'),
      PER_YEAR: M.PER_YEAR('[price]'),
      BENEFIT_SEARCHES: M.BENEFIT_SEARCHES('[n]'),
      BENEFIT_TRIPS: M.BENEFIT_TRIPS('[n]'),
      BENEFIT_SHARING: M.BENEFIT_SHARING('[n]'),
      BENEFIT_AI: M.BENEFIT_AI('[n]'),
      PLUS_PRICES: M.PLUS_PRICES('[price]', '[price]', '[n]'),
      CELL_PEOPLE: M.CELL_PEOPLE('[n]'),
      CELL_AI_OWN: M.CELL_AI_OWN('[n]'),
      CELL_AI_ALL: M.CELL_AI_ALL('[n]'),
      PLUS_INTERVAL: M.PLUS_INTERVAL(M.YEARLY),
      RENEWS_ON: M.RENEWS_ON('[date]'),
      LOGGED_IN_AS: M.LOGGED_IN_AS('[email]'),
      PEOPLE_COUNT: M.PEOPLE_COUNT('[n]', 8),
      YOU: M.YOU('[Owner name]'),
      SHARED_BY: M.SHARED_BY('[owner name]'),
      CHAT_COUNTER: M.CHAT_COUNTER('[n]', 1000),
      CHAT_NEW_JUMP: M.CHAT_NEW_JUMP('[n]'),
      TAB_CHAT_UNREAD: M.TAB_CHAT_UNREAD('[n]'),
      CHAT_NEW_BADGE: M.CHAT_NEW_BADGE('[n]'),
      UNREAD_OVER_MAX: M.UNREAD_OVER_MAX(99),
      AI_WELCOME: M.AI_WELCOME('[destination]'),
      AI_STARTER_DAYS: M.AI_STARTER_DAYS('[n]'),
      AI_ALLOWANCE: M.AI_ALLOWANCE('[n]', '[limit]'),
      AI_ASKED: M.AI_ASKED('[Name]'),
      AI_ADD_ALL: M.AI_ADD_ALL('[n]'),
      AI_ADDED_MANY_TOAST: M.AI_ADDED_MANY_TOAST('[n]'),
      RATING_LINE: M.RATING_LINE('[avg]', '[n]'),
      SAVED_ON_DEVICE: M.SAVED_ON_DEVICE('[date, time]'),
      RATING_LINE_ONE: M.RATING_LINE_ONE('[avg]'),
      RATING_LABEL: M.RATING_LABEL('[avg]', '[n]'),
      RATING_LABEL_ONE: M.RATING_LABEL_ONE('[avg]'),
      RATING_ALT: M.RATING_ALT('[avg]', '[n]'),
      RATING_ALT_ONE: M.RATING_ALT_ONE('[avg]'),
      YOUR_RATING_BUTTON: M.YOUR_RATING_BUTTON('[n]'),
      RATE_TITLE: M.RATE_TITLE('[attraction name]'),
      STARS: M.STARS('[n]'),
      REVIEW_COUNTER: M.REVIEW_COUNTER('[n]', 500),
      TRIP_COUNT: M.TRIP_COUNT('[n]'),
      COMPARE_SELECT: M.COMPARE_SELECT('[min]', '[max]'),
      COMPARE_SELECTED: M.COMPARE_SELECTED('[n]', '[max]'),
      COMPARE_MAX: M.COMPARE_MAX('[max]'),
      COMPARE_NEED: M.COMPARE_NEED('[min]'),
      COMPARE_COMFORT: M.COMPARE_COMFORT('[min]', '[max]'),
      FORECAST_PART: M.FORECAST_PART('[n]', '[m]'),
      TEMP_CELL: M.TEMP_CELL('[high]', '[low]'),
      TEMP_LABEL: M.TEMP_LABEL('[high]', '[low]'),
      RAIN_CELL: M.RAIN_CELL('[n]'),
      WIND_CELL: M.WIND_CELL('[n]'),
      PLACES: M.PLACES('[n]'),
      RATED_PLACES: M.RATED_PLACES('[k]', '[n]'),
      PARTNER_LOGGED_IN: M.PARTNER_LOGGED_IN('[email]'),
      VERIFY_BANNER_PARTNER_SENT: M.VERIFY_BANNER_PARTNER_SENT('[email]'),
      VERIFY_BANNER_PARTNER_NOT_SENT: M.VERIFY_BANNER_PARTNER_NOT_SENT('[email]'),
      LAST_DAYS: M.LAST_DAYS('[n]'),
      CHART_SUMMARY: M.CHART_SUMMARY('[title]', '[period]', '[n]'),
    };
    for (const [key, value] of named) {
      const text = samples[key] ?? value;
      assert.equal(typeof text, 'string', `${key} needs a sample`);
      assert.ok(DOC.includes(text), `${key}: "${text}" is not in the doc`);
    }
  });
});

const failed = (code, details) => ({
  response: { data: { error: { code, details, message: 'DEV NOTE' } } },
});

describe('errorMessage', () => {
  it('no response from the server: the connection message', () => {
    assert.equal(errorMessage(new Error('Network Error')), M.CONNECTION_ERROR);
    assert.equal(errorMessage(undefined), M.CONNECTION_ERROR);
  });

  it('never shows the server message; unknown codes and INTERNAL give M43', () => {
    for (const code of ['INTERNAL', 'SOMETHING_NEW', undefined]) {
      assert.equal(errorMessage(failed(code)), M.M43, String(code));
    }
    assert.equal(errorMessage({ response: { data: 'not json' } }), M.M43);
  });

  it('maps every code the server sends (hand-written expectations)', () => {
    const expected = [
      ['INVALID_CREDENTIALS', M.INVALID_CREDENTIALS],
      ['EMAIL_EXISTS', M.EMAIL_EXISTS],
      ['VALIDATION_ERROR', M.M43],
      ['INVALID_JSON', M.M43],
      ['INVALID_ID', M.M43],
      ['EMAIL_NOT_VERIFIED', M.M9],
      ['TRIP_LIMIT_AI', M.M6],
      ['TRIP_LIMIT_PLUS', M.M7],
      ['TRIP_LIMIT_OVER_FREE', M.M8],
      ['PLUS_REQUIRED', M.M12],
      ['PARTNER_NO_TRIPS', M.M18],
      ['PARTNER_NO_SEARCH', M.M93],
      ['PARTNER_ONLY', M.M92],
      ['TRIP_VIEWER_READ_ONLY', M.M23],
      ['TRIP_FROZEN', M.M26],
      ['TRIP_OVER_FREE_LIMIT', M.M27],
      ['SHARING_FROZEN', M.M24],
      ['CHAT_READ_ONLY', M.M25],
      ['CHAT_RATE_LIMITED', M.M62],
      ['AI_FREE_SCOPE', M.M32],
      ['AI_EDITORS_WITH_PLUS_ONLY', M.M33],
      ['NOT_TRIP_OWNER', M.M43],
      ['OWNER_CANNOT_LEAVE', M.M43],
      ['COPY_NOT_ALLOWED', M.M43],
      ['TRIP_NOT_FOUND', M.M20],
      ['INVITEE_NOT_FOUND', M.M13],
      ['ALREADY_MEMBER', M.M14],
      ['MEMBER_LIMIT', M.M15],
      ['INVITEE_UNVERIFIED', M.M16],
      ['INVITEE_PARTNER', M.M17],
      ['TRIP_VERSION_CONFLICT', M.M23a],
      ['ALREADY_PLUS', M.M43],
      ['RATE_LIMITED', M.RATE_LIMITED],
      ['DAILY_SEARCH_LIMIT', M.M1],
      ['AI_DAILY_LIMIT', M.M32a],
      ['AI_TRIP_REQUIRED', M.M67],
      ['ALREADY_AI_TRIP', M.M43],
      ['AI_RATE_LIMITED', M.M65],
      ['ATTRACTIONS_UPSTREAM', M.M35],
      ['OPENTRIPMAP_BUDGET_EXHAUSTED', M.M35a],
      ['GEOCODE_UPSTREAM', M.M37],
      ['GEOCODE_BUDGET_EXHAUSTED', M.M37a],
      ['UPSTREAM_TIMEOUT', M.M43],
      ['UPSTREAM_UNAVAILABLE', M.M43],
      ['AI_UNAVAILABLE', M.M34a],
      ['EMAIL_BUDGET_EXHAUSTED', M.M41],
      ['PAYMENTS_UNAVAILABLE', M.M42],
      ['PARTNER_CANNOT_BUY_PLUS', M.M43],
      ['NO_BILLING_ACCOUNT', M.M43],
      ['CHECKOUT_SESSION_NOT_FOUND', M.M43],
      ['NAME_REQUIRED', M.NAME_PROMPT],
      ['TOKEN_INVALID', M.LINK_EXPIRED_LOG_IN],
      ['ALREADY_VERIFIED', M.ALREADY_VERIFIED],
      ['EMAIL_UNAVAILABLE', M.EMAIL_UNAVAILABLE],
      ['WRONG_PASSWORD', M.WRONG_PASSWORD],
      ['ACCOUNT_DELETION_INCOMPLETE', M.ACCOUNT_DELETION_INCOMPLETE],
      ['RATING_STARS_INVALID', M.M68],
      ['PARTNER_NO_RATINGS', M.M43],
      ['FOLDER_NAME_EMPTY', M.M73],
      ['FOLDER_NAME_TAKEN', M.M73b],
      ['FOLDER_NAME_RESERVED', M.M73c],
      ['FOLDER_NOT_FOUND', M.M75],
    ];
    for (const [code, text] of expected) assert.equal(errorMessage(failed(code)), text, code);
  });

  it('rating: M68a with the limit from /me, M10 for an unverified user', () => {
    assert.equal(
      errorMessage(failed('REVIEW_TOO_LONG'), { on: 'rating', reviewMaxChars: 500 }),
      'Reviews can be up to 500 characters',
    );
    assert.equal(errorMessage(failed('EMAIL_NOT_VERIFIED'), { on: 'rating' }), M.M10);
  });

  it('folders: M73a with the limit from /me, M21 for a trip that is gone', () => {
    assert.equal(
      errorMessage(failed('FOLDER_NAME_TOO_LONG'), { on: 'folders', folderNameMaxChars: 60 }),
      'Folder names can be up to 60 characters',
    );
    assert.equal(errorMessage(failed('TRIP_NOT_FOUND'), { on: 'folders' }), M.M21);
  });

  it('picks the text by where it happened', () => {
    const cases = [
      [failed('RATE_LIMITED'), { on: 'search' }, M.M3],
      [failed('RATE_LIMITED'), { on: 'login' }, M.LOGIN_RATE_LIMITED],
      [failed('RATE_LIMITED'), { on: 'register' }, M.REGISTER_RATE_LIMITED],
      [failed('VALIDATION_ERROR'), { on: 'login' }, M.INVALID_CREDENTIALS],
      [failed('INTERNAL'), { on: 'login' }, M.M43],
      [failed('TRIP_NOT_FOUND'), { on: 'editTrip' }, M.M21],
      [failed('TRIP_NOT_FOUND'), { on: 'sharedTrip' }, M.M60],
      [failed('COPY_NOT_ALLOWED'), { on: 'sharedTrip' }, M.M61],
      [failed('PARTNER_NO_TRIPS'), { on: 'sharedTrip' }, M.M18],
      [failed('EMAIL_NOT_VERIFIED'), { on: 'sharedTrip' }, M.M9],
      [failed('EMAIL_NOT_VERIFIED'), { on: 'rating' }, M.M10],
      [failed('EMAIL_NOT_VERIFIED'), { on: 'buyPlus' }, M.M11],
      [failed('UPSTREAM_TIMEOUT'), { on: 'search' }, M.M37],
      [failed('UPSTREAM_UNAVAILABLE'), { on: 'attractions' }, M.M35],
      [failed('RATE_LIMITED'), { on: 'resendVerification' }, M.RESEND_RATE_LIMITED],
      [failed('RATE_LIMITED'), { on: 'authToken' }, M.AUTH_TOKEN_RATE_LIMITED],
      [failed('TOKEN_INVALID'), { loggedIn: false }, M.LINK_EXPIRED_LOG_IN],
      [failed('TOKEN_INVALID'), { loggedIn: true }, M.LINK_EXPIRED],
      [failed('TOKEN_INVALID'), { on: 'resetPassword', loggedIn: false }, M.LINK_EXPIRED],
      [failed('RATE_LIMITED'), { on: 'resetPassword' }, M.AUTH_TOKEN_RATE_LIMITED],
      [failed('RATE_LIMITED'), { on: 'forgotPassword' }, M.FORGOT_RATE_LIMITED],
      [failed('EMAIL_BUDGET_EXHAUSTED'), { on: 'forgotPassword' }, M.M41],
      [failed('RATE_LIMITED'), { on: 'changePassword' }, M.WRONG_PASSWORD_RATE_LIMITED],
      [failed('RATE_LIMITED'), { on: 'deleteAccount' }, M.WRONG_PASSWORD_RATE_LIMITED],
    ];
    for (const [err, context, text] of cases) {
      assert.equal(errorMessage(err, context), text, JSON.stringify(context));
    }
  });

  it('uses details: AI slot, plan, reset time and next free date', () => {
    assert.equal(errorMessage(failed('TRIP_LIMIT_MANUAL', { aiSlotFree: true })), M.M4);
    assert.equal(errorMessage(failed('TRIP_LIMIT_MANUAL', { aiSlotFree: false })), M.M5);
    assert.equal(
      errorMessage(failed('DAILY_SEARCH_LIMIT', { plan: 'unverified' })),
      `${M.M1} ${M.M2}`,
    );
    assert.equal(errorMessage(failed('AI_DAILY_LIMIT', { plan: 'plus' })), M.M32b);
    // Midnight Pacific in December is 09:00 in Warsaw.
    assert.equal(
      errorMessage(failed('AI_BUDGET_EXHAUSTED', { resetsAt: '2026-12-11T08:00:00.000Z' })),
      M.M34('09:00'),
    );
  });

  it('puts the searched name in M38 exactly as typed', () => {
    const typed = 'Kraków "<b>"';
    assert.equal(
      errorMessage(failed('GEOCODE_NO_RESULTS'), { destination: typed }),
      `We couldn't find "${typed}". Check the spelling and try again.`,
    );
  });
});

describe('verifyBannerMessage', () => {
  const email = 'ana@example.com';

  it('sent, or unknown after a reload: the "we sent a link" text', () => {
    for (const delivery of [null, { sent: true }]) {
      assert.equal(verifyBannerMessage(email, delivery), M.VERIFY_BANNER_SENT(email));
    }
  });

  it('a Partner gets the reports wording; M41 stays the same', () => {
    const partner = (delivery) => verifyBannerMessage(email, delivery, 'partner');
    assert.equal(partner(null), M.VERIFY_BANNER_PARTNER_SENT(email));
    assert.equal(
      partner({ sent: false, error: 'EMAIL_SEND_FAILED' }),
      M.VERIFY_BANNER_PARTNER_NOT_SENT(email),
    );
    assert.equal(partner({ sent: false, error: 'EMAIL_BUDGET_EXHAUSTED' }), M.M41);
  });

  it('not sent: M41 when the budget is used up, otherwise "couldn\'t send … yet"', () => {
    assert.equal(
      verifyBannerMessage(email, { sent: false, error: 'EMAIL_BUDGET_EXHAUSTED' }),
      M.M41,
    );
    assert.equal(
      verifyBannerMessage(email, { sent: false, error: 'EMAIL_UNAVAILABLE' }),
      M.VERIFY_BANNER_NOT_SENT(email),
    );
  });
});

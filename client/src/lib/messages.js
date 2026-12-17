// test/messages.test.js checks every text word for word against the architecture doc.
// No `@/` imports and no JSX: `node --test` loads this file directly.

const WARSAW = 'Europe/Warsaw';

const formatDate = (value) =>
  new Intl.DateTimeFormat('en-US', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: WARSAW,
  }).format(new Date(value));

const formatTime = (value) =>
  new Intl.DateTimeFormat('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    timeZone: WARSAW,
  }).format(new Date(value));

export const MESSAGES = Object.freeze({
  // Search and trip limits
  M1: "You have reached today's search limit. It resets at midnight (Warsaw time).",
  M2: 'Confirm your email to search up to 60 times a day',
  M3: "You're searching too fast. Wait a few minutes and try again.",
  M4: 'Free accounts can save up to 2 trips created manually. You can still create 1 trip with the AI assistant.',
  M5: 'Free accounts can save up to 2 trips created manually.',
  M6: 'Free accounts can save 1 trip created with the AI assistant.',
  M7: "You've reached 100 saved trips. Delete a trip to save a new one.",
  M8: 'You have more trips than the Free plan allows. Upgrade to Wandr Plus, or delete trips to save a new one.',
  LOGIN_TO_SAVE: 'Log in to save your trip',
  DRAFT_BANNER: (destination) => `You have an unsaved trip to ${destination}.`,
  DRAFT_CONTINUE: 'Continue',
  DRAFT_DISCARD: 'Discard',
  DRAFT_SAVING: 'Saving your trip…',
  DRAFT_DATES_PASSED: 'The dates of this trip have passed. Search again with new dates.',

  // Email verification
  M9: 'Confirm your email to save trips',
  M10: 'Confirm your email to rate attractions',
  M11_PLUS: 'Confirm your email to upgrade to Wandr Plus',
  M11_PLACEMENT: 'Confirm your email to buy a featured placement',
  RESEND_VERIFICATION: 'Resend verification email',

  // Sharing and access
  M12: 'Trip sharing is a Wandr Plus feature',
  M13: 'No Wandr account uses this email',
  M14: 'This person already has access to the trip',
  M15: 'This trip has reached its member limit of 8 people',
  M16: 'This person needs to confirm their email before they can be added',
  M17: "Partner accounts can't be added to trips",
  M18: "Partner accounts can't save trips",
  M19: "Leave this trip? You'll lose access to the trip and its chat.",
  M20: "You don't have access to this trip",
  M21: 'This trip is no longer available',
  M22: 'You no longer have access to this trip',
  M23: 'You can view this trip but not edit it',
  M23a: 'Someone else changed this trip while you were editing. Reload to see the latest version, then make your changes again.',

  // Plus ended, frozen trips, payments and account deletion
  M24: "Your Wandr Plus has ended. People already in this trip keep their access, but the chat is read-only and you can't change sharing until you upgrade.",
  M25: "This chat is read-only because the trip owner's Wandr Plus has ended.",
  M26: "This trip is read-only because the owner's Wandr Plus has ended.",
  M27: "This trip is read-only because it's over the Free limit. Upgrade to Wandr Plus, or delete older trips to edit it.",
  M27a: 'Your Wandr Plus has ended. Nothing was deleted. Trips over the Free limit are read-only until you upgrade or delete trips.',
  M28: (date) => `Plus until ${date}`,
  M29: 'Your last payment failed. Update your card to keep Wandr Plus.',
  M30: "Your folders are hidden while you're on the Free plan. They come back when you upgrade.",
  M31: 'Finishing your upgrade…',
  M31a: (n) =>
    `Deleting your account cancels Wandr Plus at once, with no refund. Trips you own are deleted, including ${n} shared trips; their members will lose them.`,
  M31b: 'Deleting your account ends your featured placements at once, with no refund, including any waiting for approval.',
  M51: "You're on Wandr Plus. Your new limits work right away.",
  M52: "We haven't received confirmation of your payment yet. This usually takes a few minutes.",
  M53: "Checkout cancelled. You haven't been charged.",
  M54: (date) => `Your plan won't renew. You can resume it before ${date} in Manage billing.`,
  M55: "You already started a payment. We'll take you back to it.",

  // Trip sharing
  M56: "Added. They'll find the trip in their My Trips.",
  M56a: "Added. We couldn't email them, but the trip is in their My Trips.",
  M57: 'Enter a valid email address',
  M58: "They'll lose access to the trip and its chat.",
  M59: 'Anyone with it will lose access. A new link will have a different address.',
  M60: "This link doesn't work anymore. Ask the person who shared it for a new one.",
  M61: "You're already in this trip, so you don't need a copy.",

  // Group chat
  M62: "You're sending messages too fast. Wait a moment and try again.",
  M63: "Couldn't load messages.",
  M64: 'This chat is open in too many places. Reload to use it here.',

  // AI assistant
  M65: "You're sending messages too fast. Wait a few minutes and try again.",
  M66: "Couldn't load the conversation.",
  LOGGED_IN_AS: (email) => `You're logged in as ${email}.`,
  GO_TO_MY_TRIPS: 'Go to my trips',
  SHARE: 'Share',
  SHARE_TRIP: 'Share trip',
  CLOSE: 'Close',
  NEW_BADGE: 'New',
  PEOPLE: 'People',
  PEOPLE_COUNT: (n, max) => `${n} of ${max} people`,
  YOU: (name) => `${name} (you)`,
  ROLE_OWNER: 'Owner',
  ROLE_EDITOR: 'Editor',
  ROLE_VIEWER: 'Viewer',
  SHARE_EMPTY: 'Add people to plan this trip together.',
  INVITE_EMAIL: 'Email',
  INVITE_PLACEHOLDER: 'name@example.com',
  ADDING: 'Adding…',
  ROLE_HINT: 'Editors can change the trip. Viewers can only look and chat.',
  PUBLIC_LINK: 'Public link',
  LINK_HINT:
    "Anyone with the link can see the title, dates, attractions and forecast. They can't see notes, people or the chat.",
  CREATE_LINK: 'Create link',
  COPY_LINK: 'Copy link',
  REVOKE_LINK: 'Revoke link',
  COPY_FAILED: "Couldn't copy. Select the link and copy it.",
  ROLE_UPDATED: 'Role updated',
  LINK_COPIED: 'Link copied',
  LEFT_TRIP: 'You left the trip.',
  COPY_SAVED: 'Copy saved to My Trips',
  OPEN: 'Open',
  SHARED_BY: (name) => `Shared by ${name}`,
  LEAVE_TRIP: 'Leave trip',
  REMOVE_TITLE: 'Remove this person?',
  REVOKE_TITLE: 'Revoke this link?',
  SHARED_TRIP: 'Shared trip',
  SAVE_A_COPY: 'Save a copy',
  LOG_IN_TO_COPY: 'Log in to save a copy',
  PLAN_YOUR_OWN: 'Plan your own trips with Wandr.',
  UPGRADE: 'Upgrade to Wandr Plus',

  // Wandr Plus
  MONTHLY: 'Monthly',
  YEARLY: 'Yearly',
  BILLING_PERIOD: 'Billing period',
  SAVE_PERCENT: (n) => `Save ${n}%`,
  PER_MONTH: (price) => `${price} / month`,
  PER_YEAR: (price) => `${price} / year`,
  INCL_VAT: 'incl. VAT',
  BENEFIT_SEARCHES: (n) => `${n} searches a day`,
  BENEFIT_TRIPS: (n) => `Up to ${n} saved trips`,
  BENEFIT_SHARING: (n) => `Share trips with up to ${n} people and chat together`,
  BENEFIT_AI: (n) => `${n} AI messages a day, in all your AI trips`,
  BENEFIT_EXTRAS: 'Folders, destination comparison and forecast alerts',
  PLUS_SMALL_PRINT: "Cancel anytime. You keep Plus until the end of the period you've paid for.",
  TEST_MODE_NOTICE:
    'Test mode: no real payment is taken. Use the card 4242 4242 4242 4242 with any future date and any CVC.',
  CONTINUE_TO_PAYMENT: 'Continue to payment',
  OPENING_CHECKOUT: 'Opening checkout…',
  OFFLINE: "You're offline.",
  CONTINUE: 'Continue',
  CHECK_AGAIN: 'Check again',
  PLUS_TITLE: 'Wandr Plus',
  PLUS_SUBTITLE: 'Plan more trips, share them with friends and let AI help.',
  PLUS_PRICES: (month, year, n) => `${month} / month or ${year} / year (save ${n}%)`,
  LOG_IN: 'Log in',
  REGISTER: 'Register',
  ON_PLUS: "You're on Wandr Plus.",
  PARTNER_NO_PLUS:
    "Partner accounts can't buy Wandr Plus. To plan trips, register a separate user account.",
  ROW_SEARCHES: 'Searches a day',
  ROW_TRIPS: 'Saved trips',
  ROW_SHARING: 'Sharing and group chat',
  ROW_AI: 'AI assistant',
  ROW_FOLDERS: 'Folders',
  ROW_COMPARE: 'Destination comparison',
  ROW_ALERTS: 'Forecast alerts',
  CELL_PEOPLE: (n) => `Up to ${n} people`,
  CELL_AI_OWN: (n) => `${n} messages a day, in your AI trip`,
  CELL_AI_ALL: (n) => `${n} messages a day, in all your AI trips`,
  INCLUDED: 'Included',
  NOT_INCLUDED: 'Not included',
  BILLING_TITLE: 'Billing',
  FREE_PLAN: "You're on the Free plan.",
  PLUS_INTERVAL: (interval) => `Wandr Plus · ${interval}`,
  RENEWS_ON: (date) => `Renews on ${date}`,
  MANAGE_BILLING: 'Manage billing',
  MANAGE_BILLING_HINT: 'Change your card, see invoices or cancel.',
  UPDATE_CARD: 'Update card',
  UPDATING: 'Updating…',
  PLAN_TITLE: 'Plan',
  PLAN_FREE: 'Free',

  // AI assistant
  M32: 'On the Free plan, the AI assistant works only in your trip created with AI.',
  M32a: "You've used your 5 AI messages for today. They reset at midnight (Warsaw time).",
  M32b: "You've used your 25 AI messages for today. They reset at midnight (Warsaw time).",
  M33: 'Only editors with Wandr Plus can message the assistant in this trip.',
  M34: (time) =>
    `The AI assistant is unavailable until ${time} (Warsaw time). The rest of your trip works as usual.`,
  M34a: "The AI assistant isn't responding right now. Try again later.",
  AI_PANEL_NOTICE: "Don't share personal details. Messages are processed by Google Gemini.",
  AI_TRIP_POPUP: 'Want AI to plan this trip? This creates your 1 free AI trip.',
  AI_TRIP_POPUP_PLAN: 'Plan with AI',
  AI_TRIP_POPUP_NOT_NOW: 'Not now',
  AI_MESSAGE_TOO_LONG: 'Messages to the assistant can be up to 2,000 characters',
  AI_TRIP_PROMPT_PLUS: 'Plan this trip with AI',
  TAB_ASSISTANT: 'Assistant',
  AI_WELCOME: (destination) =>
    `Hi! I can suggest places in ${destination} that fit your dates and the forecast. What would you like to plan?`,
  AI_STARTER_DAYS: (n) => `Plan ${n} days here`,
  AI_STARTER_RAIN: 'What can we do if it rains?',
  AI_STARTER_BEST: 'Show the best-rated places',
  AI_PLACEHOLDER: 'Ask about this trip…',
  AI_ALLOWANCE: (n, limit) => `${n} of ${limit} messages left today`,
  AI_THINKING: 'Thinking…',
  AI_STILL_WORKING: 'Still working on it…',
  AI_LABEL: 'Wandr assistant',
  AI_ASKED: (name) => `${name} asked`,
  AI_ADD: 'Add to trip',
  AI_ADDED: 'Added',
  AI_ADD_ALL: (n) => `Add all (${n})`,
  AI_ADDED_TOAST: 'Added to your trip',
  AI_ADDED_MANY_TOAST: (n) => `${n} places added to your trip`,
  M67: 'The AI assistant works only in AI trips.',
  AI_TURN_ON_PLUS:
    "Turn this trip into an AI trip? The assistant will work here for everyone who can edit it. This can't be undone.",
  AI_TURN_ON_FREE:
    "Turn this trip into your 1 free AI trip? The assistant will work here. This can't be undone.",
  AI_TURN_ON: 'Turn on',

  // Attraction ratings
  M68: 'Choose from 1 to 5 stars',
  M68a: (n) => `Reviews can be up to ${n} characters`,
  M69: 'Your stars and review will be removed.',
  M70: "Couldn't load reviews.",
  M71: "You're offline. Try again when you're back online.",
  M72: 'Log in to rate this place',
  RATING_LINE: (avg, n) => `★ ${avg} · ${n} ratings`,
  RATING_LINE_ONE: (avg) => `★ ${avg} · 1 rating`,
  NO_RATINGS: 'No ratings yet',
  RATING_LABEL: (avg, n) => `Rated ${avg} out of 5 from ${n} ratings. Show reviews`,
  RATING_LABEL_ONE: (avg) => `Rated ${avg} out of 5 from 1 rating. Show reviews`,
  NO_RATINGS_LABEL: 'No ratings yet. Show reviews',
  RATING_ALT: (avg, n) => `Rated ${avg} out of 5 from ${n} ratings`,
  RATING_ALT_ONE: (avg) => `Rated ${avg} out of 5 from 1 rating`,
  RATE: 'Rate',
  YOUR_RATING_BUTTON: (n) => `Your rating: ★ ${n}`,
  SORT_BY: 'Sort by',
  SORT_DEFAULT: 'Default',
  SORT_RATING: 'Rating',
  YOUR_RATING: 'Your rating',
  EDITED: '(edited)',
  SHOW_MORE: 'Show more',
  REVIEWS_EMPTY: 'No reviews yet. Be the first to rate this place.',
  RATE_TITLE: (name) => `Rate ${name}`,
  ONE_STAR: '1 star',
  STARS: (n) => `${n} stars`,
  REVIEW_LABEL: 'Review (optional)',
  REVIEW_PLACEHOLDER: 'What should other travellers know?',
  REVIEW_COUNTER: (n, max) => `${n} / ${max}`,
  RATING_SAVE: 'Save',
  RATING_SAVING: 'Saving…',
  DELETE_RATING: 'Delete rating',
  DELETE_RATING_TITLE: 'Delete your rating?',
  DELETE_RATING_CONFIRM: 'Delete',
  RATING_SAVED: 'Rating saved',
  RATING_DELETED: 'Rating deleted',

  // Trip folders
  M73: 'Add a name for this folder',
  M73a: (n) => `Folder names can be up to ${n} characters`,
  M73b: 'You already have a folder with this name',
  M73c: 'This name is used for trips outside folders. Choose another name.',
  M74: 'Folders are a Wandr Plus feature',
  M75: 'This folder no longer exists.',
  M76: (n) =>
    n === 1
      ? 'Its 1 trip will move to Unsorted. No trips are deleted.'
      : `Its ${n} trips will move to Unsorted. No trips are deleted.`,

  // Destination comparison
  M77: 'Destination comparison is a Wandr Plus feature',
  M78: (min, max) => `Pick ${min} or ${max} trips to compare.`,
  M79: (min, max) =>
    `Some of these trips are no longer available. Pick ${min} or ${max} trips to compare.`,
  M80: "Couldn't load the comparison.",

  // Installable app (PWA)
  M81: "You're offline. You can still open trips you've viewed on this device.",
  M82: "This trip isn't saved on this device. Open it once while you're online to read it offline.",
  M82a: 'Not saved on this device',
  M83: 'A new version of Wandr is available.',
  SAVED_ON_DEVICE: (when) => `Saved on this device ${when}`,
  INSTALL_APP: 'Install app',
  INSTALL_WANDR: 'Install Wandr',
  INSTALL_IOS_STEP_1: 'Tap the Share button in Safari.',
  INSTALL_IOS_STEP_2: 'Choose Add to Home Screen.',
  INSTALL_IOS_STEP_3: 'Tap Add.',
  M84: "Notifications are off on this device, so we'll email you (at most once a day). To get notifications, allow them for Wandr in your browser settings.",
  M85: "To get notifications on iPhone or iPad, install Wandr first. Until then, we'll email you (at most once a day).",
  M86: 'Forecast alerts are a Wandr Plus feature',
  M87: "Alerts are paused while you're on the Free plan. They start again when you upgrade.",
  M88: "On. We'll send a notification to this device when the forecast changes a lot.",
  M89: "We'll start checking 7 days before your trip.",
  M90: 'This trip has ended, so alerts have stopped.',
  FORECAST_ALERTS: 'Forecast alerts',
  FORECAST_ALERTS_NAME: 'Forecast alerts for this trip',
  ALERTS_HINT_OFF: "We'll tell you when the forecast for this trip changes a lot.",
  ALERTS_ON: 'Forecast alerts on',
  ALERTS_OFF: 'Forecast alerts off',
  PUSH_EXPLAINER_TITLE: 'Get forecast alerts on this device?',
  PUSH_EXPLAINER_TEXT:
    "We'll send a notification when the forecast for this trip changes a lot. You can turn it off anytime.",
  ALLOW_NOTIFICATIONS: 'Allow notifications',
  NOT_NOW: 'Not now',
  HOW_TO_INSTALL: 'How to install',
  COMPARE: 'Compare',
  COMPARE_TRIPS: 'Compare trips',
  CHANGE_TRIPS: 'Change trips',
  OPEN_TRIP: 'Open trip',
  CHOOSE_TRIPS: 'Choose trips',
  BEST: 'Best',
  COMPARE_SELECT: (min, max) => `Select ${min} or ${max} trips`,
  COMPARE_SELECTED: (n, max) => `${n} of ${max} selected`,
  COMPARE_MAX: (max) => `You can compare up to ${max} trips`,
  COMPARE_NEED: (min) => `Save at least ${min} trips to compare them`,
  COMPARE_LEGEND:
    'The best value in each row is highlighted. Weather is the forecast for the trip dates.',
  COMPARE_COMFORT: (min, max) => `Best: closest to ${min}–${max} °C`,
  FORECAST_PART: (n, m) => `Forecast for ${n} of ${m} days`,
  ROW_TEMPERATURE: 'Temperature',
  ROW_RAIN: 'Chance of rain',
  ROW_WIND: 'Wind',
  ROW_ATTRACTIONS: 'Saved attractions',
  ROW_RATING: 'Average rating',
  TEMP_CELL: (high, low) => `${high}° / ${low}°`,
  TEMP_LABEL: (high, low) => `High ${high} °C, low ${low} °C`,
  RAIN_CELL: (n) => `Up to ${n}%`,
  WIND_CELL: (n) => `Up to ${n} km/h`,
  PLACES: (n) => `${n} places`,
  ONE_PLACE: '1 place',
  NO_PLACES: 'No places yet',
  RATED_PLACES: (k, n) => `${k} of ${n} places rated`,
  REMOVE_FROM_COMPARISON: 'Remove from comparison',
  NEW_FOLDER: 'New folder',
  NEW_FOLDER_IN_LIST: 'New folder…',
  PLUS_LABEL: 'Plus',
  MOVE_TO_FOLDER: 'Move to folder',
  RENAME: 'Rename',
  DELETE_FOLDER: 'Delete folder',
  DELETE_FOLDER_TITLE: 'Delete this folder?',
  UNSORTED: 'Unsorted',
  TRIP_COUNT: (n) => (n === 1 ? '1 trip' : `${n} trips`),
  FOLDER_EMPTY: 'No trips in this folder yet.',
  FOLDER_NAME_LABEL: 'Name',
  FOLDER_NAME_PLACEHOLDER: 'e.g. Summer 2027',
  RENAME_FOLDER_TITLE: 'Rename folder',
  CREATE: 'Create',
  CREATING: 'Creating…',
  SAVE: 'Save',
  SAVING: 'Saving…',
  MOVE: 'Move',
  MOVING: 'Moving…',
  FOLDER_CREATED: 'Folder created',
  FOLDER_RENAMED: 'Folder renamed',
  FOLDER_DELETED: 'Folder deleted',
  TRIP_MOVED: 'Trip moved',
  TRIP_ACTIONS: 'Trip actions',
  FOLDER_ACTIONS: 'Folder actions',

  // Unavailable services and budgets
  M35: 'Attractions are unavailable right now',
  M35a: "Attractions are unavailable right now. They'll be back after midnight (Warsaw time).",
  M36: 'Weather temporarily unavailable.',
  M37: "We can't search places right now. Try again in a moment.",
  M37a: "We can't search new places right now. Try again after midnight (Warsaw time).",
  M38: (destination) => `We couldn't find "${destination}". Check the spelling and try again.`,
  M39: 'Map needs a connection',
  M40: 'No forecast yet',
  M40a: 'The dates of this trip have passed.',
  M41: "We can't send emails right now. Try again after midnight (Warsaw time).",
  M42: 'Payments are unavailable right now. Try again in a moment.',
  M43: 'Something went wrong. Try again in a moment.',

  // Trip editing
  M44: 'Add a title for this trip',
  M44a: (n) => `Titles can be up to ${n} characters`,
  M44b: (n) => `Notes can be up to ${n} characters`,
  M45: "The end date can't be before the start date",
  M45a: (n) => `A trip can be up to ${n} days long`,
  M45b: "The start date can't be in the past",
  M45c: (years) => `The start date can be up to ${years} years ahead`,
  M46: (n) => `A trip can have up to ${n} attractions. Remove one to add another.`,
  M47: 'Someone else just saved changes to this trip. Reload to see them before you save.',
  M48: "Your changes to this trip won't be saved.",
  M48a: "Your changes to this trip won't be saved.",
  M49: "Couldn't delete this trip. Try again in a moment.",
  M49a: "You're offline. Keep this page open and save when you're back online.",
  M50: "This can't be undone.",
  M50a: (n) =>
    `It will also be removed for the ${n} people you shared it with, together with its chat. This can't be undone.`,
  DELETE_TRIP_TITLE: 'Delete this trip?',
  DELETE_TRIP: 'Delete trip',
  TRIP_DELETED: 'Trip deleted',
  NO_ATTRACTIONS_YET: 'No attractions yet.',
  EDIT: 'Edit',
  SAVE_CHANGES: 'Save changes',
  RELOAD: 'Reload',
  CHANGES_SAVED: 'Changes saved',
  DISCARD_TITLE: 'Discard your changes?',
  DISCARD: 'Discard',
  KEEP_EDITING: 'Keep editing',
  LEAVE_TITLE: 'Leave without saving?',
  LEAVE: 'Leave',
  DESTINATION_LOCKED: "The destination can't be changed after saving.",
  MOVE_UP: 'Move up',
  MOVE_DOWN: 'Move down',
  REMOVE: 'Remove',
  ADD_ATTRACTIONS: 'Add attractions',
  ADD_ATTRACTIONS_NEAR: (destination) => `Add attractions near ${destination}`,
  SEARCH_HINT: (used, limit) => `Each new search uses 1 of today's searches (${used}/${limit}).`,
  ADD: 'Add',
  ADDED: 'Added',

  // Chat
  CHAT_TOO_LONG: 'Messages can be up to 1,000 characters',
  CHAT_NOT_SENT: 'Not sent',
  CHAT_RETRY: 'Retry',
  CHAT_RECONNECTING: 'Reconnecting…',
  CHAT_FORECAST_UPDATE: (change, day) => `Forecast update: ${change} is now expected on ${day}.`,
  CHAT_REMOVED: (name) => `${name} (removed from the trip)`,
  CHAT_LEFT: (name) => `${name} (left the trip)`,
  CHAT_DELETED_USER: 'Deleted user',
  NAME_PROMPT: "Add your name so others in this trip know who's writing.",
  NAME_PROMPT_SAVE: 'Save',
  NAME_PROMPT_CANCEL: 'Cancel',
  OWNER_NO_NAME: 'A Wandr user',
  CHAT_EMPTY: 'No messages yet. Start the conversation.',
  CHAT_SHARE_HINT: 'Share this trip to chat with the people you plan it with.',
  CHAT_PLACEHOLDER: 'Write a message…',
  CHAT_SEND: 'Send',
  CHAT_COUNTER: (n, max) => `${n} / ${max.toLocaleString('en-US')}`,
  CHAT_SENDING: 'Sending…',
  CHAT_NEW_DIVIDER: 'New messages',
  CHAT_NEW_JUMP: (n) => `${n} new messages`,
  CHAT_START: 'Start of the chat',
  CHAT_TODAY: 'Today',
  CHAT_YESTERDAY: 'Yesterday',
  CHAT_ADD_NAME: 'Add your name to write',
  DISPLAY_NAME: 'Display name',
  TAB_PLAN: 'Plan',
  TAB_CHAT: 'Chat',
  TAB_CHAT_UNREAD: (n) => `Chat · ${n}`,
  CHAT_NEW_BADGE: (n) => `${n} new`,
  UNREAD_OVER_MAX: (max) => `${max}+`,

  // Partner and placements
  CITY_FULL_NEXT: (date) =>
    `This city has no free featured places right now. The next one frees up on ${date}.`,
  CITY_FULL_WAITING: 'This city has no free featured places right now. Check back in a few days.',
  PLACEMENT_WAITING: 'Waiting for approval',
  PLACEMENT_LIVE: (date) => `Live until ${date}`,
  PLACEMENT_REJECTED: 'Not approved, €20 refunded',
  PLACEMENT_NOT_REVIEWED: 'Not reviewed in time, €20 refunded',
  PLACEMENT_ENDED: 'Ended',
  PLACEMENT_ENDED_EARLY: 'Ended early',
  SPONSORED: 'Sponsored',

  // Account
  TERMS_TITLE: 'Before you continue',
  TERMS_TEXT: "We've updated our terms. Please confirm to keep using Wandr.",
  TERMS_CHECKBOX: 'I am at least 18 years old and I have read the Privacy Policy.',
  TERMS_CONTINUE: 'Continue',
  TERMS_LOG_OUT: 'Log out',
  PRIVACY_POLICY: 'Privacy Policy',
  VERIFY_BANNER_SENT: (email) =>
    `Confirm your email to save trips and rate attractions. We sent a link to ${email}.`,
  VERIFY_BANNER_NOT_SENT: (email) =>
    `Confirm your email to save trips and rate attractions. We couldn't send the link to ${email} yet.`,
  VERIFY_RESENT: (email) => `We sent a new link to ${email}. It's valid for 24 hours.`,
  RESEND_RATE_LIMITED: "You've asked for several links in the last hour. Try again later.",
  VERIFY_TITLE: 'Confirm your email',
  VERIFY_CONFIRM: 'Confirm email',
  VERIFY_DONE: 'Your email is confirmed.',
  GO_TO_TRIPS: 'Go to my trips',
  LINK_EXPIRED: 'This link has expired or was already used.',
  LINK_EXPIRED_LOG_IN: 'This link has expired or was already used. Log in and request a new one.',
  LINK_INCOMPLETE: 'This link is incomplete. Open the link from your email again.',
  AUTH_TOKEN_RATE_LIMITED: 'Too many attempts. Wait a few minutes and try again.',
  ALREADY_VERIFIED: 'Your email is already confirmed.',
  EMAIL_UNAVAILABLE: "We couldn't send the email right now. Try again in a moment.",
  FORGOT_PASSWORD_LINK: 'Forgot password?',
  FORGOT_TITLE: 'Reset your password',
  FORGOT_SUBMIT: 'Send reset link',
  FORGOT_SENT: (email) =>
    `If an account exists for ${email}, we've sent a link to reset your password. It's valid for 30 minutes.`,
  BACK_TO_LOGIN: 'Back to login',
  FORGOT_RATE_LIMITED: 'Too many reset requests. Try again in an hour.',
  RESET_TITLE: 'Set a new password',
  RESET_SUBMIT: 'Set new password',
  PASSWORDS_DONT_MATCH: "The passwords don't match.",
  PASSWORD_RESET_DONE: 'Your password has been changed. Log in with your new password.',
  REQUEST_NEW_LINK: 'Request a new link',
  PASSWORD_CHANGED: "Your password has been changed. You've been logged out on your other devices.",
  WRONG_PASSWORD: 'Your current password is wrong.',
  WRONG_PASSWORD_RATE_LIMITED: 'Too many wrong passwords. Wait 15 minutes and try again.',
  ACCOUNT_TITLE: 'Account',
  EMAIL_CONFIRMED: 'Email confirmed',
  EMAIL_NOT_CONFIRMED: 'Not confirmed yet',
  DISPLAY_NAME_HINT: 'Shown to people in your shared trips. Up to 60 characters.',
  SAVED: 'Saved.',
  DELETE_ACCOUNT_TEXT: 'Permanently delete your account and everything in it.',
  DELETE_ACCOUNT: 'Delete account',
  DELETE_TITLE: 'Delete your account?',
  DELETE_TEXT_USER: "Your trips and everything in them will be deleted. This can't be undone.",
  DELETE_TEXT_PARTNER: "Your account will be deleted. This can't be undone.",
  DELETE_CONFIRM: 'Delete my account',
  CANCEL: 'Cancel',
  DELETING: 'Deleting…',
  ACCOUNT_DELETED: 'Your account has been deleted.',
  ACCOUNT_DELETION_INCOMPLETE:
    "Your account has been closed, but we couldn't remove all of its data yet. It will be removed soon.",

  // Existing app messages
  INVALID_CREDENTIALS: 'Invalid email or password.',
  LOGIN_RATE_LIMITED: 'Too many attempts. Wait 15 minutes and try again.',
  EMAIL_EXISTS: 'That email is already registered.',
  EMAIL_EXISTS_LINK: 'Log in instead.',
  REGISTER_RATE_LIMITED: 'Too many accounts created. Try again in an hour.',
  RATE_LIMITED: 'Too many requests. Try again in 15 minutes.',
  CONNECTION_ERROR: 'Connection failed. Check your internet and try again.',
  TRIPS_LOAD_FAILED: "Couldn't load your trips.",
  TRY_AGAIN: 'Try again',
});

const M = MESSAGES;

// The same code can need a different text depending on where it happened.
const RATE_LIMITED_BY_PLACE = {
  search: M.M3,
  login: M.LOGIN_RATE_LIMITED,
  register: M.REGISTER_RATE_LIMITED,
  resendVerification: M.RESEND_RATE_LIMITED,
  authToken: M.AUTH_TOKEN_RATE_LIMITED,
  resetPassword: M.AUTH_TOKEN_RATE_LIMITED,
  forgotPassword: M.FORGOT_RATE_LIMITED,
  // Shared with failed logins: the login limiter counts wrong passwords on both.
  changePassword: M.WRONG_PASSWORD_RATE_LIMITED,
  deleteAccount: M.WRONG_PASSWORD_RATE_LIMITED,
};
const UPSTREAM_BY_PLACE = { search: M.M37, attractions: M.M35 };
// A dead public link looks the same whatever the reason.
const NOT_FOUND_BY_PLACE = { editTrip: M.M21, sharedTrip: M.M60, folders: M.M21 };
const NOT_VERIFIED_BY_PLACE = {
  rating: M.M10,
  buyPlus: M.M11_PLUS,
  buyPlacement: M.M11_PLACEMENT,
};

const BY_CODE = {
  INVALID_CREDENTIALS: () => M.INVALID_CREDENTIALS,
  // A malformed email on login must not hint which part was wrong.
  VALIDATION_ERROR: (_, { on, compare }) => {
    if (on === 'login') return M.INVALID_CREDENTIALS;
    return on === 'compare' && compare ? M.M78(compare.min, compare.max) : M.M43;
  },
  EMAIL_EXISTS: () => M.EMAIL_EXISTS,
  EMAIL_NOT_VERIFIED: (_, { on }) => NOT_VERIFIED_BY_PLACE[on] ?? M.M9,
  TRIP_LIMIT_MANUAL: (details) => (details?.aiSlotFree ? M.M4 : M.M5),
  TRIP_LIMIT_AI: () => M.M6,
  TRIP_LIMIT_PLUS: () => M.M7,
  TRIP_LIMIT_OVER_FREE: () => M.M8,
  PLUS_REQUIRED: (_, { on }) => ({ compare: M.M77, alerts: M.M86 })[on] ?? M.M12,
  TRIP_ENDED: () => M.M90,
  PARTNER_NO_TRIPS: () => M.M18,
  TRIP_VIEWER_READ_ONLY: () => M.M23,
  TRIP_FROZEN: () => M.M26,
  TRIP_OVER_FREE_LIMIT: () => M.M27,
  SHARING_FROZEN: () => M.M24,
  CHAT_READ_ONLY: () => M.M25,
  CHAT_RATE_LIMITED: () => M.M62,
  AI_FREE_SCOPE: () => M.M32,
  AI_EDITORS_WITH_PLUS_ONLY: () => M.M33,
  AI_TRIP_REQUIRED: () => M.M67,
  RATING_STARS_INVALID: () => M.M68,
  REVIEW_TOO_LONG: (_, { reviewMaxChars }) => M.M68a(reviewMaxChars),
  PARTNER_NO_RATINGS: () => M.M43,
  FOLDER_NAME_EMPTY: () => M.M73,
  FOLDER_NAME_TOO_LONG: (_, { folderNameMaxChars }) => M.M73a(folderNameMaxChars),
  FOLDER_NAME_TAKEN: () => M.M73b,
  FOLDER_NAME_RESERVED: () => M.M73c,
  FOLDER_NOT_FOUND: () => M.M75,
  ALREADY_AI_TRIP: () => M.M43,
  TRIP_NOT_FOUND: (_, { on }) => NOT_FOUND_BY_PLACE[on] ?? M.M20,
  INVITEE_NOT_FOUND: () => M.M13,
  GEOCODE_NO_RESULTS: (_, { destination }) => M.M38(destination),
  ALREADY_MEMBER: () => M.M14,
  MEMBER_LIMIT: () => M.M15,
  INVITEE_UNVERIFIED: () => M.M16,
  INVITEE_PARTNER: () => M.M17,
  TRIP_VERSION_CONFLICT: () => M.M23a,
  CITY_FULL: (details) =>
    details?.nextFreeAt ? M.CITY_FULL_NEXT(formatDate(details.nextFreeAt)) : M.CITY_FULL_WAITING,
  RATE_LIMITED: (_, { on }) => RATE_LIMITED_BY_PLACE[on] ?? M.RATE_LIMITED,
  DAILY_SEARCH_LIMIT: (details) => (details?.plan === 'unverified' ? `${M.M1} ${M.M2}` : M.M1),
  AI_DAILY_LIMIT: (details) => (details?.plan === 'plus' ? M.M32b : M.M32a),
  AI_RATE_LIMITED: () => M.M65,
  ATTRACTIONS_UPSTREAM: () => M.M35,
  OPENTRIPMAP_BUDGET_EXHAUSTED: () => M.M35a,
  GEOCODE_UPSTREAM: () => M.M37,
  GEOCODE_BUDGET_EXHAUSTED: () => M.M37a,
  UPSTREAM_TIMEOUT: (_, { on }) => UPSTREAM_BY_PLACE[on] ?? M.M43,
  UPSTREAM_UNAVAILABLE: (_, { on }) => UPSTREAM_BY_PLACE[on] ?? M.M43,
  AI_BUDGET_EXHAUSTED: (details) =>
    details?.resetsAt ? M.M34(formatTime(details.resetsAt)) : M.M34a,
  AI_UNAVAILABLE: () => M.M34a,
  EMAIL_BUDGET_EXHAUSTED: () => M.M41,
  PAYMENTS_UNAVAILABLE: () => M.M42,
  COPY_NOT_ALLOWED: (_, { on }) => (on === 'sharedTrip' ? M.M61 : M.M43),
  // The UI never offers these actions.
  PARTNER_CANNOT_BUY_PLUS: () => M.M43,
  NO_BILLING_ACCOUNT: () => M.M43,
  NAME_REQUIRED: () => M.NAME_PROMPT,
  // The reset page offers "Request a new link" itself, so it never says "Log in".
  TOKEN_INVALID: (_, { on, loggedIn }) =>
    loggedIn || on === 'resetPassword' ? M.LINK_EXPIRED : M.LINK_EXPIRED_LOG_IN,
  ALREADY_VERIFIED: () => M.ALREADY_VERIFIED,
  EMAIL_UNAVAILABLE: () => M.EMAIL_UNAVAILABLE,
  WRONG_PASSWORD: () => M.WRONG_PASSWORD,
  ACCOUNT_DELETION_INCOMPLETE: () => M.ACCOUNT_DELETION_INCOMPLETE,
};

/**
 * The text to show for a failed API call. Never the server's `message`.
 *
 * @param {unknown} err  an axios error (or anything thrown)
 * @param {object} [context]
 * @param {string} [context.on]  where it happened: 'search', 'attractions', 'login', 'register',
 *   'editTrip', 'rating', 'buyPlus', 'buyPlacement', 'resendVerification', 'authToken',
 *   'forgotPassword', 'resetPassword', 'changePassword', 'deleteAccount', 'sharedTrip', 'folders',
 *   'compare'
 * @param {string} [context.destination]  what the user searched for (M38)
 * @param {boolean} [context.loggedIn]  TOKEN_INVALID: logged-out visitors are told to log in
 * @param {number} [context.reviewMaxChars]  REVIEW_TOO_LONG: the limit from `/me`
 * @param {number} [context.folderNameMaxChars]  FOLDER_NAME_TOO_LONG: the limit from `/me`
 * @param {{ min: number, max: number }} [context.compare]  VALIDATION_ERROR on 'compare' (M78)
 * @returns {string}
 */
// For a code that arrives outside an error, e.g. `access.editDeniedCode`.
export const codeMessage = (code, context = {}) => {
  const pick = BY_CODE[code];
  return pick ? pick(undefined, context) : M.M43;
};

export const errorMessage = (err, context = {}) => {
  if (!err?.response) return M.CONNECTION_ERROR;
  const { code, details } = err.response.data?.error ?? {};
  const pick = BY_CODE[code];
  return pick ? pick(details, context) : M.M43;
};

/**
 * The verification banner's text. After a reload the registration result is gone, so the
 * banner assumes the email was sent.
 * @param {string} email  the account's own address
 * @param {{ sent: boolean, error?: string } | null} delivery  from registration, this session
 */
export const verifyBannerMessage = (email, delivery) => {
  if (!delivery || delivery.sent) return M.VERIFY_BANNER_SENT(email);
  if (delivery.error === 'EMAIL_BUDGET_EXHAUSTED') return M.M41;
  return M.VERIFY_BANNER_NOT_SENT(email);
};

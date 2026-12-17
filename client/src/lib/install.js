// No `@/` imports and no JSX: `node --test` loads this file directly.

const IOS = /iPhone|iPad|iPod/;
// iPadOS reports itself as a Mac; touch tells them apart.
const IPAD_AS_MAC = /Macintosh/;
// Only Safari can add to the home screen on iOS.
const IOS_OTHER_BROWSER = /CriOS|FxiOS|EdgiOS|OPiOS/;

export const installMode = ({ userAgent = '', maxTouchPoints = 0, standalone, hasPrompt }) => {
  if (standalone) return 'none';
  if (hasPrompt) return 'prompt';
  const ios = IOS.test(userAgent) || (IPAD_AS_MAC.test(userAgent) && maxTouchPoints > 1);
  return ios && !IOS_OTHER_BROWSER.test(userAgent) ? 'ios' : 'none';
};

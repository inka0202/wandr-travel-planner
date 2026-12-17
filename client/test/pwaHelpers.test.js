import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { installMode } from '../src/lib/install.js';
import { isAppNavigation, notificationFor } from '../src/lib/swRoutes.js';
import {
  hasUnsavedEdits,
  onUnsavedEdits,
  setUnsavedEdits,
  shouldPromptUpdate,
} from '../src/lib/unsavedEdits.js';
import { formatDateTime } from '../src/lib/dates.js';

const UA = {
  androidChrome:
    'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36',
  desktopChrome:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
  desktopFirefox:
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:133.0) Gecko/20100101 Firefox/133.0',
  iPhoneSafari:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
  iPhoneChrome:
    'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/131.0 Mobile/15E148 Safari/604.1',
  iPadAsMac:
    'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15',
};

describe('installMode', () => {
  it('Android and desktop Chrome or Edge: the browser dialog once it is offered', () => {
    assert.equal(installMode({ userAgent: UA.androidChrome, hasPrompt: true }), 'prompt');
    assert.equal(installMode({ userAgent: UA.desktopChrome, hasPrompt: true }), 'prompt');
    assert.equal(installMode({ userAgent: UA.desktopChrome, hasPrompt: false }), 'none');
    assert.equal(installMode({ userAgent: UA.desktopFirefox, hasPrompt: false }), 'none');
  });

  it('iOS Safari, and an iPad that reports a Mac: the Add to Home Screen steps', () => {
    assert.equal(installMode({ userAgent: UA.iPhoneSafari, maxTouchPoints: 5 }), 'ios');
    assert.equal(installMode({ userAgent: UA.iPadAsMac, maxTouchPoints: 5 }), 'ios');
    // A real Mac has no touch screen.
    assert.equal(installMode({ userAgent: UA.iPadAsMac, maxTouchPoints: 0 }), 'none');
  });

  it('other iOS browsers: hidden', () => {
    assert.equal(installMode({ userAgent: UA.iPhoneChrome, maxTouchPoints: 5 }), 'none');
  });

  it('already running as the installed app: hidden', () => {
    assert.equal(
      installMode({ userAgent: UA.androidChrome, standalone: true, hasPrompt: true }),
      'none',
    );
    assert.equal(
      installMode({ userAgent: UA.iPhoneSafari, standalone: true, maxTouchPoints: 5 }),
      'none',
    );
  });
});

describe('service worker routes', () => {
  it('app pages get the app shell', () => {
    for (const path of ['/', '/trips', '/trips/abc', '/shared/tok', '/apiary', '/compare']) {
      assert.equal(isAppNavigation(path), true, path);
    }
  });

  it('never the API or Socket.IO, so they are not answered from the cache', () => {
    for (const path of [
      '/api',
      '/api/',
      '/api/trips',
      '/api/auth/me',
      '/socket.io/',
      '/socket.io',
    ]) {
      assert.equal(isAppNavigation(path), false, path);
    }
  });
});

describe('notificationFor', () => {
  const payload = { userId: 'u1', tripId: 't1', title: 'Rome', body: 'Forecast update: …' };

  it('shows the trip title and the alert text for the logged-in account', () => {
    assert.deepEqual(notificationFor(payload, { userId: 'u1' }), {
      title: 'Rome',
      options: { body: 'Forecast update: …', tag: 'trip:t1', data: { url: '/trips/t1' } },
    });
  });

  it('drops a push for another account or when nobody is logged in', () => {
    assert.equal(notificationFor(payload, { userId: 'u2' }), null);
    assert.equal(notificationFor(payload, null), null);
    assert.equal(notificationFor({ ...payload, userId: undefined }, { userId: undefined }), null);
    assert.equal(notificationFor(null, { userId: 'u1' }), null);
  });
});

describe('update prompt', () => {
  it('waits while a trip has unsaved edits', () => {
    assert.equal(shouldPromptUpdate({ needRefresh: true, dirty: false }), true);
    assert.equal(shouldPromptUpdate({ needRefresh: true, dirty: true }), false);
    assert.equal(shouldPromptUpdate({ needRefresh: false, dirty: false }), false);
  });

  it('tells listeners when the editor becomes dirty or clean', () => {
    const seen = [];
    const off = onUnsavedEdits((v) => seen.push(v));
    setUnsavedEdits(true);
    setUnsavedEdits(true);
    setUnsavedEdits(false);
    off();
    setUnsavedEdits(true);
    assert.deepEqual(seen, [true, false]);
    assert.equal(hasUnsavedEdits(), true);
    setUnsavedEdits(false);
  });
});

describe('formatDateTime', () => {
  it('formats en-US like the chat: "Dec 16, 6:40 PM" in the device time zone', () => {
    const local = new Date(2026, 11, 16, 18, 40).getTime();
    assert.equal(formatDateTime(local).replace(/\u202f/g, ' '), 'Dec 16, 6:40 PM');
  });
});

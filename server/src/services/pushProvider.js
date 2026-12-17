import webpush from 'web-push';
import { env } from '../config/env.js';

// web-push only takes an https: or mailto: subject.
const subject = () => env.CLIENT_ORIGINS.find((origin) => origin.startsWith('https://'));

// An object, so tests can replace send with mock.method.
export const pushProvider = {
  isConfigured: () => Boolean(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY && subject()),

  send: (subscription, payload, { ttlSeconds }) =>
    webpush.sendNotification(subscription, JSON.stringify(payload), {
      TTL: ttlSeconds,
      timeout: 8000,
      vapidDetails: {
        subject: subject(),
        publicKey: env.VAPID_PUBLIC_KEY,
        privateKey: env.VAPID_PRIVATE_KEY,
      },
    }),
};

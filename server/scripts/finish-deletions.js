/**
 * Finish account deletions that stopped with ACCOUNT_DELETION_INCOMPLETE (architecture §9.5).
 *
 *   node scripts/finish-deletions.js           # dry run: prints the count only, changes nothing
 *   node scripts/finish-deletions.js --apply   # runs deleteAccount again for each of them
 *
 * Every deletion step can be repeated without harm, so running it twice is safe. Prints counts
 * only, never emails or IDs. Uses MONGODB_URI from the environment, falling back to
 * server/.env. Run by hand (decided 2026-12-11: no automatic job).
 * Subscriptions are cancelled with STRIPE_SECRET_KEY: for production, use production's key.
 */
import dns from 'node:dns';
import { pathToFileURL } from 'node:url';
import mongoose from 'mongoose';
import User from '../src/models/User.js';
import { deleteAccount } from '../src/services/accountService.js';

export const finishDeletions = async ({ apply = false } = {}) => {
  const pending = await User.find({ deletingAt: { $ne: null } })
    .select('_id')
    .lean();
  const report = { pending: pending.length, finished: 0, failed: 0 };
  if (!apply) return report;

  for (const { _id } of pending) {
    try {
      await deleteAccount(_id);
      report.finished++;
    } catch {
      // deleteAccount has already logged the step that failed.
      report.failed++;
    }
  }
  return report;
};

const targetHost = (uri) => {
  try {
    return new URL(uri).host; // host only, never credentials
  } catch {
    return '(unparseable URI)';
  }
};

const main = async () => {
  await import('dotenv/config');
  // Same workaround as src/config/db.js: Windows router DNS fails SRV lookups.
  dns.setServers(['8.8.8.8', '1.1.1.1']);

  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI is not set');
  const apply = process.argv.includes('--apply');

  console.log(`Target: ${targetHost(uri)}`);
  console.log(apply ? 'Mode: APPLY\n' : 'Mode: dry run\n');
  await mongoose.connect(uri, { autoIndex: false, serverSelectionTimeoutMS: 10_000 });
  console.log(`Database: ${mongoose.connection.name}\n`);

  const report = await finishDeletions({ apply });
  console.log(`Deletions to finish:  ${report.pending}`);
  if (apply) {
    console.log(`Finished:             ${report.finished}`);
    console.log(`Still incomplete:     ${report.failed}`);
    if (report.failed) process.exitCode = 1;
  }
  console.log(apply ? '\nApplied.' : '\nDry run: nothing changed. Re-run with --apply.');
};

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main()
    .catch((err) => {
      console.error(`Failed: ${err.message}`);
      process.exitCode = 1;
    })
    .finally(() => mongoose.disconnect());
}

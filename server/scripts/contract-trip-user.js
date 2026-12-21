//   node scripts/contract-trip-user.js             # dry run: checks and counts, changes nothing
//   node scripts/contract-trip-user.js --apply     # removes Trip.user and its two indexes
//   node scripts/contract-trip-user.js --restore   # rollback: user = owner again, indexes rebuilt
// Safe to re-run. Prints counts only. Uses MONGODB_URI, falling back to server/.env.
import dns from 'node:dns';
import { pathToFileURL } from 'node:url';
import mongoose from 'mongoose';

const INDEXES = [
  { name: 'user_1', key: { user: 1 } },
  { name: 'user_1_createdAt_-1', key: { user: 1, createdAt: -1 } },
];

const checks = async (trips) => ({
  withoutOwner: await trips.countDocuments({
    $or: [{ owner: { $exists: false } }, { owner: null }, { 'members.0': { $exists: false } }],
  }),
  ownerNotUser: await trips.countDocuments({
    user: { $exists: true },
    $expr: { $ne: ['$owner', '$user'] },
  }),
});

const existingIndexes = async (trips) => {
  const names = new Set((await trips.indexes()).map((i) => i.name));
  return INDEXES.filter((i) => names.has(i.name)).map((i) => i.name);
};

export const contractTripUser = async ({ mode = 'dry' } = {}) => {
  const trips = mongoose.connection.db.collection('trips');
  const before = {
    ...(await checks(trips)),
    withUser: await trips.countDocuments({ user: { $exists: true } }),
    indexes: await existingIndexes(trips),
  };

  if (mode === 'apply') {
    if (before.withoutOwner || before.ownerNotUser) {
      return { ...before, refused: true };
    }
    await trips.updateMany({ user: { $exists: true } }, { $unset: { user: '' } });
    for (const name of before.indexes) await trips.dropIndex(name);
  } else if (mode === 'restore') {
    await trips.updateMany({ user: { $exists: false } }, [{ $set: { user: '$owner' } }]);
    for (const { name, key } of INDEXES) await trips.createIndex(key, { name });
  }

  const after = {
    withUser: await trips.countDocuments({ user: { $exists: true } }),
    indexes: await existingIndexes(trips),
  };
  return { ...before, refused: false, after };
};

const targetHost = (uri) => {
  try {
    return new URL(uri).host;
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
  const mode = process.argv.includes('--apply')
    ? 'apply'
    : process.argv.includes('--restore')
      ? 'restore'
      : 'dry';

  console.log(`Target: ${targetHost(uri)}`);
  console.log(`Mode: ${mode === 'dry' ? 'dry run' : mode.toUpperCase()}\n`);
  await mongoose.connect(uri, { autoIndex: false, serverSelectionTimeoutMS: 10_000 });
  console.log(`Database: ${mongoose.connection.name}\n`);

  const r = await contractTripUser({ mode });
  console.log(`Trips without an owner (must be 0):  ${r.withoutOwner}`);
  console.log(`Trips where owner ≠ user (must be 0): ${r.ownerNotUser}`);
  console.log(`Trips with user:                     ${r.withUser}`);
  console.log(`user indexes:                        ${r.indexes.join(', ') || 'none'}`);
  if (r.refused) {
    console.log('\nRefused: a check above is not 0. Nothing changed.');
    process.exitCode = 1;
    return;
  }
  if (mode === 'dry') {
    console.log('\nDry run: nothing changed. Re-run with --apply.');
    return;
  }
  console.log(
    `\nAfter: trips with user ${r.after.withUser}; user indexes ${r.after.indexes.join(', ') || 'none'}`,
  );
};

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  main()
    .catch((err) => {
      console.error(`Failed: ${err.message}`);
      process.exitCode = 1;
    })
    .finally(() => mongoose.disconnect());
}

//node scripts/migrate-2026-12-model.js           # dry run: report only, changes nothing
//node scripts/migrate-2026-12-model.js --apply   # write the changes
import dns from 'node:dns';
import { pathToFileURL } from 'node:url';
import mongoose from 'mongoose';

const tripBackfill = [
  {
    $set: {
      owner: '$user',
      origin: 'manual',
      title: { $substrCP: ['$destination.name', 0, 100] },
      members: [
        {
          user: '$user',
          role: 'owner',
          addedAt: '$createdAt',
          seenAt: '$createdAt',
          lastReadAt: null,
          folder: null,
        },
      ],
      version: 0,
      shareLink: null,
      alerts: { enabled: false },
      copiedFrom: null,
    },
  },
];

// Existing users count as verified.
const userBackfill = [
  {
    $set: {
      accountType: 'user',
      emailVerifiedAt: '$createdAt',
      isAdmin: false,
      termsAcceptedAt: null,
    },
  },
];

const tripCountsByOwner = (trips) =>
  trips
    .aggregate([
      {
        $group: {
          _id: { $ifNull: ['$owner', '$user'] },
          manual: { $sum: { $cond: [{ $eq: ['$origin', 'ai'] }, 0, 1] } },
          ai: { $sum: { $cond: [{ $eq: ['$origin', 'ai'] }, 1, 0] } },
        },
      },
    ])
    .toArray();

export const migrateModel = async ({ apply = false } = {}) => {
  const db = mongoose.connection.db;
  const users = db.collection('users');
  const trips = db.collection('trips');

  const missing = {
    trips: { owner: { $exists: false } },
    users: { accountType: { $exists: false } },
    tokenVersion: { tokenVersion: { $exists: false } },
    deletingAt: { deletingAt: { $exists: false } },
  };

  const counts = new Map((await tripCountsByOwner(trips)).map((c) => [String(c._id), c]));
  const ownedTripsUpdates = [];
  for (const u of await users.find({}, { projection: { ownedTrips: 1 } }).toArray()) {
    const c = counts.get(String(u._id)) ?? { manual: 0, ai: 0 };
    if (u.ownedTrips?.manual !== c.manual || u.ownedTrips?.ai !== c.ai) {
      ownedTripsUpdates.push({
        updateOne: {
          filter: { _id: u._id },
          update: { $set: { ownedTrips: { manual: c.manual, ai: c.ai } } },
        },
      });
    }
  }

  const tripsPerUser = {};
  for (const c of counts.values()) {
    const n = c.manual + c.ai;
    const bucket = n >= 5 ? '5+' : String(n);
    tripsPerUser[bucket] = (tripsPerUser[bucket] ?? 0) + 1;
  }

  const report = {
    tripsToBackfill: await trips.countDocuments(missing.trips),
    usersToBackfill: await users.countDocuments(missing.users),
    usersWithoutTokenVersion: await users.countDocuments(missing.tokenVersion),
    usersWithoutDeletingAt: await users.countDocuments(missing.deletingAt),
    ownedTripsToRecount: ownedTripsUpdates.length,
    tripsPerUser,
  };

  if (apply) {
    await trips.updateMany(missing.trips, tripBackfill);
    await users.updateMany(missing.users, userBackfill);
    await users.updateMany(missing.tokenVersion, { $set: { tokenVersion: 0 } });
    await users.updateMany(missing.deletingAt, { $set: { deletingAt: null } });
    if (ownedTripsUpdates.length) await users.bulkWrite(ownedTripsUpdates);
  }
  return report;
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
  dns.setServers(['8.8.8.8', '1.1.1.1']);

  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI is not set');
  const apply = process.argv.includes('--apply');

  console.log(`Target: ${targetHost(uri)}`);
  console.log(apply ? 'Mode: APPLY\n' : 'Mode: dry run\n');
  await mongoose.connect(uri, { autoIndex: false, serverSelectionTimeoutMS: 10_000 });
  console.log(`Database: ${mongoose.connection.name}\n`);

  const report = await migrateModel({ apply });
  console.log(`Trips to backfill:              ${report.tripsToBackfill}`);
  console.log(`Users to backfill:              ${report.usersToBackfill}`);
  console.log(`Users without tokenVersion:     ${report.usersWithoutTokenVersion}`);
  console.log(`Users without deletingAt:       ${report.usersWithoutDeletingAt}`);
  console.log(`Users whose ownedTrips change:  ${report.ownedTripsToRecount}`);
  console.log(`Users by number of trips:       ${JSON.stringify(report.tripsPerUser)}`);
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

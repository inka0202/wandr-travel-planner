import mongoose from 'mongoose';

// The smallest id a document created at `date` can have, so `_id > objectIdAt(d)` means "after d".
export const objectIdAt = (date) =>
  mongoose.Types.ObjectId.createFromTime(Math.floor(new Date(date).getTime() / 1000));

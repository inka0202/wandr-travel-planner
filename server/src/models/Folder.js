import mongoose from 'mongoose';
import { LIMITS } from '../config/plans.js';

const { ObjectId } = mongoose.Schema.Types;

// Which trips are in a folder lives on Trip.members[].folder.
const folderSchema = new mongoose.Schema(
  {
    user: { type: ObjectId, ref: 'User', required: true },
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: [LIMITS.folderNameMaxChars, 'name too long'],
    },
  },
  { timestamps: true, versionKey: false },
);

// Case-sensitive on purpose: "Summer" and "summer" may both exist.
folderSchema.index({ user: 1, name: 1 }, { unique: true });

export default mongoose.model('Folder', folderSchema);

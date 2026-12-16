import Folder from '../models/Folder.js';
import { ApiError } from '../utils/ApiError.js';
import { clearFolder } from './tripService.js';

// Only this module uses the Folder model (guard test); every query is scoped to the user.

const view = (f) => ({ _id: f._id, name: f.name });

const notFound = () => new ApiError(404, 'Folder not found', 'FOLDER_NOT_FOUND');
const taken = () => new ApiError(409, 'Folder name already used', 'FOLDER_NAME_TAKEN');
const isDuplicateKey = (err) => err?.code === 11000;

export const list = async (userId) =>
  (await Folder.find({ user: userId }).select('name').lean()).map(view);

export const ids = async (userId) =>
  new Set((await Folder.find({ user: userId }).select('_id').lean()).map((f) => String(f._id)));

export const hasAny = async (userId) => Boolean(await Folder.exists({ user: userId }));

export const exists = async (userId, folderId) =>
  Boolean(await Folder.exists({ _id: folderId, user: userId }));

export const create = async (userId, name) => {
  try {
    return view(await Folder.create({ user: userId, name }));
  } catch (err) {
    if (isDuplicateKey(err)) throw taken();
    throw err;
  }
};

export const rename = async (userId, folderId, name) => {
  let folder;
  try {
    folder = await Folder.findOneAndUpdate(
      { _id: folderId, user: userId },
      { $set: { name } },
      { new: true, runValidators: true },
    ).lean();
  } catch (err) {
    if (isDuplicateKey(err)) throw taken();
    throw err;
  }
  if (!folder) throw notFound();
  return view(folder);
};

// Folder first: a move racing the delete may keep a gone ID, which lists read as Unsorted.
export const remove = async (userId, folderId) => {
  const { deletedCount } = await Folder.deleteOne({ _id: folderId, user: userId });
  if (!deletedCount) throw notFound();
  await clearFolder(userId, folderId);
};

export const deleteForUser = (userId) => Folder.deleteMany({ user: userId });

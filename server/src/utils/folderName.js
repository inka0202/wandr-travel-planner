import { LIMITS } from '../config/plans.js';
import { ApiError } from './ApiError.js';

const RESERVED = 'unsorted';

export const checkFolderName = (raw) => {
  if (typeof raw !== 'string') throw new ApiError(400, 'Name must be text', 'VALIDATION_ERROR');
  const name = raw.trim();
  if (!name) throw new ApiError(400, 'Folder name is empty', 'FOLDER_NAME_EMPTY');
  // UTF-16 length, as the browser counts it.
  if (name.length > LIMITS.folderNameMaxChars) {
    throw new ApiError(400, 'Folder name too long', 'FOLDER_NAME_TOO_LONG');
  }
  if (name.toLowerCase() === RESERVED) {
    throw new ApiError(400, 'Folder name is reserved', 'FOLDER_NAME_RESERVED');
  }
  return name;
};

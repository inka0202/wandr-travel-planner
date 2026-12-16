import { asyncHandler } from '../utils/asyncHandler.js';
import { ApiError } from '../utils/ApiError.js';
import { checkFolderName } from '../utils/folderName.js';
import * as folderService from '../services/folderService.js';
import { setFolder } from '../services/tripService.js';

export const listFolders = asyncHandler(async (req, res) => {
  res.json({ folders: await folderService.list(req.user._id) });
});

export const createFolder = asyncHandler(async (req, res) => {
  const name = checkFolderName(req.body.name);
  res.status(201).json({ folder: await folderService.create(req.user._id, name) });
});

export const renameFolder = asyncHandler(async (req, res) => {
  const name = checkFolderName(req.body.name);
  res.json({ folder: await folderService.rename(req.user._id, req.params.id, name) });
});

export const deleteFolder = asyncHandler(async (req, res) => {
  await folderService.remove(req.user._id, req.params.id);
  res.json({});
});

export const fileTrip = asyncHandler(async (req, res) => {
  const { folderId } = req.body;
  const { actor } = req.tripCtx;
  if (folderId && !(await folderService.exists(actor._id, folderId))) {
    throw new ApiError(404, 'Folder not found', 'FOLDER_NOT_FOUND');
  }
  await setFolder({ ctx: req.tripCtx, folderId });
  res.json({ folderId });
});

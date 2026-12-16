import { Router } from 'express';
import { verifyJWT } from '../middleware/auth.js';
import { requireFeature } from '../middleware/requireAccount.js';
import { tripLimiter } from '../middleware/rateLimit.js';
import { validate } from '../middleware/validate.js';
import {
  createFolder,
  deleteFolder,
  listFolders,
  renameFolder,
} from '../controllers/folder.controller.js';
import { folderIdValidator } from '../validators/folder.validators.js';

const router = Router();

router.use(tripLimiter, verifyJWT, requireFeature('folders'));

router.get('/', listFolders);
router.post('/', createFolder);
router.patch('/:id', folderIdValidator, validate, renameFolder);
router.delete('/:id', folderIdValidator, validate, deleteFolder);

export default router;

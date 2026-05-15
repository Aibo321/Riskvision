import { Router } from 'express';
import { getMyProfile, saveMyProfile } from '../controllers/profileController';
import { protect } from '../middleware/authMiddleware';

const router = Router();

router.get('/', protect, getMyProfile);
router.put('/', protect, saveMyProfile);

export default router;

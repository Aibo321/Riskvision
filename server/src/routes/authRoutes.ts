import { Router } from 'express';
import { getMe, signIn, signUp } from '../controllers/authController';
import { protect } from '../middleware/authMiddleware';

const router = Router();

router.post('/signup', signUp);
router.post('/signin', signIn);
router.get('/me', protect, getMe);

export default router;

import { Router } from 'express';
import { getUserProfile } from '../controllers/userController';
import { protect } from '../middleware/authMiddleware';

const router = Router();

// Этот маршрут будет защищен. Сначала сработает `protect`, и только потом `getUserProfile`
router.get('/profile', protect, getUserProfile);

export default router;

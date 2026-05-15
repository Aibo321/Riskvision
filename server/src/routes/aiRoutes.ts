import { Router } from 'express';
import { chatWithAi } from '../controllers/aiController';
import { protect } from '../middleware/authMiddleware';

const router = Router();

router.post('/chat', protect, chatWithAi);

export default router;

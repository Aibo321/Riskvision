import { Router } from 'express';
import { purchaseProPlan } from '../controllers/subscriptionController';
import { protect } from '../middleware/authMiddleware';

const router = Router();

router.post('/purchase', protect, purchaseProPlan);

export default router;

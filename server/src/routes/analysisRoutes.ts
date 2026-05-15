import { Router } from 'express';
import { runCompanyMlAnalysis, runInvestorMlAnalysis } from '../controllers/analysisController';
import { protect } from '../middleware/authMiddleware';

const router = Router();

router.post('/investor', protect, runInvestorMlAnalysis);
router.post('/company', protect, runCompanyMlAnalysis);

export default router;

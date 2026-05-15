import { Router } from 'express';
import { getMarketNews, getMarketOverview } from '../controllers/marketController';

const router = Router();

router.get('/overview', getMarketOverview);
router.get('/news', getMarketNews);

export default router;

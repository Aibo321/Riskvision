import { Request, Response } from 'express';
import { getPublicMarketOverview } from '../services/marketDataService';
import { getWorldFinanceNews } from '../services/newsService';

const parseLimit = (value: unknown, fallback: number) => {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {
    return fallback;
  }
  return Math.min(40, Math.max(6, Math.round(parsed)));
};

export const getMarketOverview = async (_req: Request, res: Response) => {
  try {
    const payload = await getPublicMarketOverview();
    return res.status(200).json(payload);
  } catch {
    return res.status(502).json({ message: 'Не удалось загрузить рыночные данные' });
  }
};

export const getMarketNews = async (req: Request, res: Response) => {
  try {
    const limit = parseLimit(req.query.limit, 20);
    const news = await getWorldFinanceNews(limit);
    return res.status(200).json({
      source: 'Google News + GDELT',
      asOf: new Date().toISOString(),
      news
    });
  } catch {
    return res.status(502).json({ message: 'Не удалось загрузить новости рынка' });
  }
};

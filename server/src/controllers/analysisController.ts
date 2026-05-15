import { Request, Response } from 'express';
import { runInvestorAnalysis } from '../services/investorAnalysisService';
import { getInvestorMarketSnapshot } from '../services/marketDataService';
import { getCompanyImpactNews, getImpactNews } from '../services/newsService';
import { runCompanyAnalysis } from '../services/companyAnalysisService';
import {
  CompanyAnalysisInput,
  CompanyAnalysisRequest,
  CompanyMetricRow,
  InvestorAnalysisInput,
  InvestorAnalysisRequest,
  InvestorGoal
} from '../types/analysis';

const parseNumber = (value: unknown) => Number(value);
const inRange = (value: number, min: number, max: number) =>
  Number.isFinite(value) && value >= min && value <= max;

const validGoals: InvestorGoal[] = ['growth', 'balanced', 'income', 'preservation'];

const parseGoal = (value: unknown): InvestorGoal => {
  if (typeof value === 'string' && validGoals.includes(value as InvestorGoal)) {
    return value as InvestorGoal;
  }
  return 'balanced';
};

const toOptionalNumber = (value: unknown): number | undefined => {
  if (value === '' || value === null || value === undefined) {
    return undefined;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
};

const parseMetricRow = (value: unknown): CompanyMetricRow | null => {
  if (!value || typeof value !== 'object') {
    return null;
  }

  const row = value as Record<string, unknown>;
  const period = String(row.period || '').trim();
  const revenue = parseNumber(row.revenue);
  const ebitda = parseNumber(row.ebitda);
  const netIncome = parseNumber(row.netIncome);
  const cashFlow = parseNumber(row.cashFlow);
  const debt = parseNumber(row.debt);
  const equity = parseNumber(row.equity);
  const activeUsers = toOptionalNumber(row.activeUsers);
  const burnRate = toOptionalNumber(row.burnRate);

  const isValid =
    period.length > 0 &&
    Number.isFinite(revenue) &&
    Number.isFinite(ebitda) &&
    Number.isFinite(netIncome) &&
    Number.isFinite(cashFlow) &&
    Number.isFinite(debt) &&
    Number.isFinite(equity) &&
    revenue >= 0 &&
    debt >= 0 &&
    equity >= 0;

  if (!isValid) {
    return null;
  }

  return {
    period,
    revenue,
    ebitda,
    netIncome,
    cashFlow,
    debt,
    equity,
    activeUsers,
    burnRate
  };
};

const parseMetrics = (value: unknown): CompanyMetricRow[] => {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.map(parseMetricRow).filter((row): row is CompanyMetricRow => Boolean(row));
};

export const runInvestorMlAnalysis = async (req: Request, res: Response) => {
  if (!req.user) {
    return res.status(401).json({ message: 'Не авторизован' });
  }

  if (req.user.role !== 'investor') {
    return res.status(403).json({ message: 'Анализ доступен только инвестору' });
  }

  const ticker = String(req.body.ticker || '').trim().toUpperCase();
  const investmentAmount = parseNumber(req.body.investmentAmount);
  const horizonDays = parseNumber(req.body.horizonDays);
  const parsedRiskTolerance = parseNumber(req.body.riskTolerance);
  const riskTolerance = inRange(parsedRiskTolerance, 1, 10) ? parsedRiskTolerance : 5;
  const targetReturnPct = toOptionalNumber(req.body.targetReturnPct);
  const maxLossPct = toOptionalNumber(req.body.maxLossPct);

  if (!ticker || ticker.length > 20) {
    return res.status(400).json({ message: 'Укажи корректный тикер' });
  }
  if (!inRange(investmentAmount, 1, 10_000_000_000)) {
    return res.status(400).json({ message: 'Сумма инвестиций указана неверно' });
  }
  if (!inRange(horizonDays, 1, 3650)) {
    return res.status(400).json({ message: 'Горизонт инвестирования указан неверно' });
  }

  const requestBody: InvestorAnalysisRequest = {
    ticker,
    investmentAmount,
    horizonDays,
    riskTolerance,
    goal: parseGoal(req.body.goal),
    targetReturnPct: targetReturnPct !== undefined && inRange(targetReturnPct, -100, 500) ? targetReturnPct : undefined,
    maxLossPct: maxLossPct !== undefined && inRange(maxLossPct, 1, 100) ? maxLossPct : undefined,
    expectationNotes:
      typeof req.body.expectationNotes === 'string' ? req.body.expectationNotes.trim().slice(0, 500) : undefined
  };

  try {
    const market = await getInvestorMarketSnapshot(requestBody.ticker, requestBody.horizonDays);

    const input: InvestorAnalysisInput = {
      ticker: requestBody.ticker,
      investmentAmount: requestBody.investmentAmount,
      horizonDays: requestBody.horizonDays,
      riskTolerance: requestBody.riskTolerance,
      goal: requestBody.goal,
      targetReturnPct: requestBody.targetReturnPct,
      maxLossPct: requestBody.maxLossPct,
      expectationNotes: requestBody.expectationNotes,
      assetPrices: market.assetPrices,
      marketPrices: market.marketPrices,
      peRatio: market.peRatio,
      epsGrowth: market.epsGrowth,
      revenueGrowth: market.revenueGrowth,
      debtToEquity: market.debtToEquity,
      roe: market.roe,
      rsi: market.rsi,
      macd: market.macd,
      sma20: market.sma20,
      sma50: market.sma50,
      companyNewsSentiment: market.companyNewsSentiment,
      globalNewsSentiment: market.globalNewsSentiment,
      centralBankShock: market.centralBankShock,
      geopoliticalRisk: market.geopoliticalRisk
    };

    const analysis = runInvestorAnalysis(input, req.user.plan);
    analysis.marketSnapshot = {
      source: market.source,
      resolvedTicker: market.resolvedTicker,
      assetLastPrice: Number(input.assetPrices[input.assetPrices.length - 1].toFixed(2)),
      marketLastPrice: Number(input.marketPrices[input.marketPrices.length - 1].toFixed(2)),
      companyName: market.companyName || market.resolvedTicker,
      points: input.assetPrices.length
    };
    analysis.impactNews = await getImpactNews(market.resolvedTicker).catch(() => ({
      macro: [],
      geopolitics: []
    }));

    return res.status(200).json({ analysis });
  } catch (error) {
    if (error instanceof Error && error.message === 'TICKER_NOT_FOUND') {
      return res.status(404).json({
        message: 'Тикер не найден. Примеры: TSLA, NVDA, BTC-USD, SBER.ME'
      });
    }
    return res.status(502).json({ message: 'Не удалось получить рыночные данные по тикеру' });
  }
};

export const runCompanyMlAnalysis = async (req: Request, res: Response) => {
  if (!req.user) {
    return res.status(401).json({ message: 'Не авторизован' });
  }

  if (req.user.role !== 'company') {
    return res.status(403).json({ message: 'Анализ доступен только компании' });
  }

  const companyName = String(req.body.companyName || '').trim();
  const industry = String(req.body.industry || '').trim();
  const fundingTarget = parseNumber(req.body.fundingTarget);
  const timelineMonths = parseNumber(req.body.timelineMonths);
  const roundGoal = String(req.body.roundGoal || '').trim();
  const risks = typeof req.body.risks === 'string' ? req.body.risks.trim() : undefined;
  const metrics = parseMetrics(req.body.metrics);

  if (!companyName || companyName.length < 2) {
    return res.status(400).json({ message: 'Укажи название компании' });
  }
  if (!industry || industry.length < 2) {
    return res.status(400).json({ message: 'Укажи индустрию компании' });
  }
  if (!inRange(fundingTarget, 1_000, 10_000_000_000)) {
    return res.status(400).json({ message: 'Некорректная сумма привлечения' });
  }
  if (!inRange(timelineMonths, 1, 120)) {
    return res.status(400).json({ message: 'Некорректный срок достижения KPI' });
  }
  if (!roundGoal || roundGoal.length < 3) {
    return res.status(400).json({ message: 'Опиши цель раунда' });
  }
  if (metrics.length < 4) {
    return res.status(400).json({ message: 'В Excel должно быть минимум 4 строки метрик' });
  }

  const input: CompanyAnalysisInput = {
    companyName,
    industry,
    fundingTarget,
    timelineMonths,
    roundGoal,
    risks,
    metrics
  };

  const analysis = runCompanyAnalysis(input, req.user.plan);
  analysis.impactNews = await getCompanyImpactNews(input.industry, input.companyName).catch(() => ({
    macro: [],
    geopolitics: []
  }));
  return res.status(200).json({ analysis });
};

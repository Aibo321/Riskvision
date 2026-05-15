export type InvestorGoal = 'growth' | 'balanced' | 'income' | 'preservation';

export interface InvestorAnalysisRequest {
  ticker: string;
  investmentAmount: number;
  horizonDays: number;
  riskTolerance: number;
  goal: InvestorGoal;
  targetReturnPct?: number;
  maxLossPct?: number;
  expectationNotes?: string;
}

export interface InvestorAnalysisInput {
  ticker: string;
  investmentAmount: number;
  horizonDays: number;
  riskTolerance: number;
  goal: InvestorGoal;
  targetReturnPct?: number;
  maxLossPct?: number;
  expectationNotes?: string;
  assetPrices: number[];
  marketPrices: number[];
  peRatio: number;
  epsGrowth: number;
  revenueGrowth: number;
  debtToEquity: number;
  roe: number;
  rsi: number;
  macd: number;
  sma20: number;
  sma50: number;
  companyNewsSentiment: number;
  globalNewsSentiment: number;
  centralBankShock: number;
  geopoliticalRisk: number;
}

export interface InvestorAnalysisResponse {
  plan: 'free' | 'pro';
  action: 'buy' | 'wait' | 'sell';
  confidence: number;
  riskLevel: 'low' | 'medium' | 'high';
  summary: string;
  keySignals: string[];
  marketSnapshot?: {
    source: string;
    resolvedTicker?: string;
    assetLastPrice: number;
    marketLastPrice: number;
    companyName?: string;
    points: number;
  };
  mlSignals?: {
    logisticUpProbability: number;
    regressionExpectedReturn: number;
    patternConfidence: number;
  };
  mlMetrics?: {
    directionalAccuracyPct: number;
    upPrecisionPct: number;
    regressionMaePct: number;
  };
  impactNews?: {
    macro: Array<{
      title: string;
      url: string;
      source: string;
      publishedAt: string;
      impact: 'low' | 'medium' | 'high';
    }>;
    geopolitics: Array<{
      title: string;
      url: string;
      source: string;
      publishedAt: string;
      impact: 'low' | 'medium' | 'high';
    }>;
  };
  modelScores?: {
    trend: number;
    fundamentals: number;
    sentiment: number;
    risk: number;
  };
  expectedRangePct?: {
    downside: number;
    upside: number;
  };
  estimatedPnLUsd?: {
    base: number;
    downside: number;
    upside: number;
  };
  scenarios?: {
    bull: number;
    base: number;
    bear: number;
  };
  scenarioPnLUsd?: {
    bull: number;
    base: number;
    bear: number;
  };
  entryPlan?: string;
  exitPlan?: string;
}

export interface CompanyMetricRow {
  period: string;
  revenue: number;
  ebitda: number;
  netIncome: number;
  cashFlow: number;
  debt: number;
  equity: number;
  activeUsers?: number;
  burnRate?: number;
}

export interface CompanyAnalysisRequest {
  companyName: string;
  industry: string;
  fundingTarget: number;
  timelineMonths: number;
  roundGoal: string;
  risks?: string;
  metrics: CompanyMetricRow[];
}

export interface CompanyAnalysisInput extends CompanyAnalysisRequest {}

export interface CompanyAnalysisResponse {
  plan: 'free' | 'pro';
  readiness: 'high' | 'medium' | 'low';
  confidence: number;
  summary: string;
  recommendation: string;
  keySignals: string[];
  mlMetrics?: {
    revenueTrendR2Pct: number;
    forecastMaePct: number;
    marginStabilityPct: number;
  };
  impactNews?: {
    macro: Array<{
      title: string;
      url: string;
      source: string;
      publishedAt: string;
      impact: 'low' | 'medium' | 'high';
    }>;
    geopolitics: Array<{
      title: string;
      url: string;
      source: string;
      publishedAt: string;
      impact: 'low' | 'medium' | 'high';
    }>;
  };
  score?: number;
  benchmarks?: {
    revenueGrowthPct: number;
    ebitdaMarginPct: number;
    netMarginPct: number;
    cashFlowMarginPct: number;
    debtToEquity: number;
    runwayMonths: number;
  };
  valuationRangeUsd?: {
    low: number;
    high: number;
  };
  scenarios?: {
    best: number;
    base: number;
    stress: number;
  };
  actionPlan?: string[];
}

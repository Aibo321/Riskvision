import { CompanyAnalysisInput, CompanyAnalysisResponse } from '../types/analysis';
import { UserPlan } from '../types/auth';

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const clamp01 = (value: number) => clamp(value, 0, 1);
const sigmoid = (value: number) => 1 / (1 + Math.exp(-clamp(value, -20, 20)));
const average = (values: number[]) => (values.length > 0 ? values.reduce((sum, value) => sum + value, 0) / values.length : 0);
const percent = (value: number) => Number((value * 100).toFixed(2));

const stdDev = (values: number[]) => {
  if (values.length === 0) {
    return 0;
  }
  const mean = average(values);
  const variance = values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length;
  return Math.sqrt(variance);
};

const annualRevenueFromRows = (revenues: number[]) => {
  if (revenues.length >= 4) {
    return revenues.slice(-4).reduce((sum, value) => sum + value, 0);
  }
  return (revenues[revenues.length - 1] || 0) * 4;
};

const getIndustryMultiple = (industry: string) => {
  const normalized = industry.trim().toLowerCase();
  if (normalized.includes('saas') || normalized.includes('software')) {
    return { low: 4, high: 10 };
  }
  if (normalized.includes('ai') || normalized.includes('ml')) {
    return { low: 6, high: 12 };
  }
  if (normalized.includes('fintech') || normalized.includes('bank')) {
    return { low: 3, high: 8 };
  }
  if (normalized.includes('ecommerce') || normalized.includes('retail')) {
    return { low: 1.2, high: 3 };
  }
  if (normalized.includes('hardware') || normalized.includes('manufact')) {
    return { low: 1.3, high: 3.8 };
  }
  return { low: 2, high: 6 };
};

const toReadiness = (score: number): 'high' | 'medium' | 'low' => {
  if (score >= 72) {
    return 'high';
  }
  if (score >= 50) {
    return 'medium';
  }
  return 'low';
};

const linearFit = (values: number[]) => {
  const count = values.length;
  if (count < 2) {
    return { slope: 0, intercept: values[0] || 0 };
  }

  const xs = Array.from({ length: count }, (_, index) => index + 1);
  const meanX = average(xs);
  const meanY = average(values);
  const numerator = xs.reduce((sum, x, index) => sum + (x - meanX) * (values[index] - meanY), 0);
  const denominator = xs.reduce((sum, x) => sum + (x - meanX) ** 2, 0) || 1;
  const slope = numerator / denominator;
  const intercept = meanY - slope * meanX;
  return { slope, intercept };
};

const evaluateCompanyMlMetrics = (revenues: number[], ebitdaMargins: number[]) => {
  const count = revenues.length;
  const revenueMean = average(revenues);
  const revenueVariance = revenues.reduce((sum, value) => sum + (value - revenueMean) ** 2, 0);
  const { slope, intercept } = linearFit(revenues);

  const fitted = revenues.map((_, index) => intercept + slope * (index + 1));
  const residualSse = revenues.reduce((sum, value, index) => sum + (value - fitted[index]) ** 2, 0);
  const trendR2 = revenueVariance > 0 ? clamp01(1 - residualSse / revenueVariance) : 1;

  const rollingErrors: number[] = [];
  for (let index = 3; index < count; index += 1) {
    const history = revenues.slice(0, index);
    const fit = linearFit(history);
    const prediction = fit.intercept + fit.slope * (index + 1);
    const actual = revenues[index];
    if (actual > 0) {
      rollingErrors.push(Math.abs(prediction - actual) / actual);
    }
  }
  const forecastMae = rollingErrors.length > 0 ? average(rollingErrors) : Math.abs(slope) / Math.max(revenueMean, 1);

  const marginStability = clamp01(1 - stdDev(ebitdaMargins) / 0.25);

  return {
    revenueTrendR2Pct: percent(trendR2),
    forecastMaePct: percent(clamp(forecastMae, 0, 1)),
    marginStabilityPct: percent(marginStability)
  };
};

export const runCompanyAnalysis = (input: CompanyAnalysisInput, plan: UserPlan): CompanyAnalysisResponse => {
  const sortedRows = [...input.metrics];
  const first = sortedRows[0];
  const last = sortedRows[sortedRows.length - 1];

  const revenues = sortedRows.map((row) => row.revenue);
  const ebitdaMargins = sortedRows.map((row) => (row.revenue > 0 ? row.ebitda / row.revenue : 0));
  const netMargins = sortedRows.map((row) => (row.revenue > 0 ? row.netIncome / row.revenue : 0));
  const cashFlowMargins = sortedRows.map((row) => (row.revenue > 0 ? row.cashFlow / row.revenue : 0));

  const revenueGrowthPct = first.revenue > 0 ? (last.revenue / first.revenue - 1) * 100 : 0;
  const ebitdaMarginPct = percent(average(ebitdaMargins));
  const netMarginPct = percent(average(netMargins));
  const cashFlowMarginPct = percent(average(cashFlowMargins));
  const debtToEquity = last.equity > 0 ? last.debt / last.equity : 2;

  const growthSeries = revenues.slice(1).map((value, index) => (revenues[index] > 0 ? value / revenues[index] - 1 : 0));
  const growthVolatility = stdDev(growthSeries);
  const stabilityScore = clamp01(1 - growthVolatility / 0.35);

  const latestBurnRate =
    last.burnRate && last.burnRate > 0 ? last.burnRate : last.cashFlow < 0 ? Math.abs(last.cashFlow) : 0;
  const runwayMonths = latestBurnRate > 0 ? input.fundingTarget / latestBurnRate : 48;

  const growthScore = clamp01(sigmoid(revenueGrowthPct / 22 + stabilityScore * 1.2));
  const profitabilityScore = clamp01(sigmoid(average(ebitdaMargins) * 8 + average(netMargins) * 7 + average(cashFlowMargins) * 4));
  const balanceScore = clamp01(sigmoid((1 - debtToEquity) * 1.6 + clamp01(runwayMonths / 18)));
  const executionScore = clamp01(sigmoid((24 - input.timelineMonths) / 6 + (input.roundGoal.length > 12 ? 0.3 : 0)));

  const readinessScore = clamp01(
    0.33 * growthScore + 0.27 * profitabilityScore + 0.24 * balanceScore + 0.16 * executionScore
  );
  const score = Number((readinessScore * 100).toFixed(1));
  const readiness = toReadiness(score);

  const confidence = clamp(
    52 +
      Math.abs(readinessScore - 0.5) * 55 +
      clamp01(sortedRows.length / 10) * 12 +
      stabilityScore * 8 -
      clamp01(debtToEquity / 3) * 10,
    35,
    96
  );

  const keySignals = [
    `Рост выручки: ${revenueGrowthPct.toFixed(2)}%`,
    `Маржа EBITDA: ${ebitdaMarginPct}%`,
    `Чистая маржа: ${netMarginPct}%`,
    `Долг/капитал: ${debtToEquity.toFixed(2)}`,
    `Runway: ${runwayMonths.toFixed(1)} мес.`
  ];

  const recommendation =
    readiness === 'high'
      ? 'Компания готова к активному привлечению инвесторов: можно запускать roadshow и встречи.'
      : readiness === 'medium'
        ? 'Есть потенциал для привлечения инвестиций, но лучше усилить метрики перед масштабной коммуникацией с инвесторами.'
        : 'Сначала нужно стабилизировать финметрики и снизить риски, потом выходить к инвесторам.';

  const summary = `ML-оценка учитывает рост, маржинальность, долговую нагрузку и устойчивость динамики. Готовность: ${readiness.toUpperCase()}.`;
  const mlMetrics = evaluateCompanyMlMetrics(revenues, ebitdaMargins);

  if (plan === 'free') {
    return {
      plan,
      readiness,
      confidence: Number(confidence.toFixed(1)),
      summary,
      recommendation,
      keySignals,
      mlMetrics
    };
  }

  const annualRevenue = annualRevenueFromRows(revenues);
  const multiples = getIndustryMultiple(input.industry);
  const valuationLow = Math.max(0, annualRevenue * multiples.low);
  const valuationHigh = Math.max(valuationLow, annualRevenue * multiples.high);

  const scenarioBest = clamp01(0.25 + readinessScore * 0.72);
  const scenarioBase = clamp01(0.55 - Math.abs(readinessScore - 0.58) * 0.62);
  const scenarioStress = clamp01(0.22 + (1 - readinessScore) * 0.7);

  const actionPlan: string[] = [];
  if (revenueGrowthPct < 15) {
    actionPlan.push('Поднять темп роста выручки через канал продаж с лучшим CAC/LTV.');
  }
  if (ebitdaMarginPct < 8) {
    actionPlan.push('Улучшить маржу EBITDA: сократить нерентабельные расходы и оптимизировать юнит-экономику.');
  }
  if (debtToEquity > 1.4) {
    actionPlan.push('Снизить долговую нагрузку или показать план рефинансирования перед раундом.');
  }
  if (runwayMonths < 9) {
    actionPlan.push('Увеличить runway минимум до 9-12 месяцев до активного фандрайзинга.');
  }
  if (actionPlan.length === 0) {
    actionPlan.push('Собрать data room, подготовить investor memo и план roadshow на 8-12 недель.');
  }

  return {
    plan,
    readiness,
    confidence: Number(confidence.toFixed(1)),
    summary,
    recommendation,
    keySignals,
    mlMetrics,
    score,
    benchmarks: {
      revenueGrowthPct: Number(revenueGrowthPct.toFixed(2)),
      ebitdaMarginPct,
      netMarginPct,
      cashFlowMarginPct,
      debtToEquity: Number(debtToEquity.toFixed(2)),
      runwayMonths: Number(runwayMonths.toFixed(1))
    },
    valuationRangeUsd: {
      low: Number(valuationLow.toFixed(0)),
      high: Number(valuationHigh.toFixed(0))
    },
    scenarios: {
      best: percent(scenarioBest),
      base: percent(scenarioBase),
      stress: percent(scenarioStress)
    },
    actionPlan
  };
};

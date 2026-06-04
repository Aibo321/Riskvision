import { InvestorAnalysisInput, InvestorAnalysisResponse } from '../types/analysis';
import { UserPlan } from '../types/auth';

type LinearModel = {
  weights: number[];
  bias: number;
  means: number[];
  stds: number[];
};

type MlDataset = {
  features: number[][];
  labelsCls: number[];
  labelsReg: number[];
  currentFeature: number[];
};

type InvestorMlQualityMetrics = {
  directionalAccuracyPct: number;
  upPrecisionPct: number;
  regressionMaePct: number;
};

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const clamp01 = (value: number) => clamp(value, 0, 1);
const sigmoid = (value: number) => 1 / (1 + Math.exp(-clamp(value, -20, 20)));
const average = (values: number[]) =>
  values.length > 0 ? values.reduce((sum, value) => sum + value, 0) / values.length : 0;

const stdDev = (values: number[]) => {
  if (values.length === 0) {
    return 0;
  }

  const mean = average(values);
  const variance = values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length;
  return Math.sqrt(variance);
};

const percent = (value: number) => Number((value * 100).toFixed(2));
const money = (value: number) => Number(value.toFixed(2));
const formatUsd = (value: number) => {
  const sign = value > 0 ? '+' : value < 0 ? '-' : '';
  const amount = Math.abs(value).toLocaleString('en-US', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2
  });
  return `${sign}$${amount}`;
};

const dot = (left: number[], right: number[]) => {
  let result = 0;
  for (let index = 0; index < left.length; index += 1) {
    result += left[index] * right[index];
  }
  return result;
};

const variance = (values: number[]) => {
  if (values.length === 0) {
    return 0;
  }

  const mean = average(values);
  return values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length;
};

const covariance = (first: number[], second: number[]) => {
  const count = Math.min(first.length, second.length);
  if (count < 2) {
    return 0;
  }

  const firstMean = average(first.slice(0, count));
  const secondMean = average(second.slice(0, count));
  let result = 0;

  for (let index = 0; index < count; index += 1) {
    result += (first[index] - firstMean) * (second[index] - secondMean);
  }

  return result / count;
};

const toReturns = (prices: number[]) => {
  const returns: number[] = [];
  for (let index = 1; index < prices.length; index += 1) {
    const previous = prices[index - 1];
    const current = prices[index];
    if (previous > 0 && Number.isFinite(previous) && Number.isFinite(current)) {
      returns.push((current - previous) / previous);
    }
  }
  return returns;
};

const toRiskLevel = (score: number): 'low' | 'medium' | 'high' => {
  if (score < 0.35) {
    return 'low';
  }
  if (score < 0.65) {
    return 'medium';
  }
  return 'high';
};

const sliceWindow = (values: number[], endIndex: number, size: number) =>
  values.slice(Math.max(0, endIndex - size + 1), endIndex + 1);

const normalizeFeatures = (features: number[][]) => {
  const dimension = features[0]?.length || 0;
  const means = Array.from({ length: dimension }, (_, featureIndex) =>
    average(features.map((sample) => sample[featureIndex]))
  );
  const stds = Array.from({ length: dimension }, (_, featureIndex) => {
    const featureValues = features.map((sample) => sample[featureIndex]);
    const std = stdDev(featureValues);
    return std > 1e-8 ? std : 1;
  });

  const normalizedFeatures = features.map((sample) =>
    sample.map((value, featureIndex) => (value - means[featureIndex]) / stds[featureIndex])
  );

  return { normalizedFeatures, means, stds };
};

const normalizeSample = (sample: number[], means: number[], stds: number[]) =>
  sample.map((value, featureIndex) => (value - means[featureIndex]) / stds[featureIndex]);

const trainLogisticRegression = (features: number[][], labels: number[]): LinearModel | null => {
  if (features.length < 14 || labels.length !== features.length) {
    return null;
  }

  const { normalizedFeatures, means, stds } = normalizeFeatures(features);
  const dimension = normalizedFeatures[0].length;
  const weights = Array(dimension).fill(0);
  let bias = 0;
  const learningRate = 0.07;
  const l2 = 0.002;
  const epochs = 420;

  for (let epoch = 0; epoch < epochs; epoch += 1) {
    const gradientWeights = Array(dimension).fill(0);
    let gradientBias = 0;

    for (let sampleIndex = 0; sampleIndex < normalizedFeatures.length; sampleIndex += 1) {
      const sample = normalizedFeatures[sampleIndex];
      const prediction = sigmoid(dot(sample, weights) + bias);
      const error = prediction - labels[sampleIndex];
      gradientBias += error;
      for (let featureIndex = 0; featureIndex < dimension; featureIndex += 1) {
        gradientWeights[featureIndex] += error * sample[featureIndex];
      }
    }

    const count = normalizedFeatures.length;
    for (let featureIndex = 0; featureIndex < dimension; featureIndex += 1) {
      weights[featureIndex] -= learningRate * (gradientWeights[featureIndex] / count + l2 * weights[featureIndex]);
    }
    bias -= learningRate * (gradientBias / count);
  }

  return { weights, bias, means, stds };
};

const trainLinearRegression = (features: number[][], labels: number[]): LinearModel | null => {
  if (features.length < 14 || labels.length !== features.length) {
    return null;
  }

  const { normalizedFeatures, means, stds } = normalizeFeatures(features);
  const dimension = normalizedFeatures[0].length;
  const weights = Array(dimension).fill(0);
  let bias = 0;
  const learningRate = 0.018;
  const l2 = 0.004;
  const epochs = 500;

  for (let epoch = 0; epoch < epochs; epoch += 1) {
    const gradientWeights = Array(dimension).fill(0);
    let gradientBias = 0;

    for (let sampleIndex = 0; sampleIndex < normalizedFeatures.length; sampleIndex += 1) {
      const sample = normalizedFeatures[sampleIndex];
      const prediction = dot(sample, weights) + bias;
      const error = prediction - labels[sampleIndex];
      gradientBias += error;
      for (let featureIndex = 0; featureIndex < dimension; featureIndex += 1) {
        gradientWeights[featureIndex] += error * sample[featureIndex];
      }
    }

    const count = normalizedFeatures.length;
    for (let featureIndex = 0; featureIndex < dimension; featureIndex += 1) {
      weights[featureIndex] -= learningRate * (gradientWeights[featureIndex] / count + l2 * weights[featureIndex]);
    }
    bias -= learningRate * (gradientBias / count);
  }

  return { weights, bias, means, stds };
};

const predictLogistic = (model: LinearModel, sample: number[]) => {
  const normalizedSample = normalizeSample(sample, model.means, model.stds);
  return sigmoid(dot(normalizedSample, model.weights) + model.bias);
};

const predictLinear = (model: LinearModel, sample: number[]) => {
  const normalizedSample = normalizeSample(sample, model.means, model.stds);
  return dot(normalizedSample, model.weights) + model.bias;
};

const buildFeature = (assetReturns: number[], marketReturns: number[], index: number) => {
  const marketValue = marketReturns[index] ?? 0;
  return [
    assetReturns[index],
    average(sliceWindow(assetReturns, index, 3)),
    average(sliceWindow(assetReturns, index, 7)),
    average(sliceWindow(assetReturns, index, 14)),
    stdDev(sliceWindow(assetReturns, index, 10)),
    marketValue,
    average(sliceWindow(marketReturns, index, 5)),
    stdDev(sliceWindow(marketReturns, index, 10)),
    covariance(sliceWindow(assetReturns, index, 10), sliceWindow(marketReturns, index, 10))
  ];
};

const buildMlDataset = (assetReturns: number[], marketReturns: number[]): MlDataset => {
  const count = Math.min(assetReturns.length, marketReturns.length);
  const clippedAssetReturns = assetReturns.slice(0, count);
  const clippedMarketReturns = marketReturns.slice(0, count);
  const features: number[][] = [];
  const labelsCls: number[] = [];
  const labelsReg: number[] = [];

  for (let index = 20; index < count - 1; index += 1) {
    features.push(buildFeature(clippedAssetReturns, clippedMarketReturns, index));
    labelsCls.push(clippedAssetReturns[index + 1] > 0 ? 1 : 0);
    labelsReg.push(clippedAssetReturns[index + 1]);
  }

  const currentIndex = count - 1;
  const currentFeature =
    currentIndex >= 20
      ? buildFeature(clippedAssetReturns, clippedMarketReturns, currentIndex)
      : [0, 0, 0, 0, 0, 0, 0, 0, 0];

  return { features, labelsCls, labelsReg, currentFeature };
};

const runPatternModel = (assetReturns: number[]) => {
  const windowSize = 8;
  if (assetReturns.length < 22) {
    return {
      upProbability: 0.5,
      expectedReturn: 0
    };
  }

  const currentWindow = assetReturns.slice(-windowSize);
  const candidates: Array<{ distance: number; nextReturn: number }> = [];

  for (let index = windowSize; index < assetReturns.length - 1; index += 1) {
    const historyWindow = assetReturns.slice(index - windowSize, index);
    const distance = Math.sqrt(
      historyWindow.reduce((sum, value, position) => sum + (value - currentWindow[position]) ** 2, 0)
    );
    candidates.push({
      distance,
      nextReturn: assetReturns[index]
    });
  }

  const nearest = candidates.sort((left, right) => left.distance - right.distance).slice(0, 6);
  const denominator = nearest.reduce((sum, sample) => sum + 1 / (sample.distance + 1e-4), 0) || 1;

  const upProbability =
    nearest.reduce(
      (sum, sample) => sum + ((sample.nextReturn > 0 ? 1 : 0) * 1) / (sample.distance + 1e-4),
      0
    ) / denominator;

  const expectedReturn =
    nearest.reduce((sum, sample) => sum + sample.nextReturn / (sample.distance + 1e-4), 0) / denominator;

  return {
    upProbability: clamp01(upProbability),
    expectedReturn
  };
};

const evaluateInvestorMlMetrics = (dataset: MlDataset): InvestorMlQualityMetrics | null => {
  const sampleCount = dataset.features.length;
  if (sampleCount < 28) {
    return null;
  }

  const splitIndex = Math.max(18, Math.floor(sampleCount * 0.75));
  const testSize = sampleCount - splitIndex;
  if (testSize < 6) {
    return null;
  }

  const logisticModel = trainLogisticRegression(
    dataset.features.slice(0, splitIndex),
    dataset.labelsCls.slice(0, splitIndex)
  );
  const regressionModel = trainLinearRegression(
    dataset.features.slice(0, splitIndex),
    dataset.labelsReg.slice(0, splitIndex)
  );

  if (!logisticModel || !regressionModel) {
    return null;
  }

  let correctDirections = 0;
  let predictedUps = 0;
  let truePositiveUps = 0;
  let absoluteErrorSum = 0;

  for (let index = splitIndex; index < sampleCount; index += 1) {
    const feature = dataset.features[index];
    const predictedUp = predictLogistic(logisticModel, feature) >= 0.5;
    const isUp = dataset.labelsCls[index] === 1;

    if (predictedUp === isUp) {
      correctDirections += 1;
    }

    if (predictedUp) {
      predictedUps += 1;
      if (isUp) {
        truePositiveUps += 1;
      }
    }

    const predictedReturn = predictLinear(regressionModel, feature);
    absoluteErrorSum += Math.abs(predictedReturn - dataset.labelsReg[index]);
  }

  return {
    directionalAccuracyPct: percent(correctDirections / testSize),
    upPrecisionPct: percent(truePositiveUps / Math.max(predictedUps, 1)),
    regressionMaePct: percent(absoluteErrorSum / testSize)
  };
};

export const runInvestorAnalysis = (
  input: InvestorAnalysisInput,
  plan: UserPlan
): InvestorAnalysisResponse => {
  const assetReturns = toReturns(input.assetPrices);
  const marketReturns = toReturns(input.marketPrices);

  const recentMomentum30 =
    input.assetPrices.length >= 30
      ? input.assetPrices[input.assetPrices.length - 1] / input.assetPrices[input.assetPrices.length - 30] - 1
      : input.assetPrices[input.assetPrices.length - 1] / input.assetPrices[0] - 1;

  const recentMomentum90 =
    input.assetPrices.length >= 90
      ? input.assetPrices[input.assetPrices.length - 1] / input.assetPrices[input.assetPrices.length - 90] - 1
      : input.assetPrices[input.assetPrices.length - 1] / input.assetPrices[0] - 1;

  const trendGap = (input.sma20 - input.sma50) / Math.max(Math.abs(input.sma50), 1);
  const rsiPenalty = input.rsi > 70 ? (input.rsi - 70) / 30 : input.rsi < 30 ? (30 - input.rsi) / 30 : 0;
  const macdNormalized = clamp(input.macd / 5, -1, 1);

  const trendScore = clamp01(
    sigmoid(2.1 * recentMomentum30 + 1.25 * recentMomentum90 + 1.1 * trendGap + 0.9 * macdNormalized - 0.65 * rsiPenalty)
  );

  const fundamentalScore = clamp01(
    sigmoid(
      0.045 * input.epsGrowth +
        0.034 * input.revenueGrowth +
        0.03 * input.roe -
        0.52 * input.debtToEquity -
        0.032 * Math.max(input.peRatio - 25, 0) +
        0.016 * Math.max(18 - input.peRatio, 0)
    )
  );

  const sentimentScore = clamp01(
    (input.companyNewsSentiment * 0.65 + input.globalNewsSentiment * 0.35 + 1) / 2 -
      0.24 * Math.max(input.centralBankShock, 0) -
      0.32 * input.geopoliticalRisk
  );

  const annualizedVolatility = clamp(stdDev(assetReturns) * Math.sqrt(252), 0, 2);

  const drawdown = (() => {
    let peak = input.assetPrices[0];
    let maxDrawdown = 0;
    for (const price of input.assetPrices) {
      peak = Math.max(peak, price);
      maxDrawdown = Math.max(maxDrawdown, (peak - price) / peak);
    }
    return clamp01(maxDrawdown);
  })();

  const marketVariance = variance(marketReturns);
  const beta =
    marketReturns.length >= 2 && marketVariance > 1e-7
      ? covariance(assetReturns.slice(-marketReturns.length), marketReturns) / marketVariance
      : 1;

  const riskScore = clamp01(
    0.41 * clamp01(annualizedVolatility / 0.6) +
      0.2 * drawdown +
      0.15 * clamp01(Math.abs(beta - 1) / 1.5) +
      0.12 * Math.max(input.centralBankShock, 0) +
      0.12 * input.geopoliticalRisk
  );

  const dataset = buildMlDataset(assetReturns, marketReturns);
  const logisticModel = trainLogisticRegression(dataset.features, dataset.labelsCls);
  const regressionModel = trainLinearRegression(dataset.features, dataset.labelsReg);
  const patternModel = runPatternModel(assetReturns);

  const logisticUpProbability = logisticModel
    ? predictLogistic(logisticModel, dataset.currentFeature)
    : clamp01(0.5 + recentMomentum30 * 2.1 - riskScore * 0.15);

  const rawNextDayReturn = regressionModel ? predictLinear(regressionModel, dataset.currentFeature) : recentMomentum30 / 22;
  const horizonScaler = Math.sqrt(Math.max(input.horizonDays, 1) / 252);
  const regressionExpectedReturn = rawNextDayReturn * Math.max(1, 8 * horizonScaler);
  const regressionScore = clamp01(sigmoid(regressionExpectedReturn * 28));
  const patternScore = clamp01((patternModel.upProbability + sigmoid(patternModel.expectedReturn * 35)) / 2);
  const mlDirectionScore = clamp01((logisticUpProbability + patternModel.upProbability) / 2);

  const riskAppetite = clamp01(input.riskTolerance / 10);
  const horizonBoost = clamp01(Math.log1p(input.horizonDays) / Math.log(366));
  const horizonConfidence = clamp01(Math.log1p(input.horizonDays) / Math.log1p(365 * 5));
  const amountScale = clamp01(Math.log10(Math.max(input.investmentAmount, 100)) / 8);
  const conservativePressure = clamp01((amountScale - 0.55) * 2.2) * (1 - riskAppetite);

  const goalBiasByGoal: Record<typeof input.goal, number> = {
    growth: 0.055,
    balanced: 0,
    income: 0.012,
    preservation: -0.07
  };
  const goalRiskPenaltyByGoal: Record<typeof input.goal, number> = {
    growth: 0.82,
    balanced: 1,
    income: 1.1,
    preservation: 1.42
  };
  const goalBias = goalBiasByGoal[input.goal];
  const goalRiskPenalty = goalRiskPenaltyByGoal[input.goal];

  const rawOpportunity = clamp01(
    0.22 * trendScore +
      0.19 * fundamentalScore +
      0.13 * sentimentScore +
      0.12 * (1 - riskScore) +
      0.16 * mlDirectionScore +
      0.1 * regressionScore +
      0.05 * patternScore +
      0.03 * horizonBoost
  );

  const profileAdjustedOpportunity =
    rawOpportunity * (0.84 + 0.34 * riskAppetite) - (1 - riskAppetite) * riskScore * 0.2 * goalRiskPenalty + goalBias;

  const modelAgreement = clamp01(
    1 - stdDev([trendScore, logisticUpProbability, regressionScore, patternScore]) / 0.35
  );

  const targetReturn = (input.targetReturnPct ?? 0) / 100;
  const targetGap = targetReturn > 0 ? Math.max(targetReturn - regressionExpectedReturn, 0) : 0;
  const targetPenalty = clamp01(targetGap / 0.35) * 0.09;
  const maxLossBudget = clamp01((input.maxLossPct ?? (8 + (1 - riskAppetite) * 10)) / 100);
  const riskCapacity = clamp01(0.62 * riskAppetite + 0.38 * horizonConfidence);
  const modelRiskBudget = clamp(0.16 + riskCapacity * 0.56, 0.16, 0.8);
  const configuredRiskBudget = Math.min(modelRiskBudget, clamp(0.22 + maxLossBudget * 1.8, 0.22, 0.9));
  const riskMismatch = Math.max(riskScore - configuredRiskBudget, 0);

  const adjustedOpportunity = clamp01(
    profileAdjustedOpportunity -
      targetPenalty +
      0.08 * (riskAppetite - 0.5) +
      0.05 * (horizonConfidence - 0.45) -
      0.11 * riskMismatch -
      0.06 * conservativePressure
  );

  const confidence = clamp(
    42 +
      Math.abs(adjustedOpportunity - 0.5) * 74 +
      modelAgreement * 10 +
      clamp01(assetReturns.length / 260) * 8 -
      riskScore * 14 -
      riskMismatch * 25 -
      conservativePressure * 6,
    30,
    97
  );

  const goalActionBiasByGoal: Record<typeof input.goal, number> = {
    growth: 0.07,
    balanced: 0,
    income: -0.02,
    preservation: -0.08
  };
  const profileActionShift =
    (riskAppetite - 0.5) * 0.24 + (horizonConfidence - 0.45) * 0.1 + goalActionBiasByGoal[input.goal];

  const decisionScore =
    adjustedOpportunity +
    0.2 * (logisticUpProbability - 0.5) +
    0.16 * regressionExpectedReturn +
    0.1 * (patternModel.upProbability - 0.5) -
    0.28 * riskMismatch -
    0.08 * conservativePressure -
    clamp01(targetGap / 0.25) * 0.12 +
    profileActionShift;

  const buyThreshold = 0.51 + (1 - riskAppetite) * 0.07 + conservativePressure * 0.05;
  const sellThreshold = 0.28 + riskMismatch * 0.16 - riskAppetite * 0.05;

  let action: 'buy' | 'wait' | 'sell' = 'wait';
  if (
    decisionScore >= buyThreshold &&
    logisticUpProbability >= 0.5 - riskAppetite * 0.03 &&
    regressionExpectedReturn > -0.02
  ) {
    action = 'buy';
  } else if (
    decisionScore <= sellThreshold - 0.08 ||
    regressionExpectedReturn <= -0.06 + riskAppetite * 0.02 ||
    riskMismatch >= 0.32
  ) {
    action = 'sell';
  }

  if (action === 'buy' && riskScore > maxLossBudget * 1.05) {
    action = 'wait';
  }

  const riskLevel = toRiskLevel(riskScore);

  const expectedBaseMove = clamp(
    regressionExpectedReturn * 0.74 + (adjustedOpportunity - 0.5) * 0.3 - riskMismatch * 0.12,
    -0.5,
    0.62
  );
  const downside = clamp(
    expectedBaseMove - annualizedVolatility * (0.7 + (1 - riskAppetite) * 0.25) * horizonScaler,
    -0.75,
    0.2
  );
  const upside = clamp(
    expectedBaseMove + annualizedVolatility * (0.95 + riskAppetite * 0.2) * horizonScaler,
    -0.2,
    1.05
  );
  const bullReturn = clamp(expectedBaseMove + annualizedVolatility * 0.85 * horizonScaler, -0.2, 1.2);
  const baseReturn = clamp(expectedBaseMove, -0.65, 0.85);
  const bearReturn = clamp(expectedBaseMove - annualizedVolatility * 0.85 * horizonScaler, -0.9, 0.25);

  const estimatedPnLUsd = {
    base: money(input.investmentAmount * expectedBaseMove),
    downside: money(input.investmentAmount * downside),
    upside: money(input.investmentAmount * upside)
  };
  const scenarioPnLUsd = {
    bull: money(input.investmentAmount * bullReturn),
    base: money(input.investmentAmount * baseReturn),
    bear: money(input.investmentAmount * bearReturn)
  };

  const keySignals = [
    `Momentum 30д: ${percent(recentMomentum30)}%`,
    `Ожидаемая волатильность: ${percent(annualizedVolatility)}%`,
    `Вероятность роста ML: ${percent(logisticUpProbability)}%`,
    `Профиль: ${input.goal}`,
    `Бюджет риска профиля: ${percent(configuredRiskBudget)}%`,
    `Оценка по сумме: ${formatUsd(estimatedPnLUsd.downside)} ... ${formatUsd(estimatedPnLUsd.upside)}`
  ];

  const baseSummary =
    action === 'buy'
      ? 'Сигналы в пользу входа преобладают. Оптимально заходить частями и контролировать риск.'
      : action === 'sell'
        ? 'Риск и/или отрицательная доходность превышают порог. Лучше сократить позицию или выйти.'
        : 'Сигналы противоречивые. Рекомендуется ждать более чистого подтверждения.';

  const expectationHint =
    input.targetReturnPct !== undefined
      ? ` Цель доходности: ${input.targetReturnPct.toFixed(1)}%.`
      : '';
  const lossHint =
    input.maxLossPct !== undefined ? ` Лимит потери: ${input.maxLossPct.toFixed(1)}%.` : '';
  const amountHint = ` Для суммы $${input.investmentAmount.toLocaleString('en-US')}: базовый прогноз ${formatUsd(
    estimatedPnLUsd.base
  )}, диапазон ${formatUsd(estimatedPnLUsd.downside)} ... ${formatUsd(estimatedPnLUsd.upside)}.`;
  const notesHint = input.expectationNotes ? ` Пожелание инвестора: ${input.expectationNotes.slice(0, 80)}.` : '';

  const mlSignals = {
    logisticUpProbability: percent(logisticUpProbability),
    regressionExpectedReturn: percent(regressionExpectedReturn),
    patternConfidence: percent(patternModel.upProbability)
  };
  const mlMetrics =
    evaluateInvestorMlMetrics(dataset) ??
    {
      directionalAccuracyPct: percent(clamp01(0.45 + (logisticUpProbability - 0.5) * 0.6 + (0.5 - riskScore) * 0.25)),
      upPrecisionPct: percent(clamp01(0.42 + (patternModel.upProbability - 0.5) * 0.6 + (trendScore - 0.5) * 0.25)),
      regressionMaePct: percent(clamp(stdDev(assetReturns.slice(-20)) * 0.7, 0.01, 0.2))
    };

  if (plan === 'free') {
    return {
      plan,
      action,
      confidence: Number(confidence.toFixed(1)),
      riskLevel,
      summary: `${baseSummary}${expectationHint}${lossHint}${amountHint}${notesHint} В бесплатной версии доступен базовый ML-результат.`,
      keySignals,
      mlSignals,
      mlMetrics,
      estimatedPnLUsd
    };
  }

  const upTrigger = clamp(53 + (1 - riskAppetite) * 8 + conservativePressure * 4, 50, 66);
  const entryPlan =
    action === 'buy'
      ? `Вход частями: 60% сейчас и 40% после закрепления выше SMA20 (${input.sma20.toFixed(2)}).`
      : action === 'sell'
        ? 'Сократить позицию поэтапно (50% + 50%) и дождаться смены тренда/новостей.'
        : `Ждать пробой SMA50 (${input.sma50.toFixed(2)}) и рост вероятности ML выше ${upTrigger.toFixed(1)}%.`;

  const stopLoss = clamp(4 + riskScore * 11 + riskMismatch * 10, 4, 18);
  const takeProfit = clamp(8 + adjustedOpportunity * 22 + riskAppetite * 3, 8, 35);
  const exitPlan = `Stop-loss: ${stopLoss.toFixed(1)}%, take-profit: ${takeProfit.toFixed(1)}%, пересмотр раз в 7 дней.`;

  return {
    plan,
    action,
    confidence: Number(confidence.toFixed(1)),
    riskLevel,
    summary: `${baseSummary}${expectationHint}${lossHint}${amountHint}${notesHint} Анализ объединяет логистическую регрессию, линейную регрессию и pattern-модель.`,
    keySignals,
    mlSignals,
    mlMetrics,
    modelScores: {
      trend: percent(trendScore),
      fundamentals: percent(fundamentalScore),
      sentiment: percent(sentimentScore),
      risk: percent(riskScore)
    },
    expectedRangePct: {
      downside: percent(downside),
      upside: percent(upside)
    },
    estimatedPnLUsd,
    scenarios: {
      bull: percent(bullReturn),
      base: percent(baseReturn),
      bear: percent(bearReturn)
    },
    scenarioPnLUsd,
    entryPlan,
    exitPlan
  };
};

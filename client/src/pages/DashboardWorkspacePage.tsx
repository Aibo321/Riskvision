import { type ChangeEvent, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import * as XLSX from 'xlsx';
import AiChatPanel from '../components/AiChatPanel';
import DashboardTopNav from '../components/DashboardTopNav';
import { companyAnalysisRequest, investorAnalysisRequest, meRequest } from '../lib/authApi';
import { clearSession, getToken, getUser, saveSession } from '../lib/authStorage';
import {
  CompanyAnalysisResult,
  CompanyMetricRow,
  InvestorAnalysisResult,
  InvestorGoal
} from '../types/analysis';
import { AuthUser } from '../types/auth';

const inRange = (value: number, min: number, max: number) => Number.isFinite(value) && value >= min && value <= max;
const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const usdFormatter = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2
});
const formatUsd = (value: number) => {
  const amount = usdFormatter.format(Math.abs(value));
  if (value > 0) {
    return `+${amount}`;
  }
  if (value < 0) {
    return `-${amount}`;
  }
  return amount;
};
const formatPct = (value: number) => `${value > 0 ? '+' : ''}${value}%`;
const formatDate = (value: string) => {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleDateString();
};
const shortText = (value: string, limit: number) => (value.length > limit ? `${value.slice(0, limit)}…` : value);
const metricBarWidth = (value: number, lowerIsBetter = false) => {
  const normalized = lowerIsBetter ? 100 - value * 8 : value;
  return `${clamp(normalized, 4, 100)}%`;
};
const scoreBarWidth = (value: number) => `${clamp(value, 6, 100)}%`;

const investorActionUi = {
  buy: {
    label: 'BUY',
    chipClass: 'border-emerald-400/40 bg-emerald-400/15 text-emerald-100',
    title: 'Сигнал на вход',
    note: 'Система видит достаточное подтверждение для покупки по текущим данным.'
  },
  wait: {
    label: 'WAIT',
    chipClass: 'border-amber-400/40 bg-amber-400/15 text-amber-100',
    title: 'Сигнал на ожидание',
    note: 'Текущие сигналы смешанные, безопаснее дождаться более сильного подтверждения.'
  },
  sell: {
    label: 'SELL',
    chipClass: 'border-rose-400/40 bg-rose-400/15 text-rose-100',
    title: 'Сигнал на выход',
    note: 'Повышен риск просадки или ухудшения тренда, система советует сокращать позицию.'
  }
} as const;

const riskUi = {
  low: {
    label: 'Низкий',
    className: 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200'
  },
  medium: {
    label: 'Средний',
    className: 'border-amber-400/30 bg-amber-400/10 text-amber-200'
  },
  high: {
    label: 'Высокий',
    className: 'border-rose-400/30 bg-rose-400/10 text-rose-200'
  }
} as const;

const companyReadinessUi = {
  high: {
    label: 'HIGH',
    chipClass: 'border-emerald-400/40 bg-emerald-400/15 text-emerald-100',
    note: 'Компания выглядит готовой к активной коммуникации с инвесторами.'
  },
  medium: {
    label: 'MEDIUM',
    chipClass: 'border-amber-400/40 bg-amber-400/15 text-amber-100',
    note: 'Есть потенциал, но перед раундом нужно усилить часть ключевых метрик.'
  },
  low: {
    label: 'LOW',
    chipClass: 'border-rose-400/40 bg-rose-400/15 text-rose-100',
    note: 'Рекомендуется сначала стабилизировать финансы и операционные KPI.'
  }
} as const;
const buildInvestorAiContext = (params: {
  ticker: string;
  investmentAmount: string;
  horizonDays: string;
  riskTolerance: string;
  goal: InvestorGoal;
  targetReturnPct: string;
  maxLossPct: string;
  expectationNotes: string;
  analysis: InvestorAnalysisResult;
}) => {
  const {
    ticker,
    investmentAmount,
    horizonDays,
    riskTolerance,
    goal,
    targetReturnPct,
    maxLossPct,
    expectationNotes,
    analysis
  } = params;

  const market = analysis.marketSnapshot;
  const mlSignals = analysis.mlSignals;
  const scenarios = analysis.scenarios;
  const range = analysis.expectedRangePct;
  const estimated = analysis.estimatedPnLUsd;
  const scenarioPnL = analysis.scenarioPnLUsd;
  const macro =
    analysis.impactNews?.macro
      .slice(0, 2)
      .map((item) => `${shortText(item.title, 110)} (${formatDate(item.publishedAt)})`) || [];
  const geopolitical =
    analysis.impactNews?.geopolitics
      .slice(0, 2)
      .map((item) => `${shortText(item.title, 110)} (${formatDate(item.publishedAt)})`) || [];

  return [
    'Анкета инвестора:',
    `- Тикер: ${ticker.toUpperCase()}`,
    `- Сумма: $${investmentAmount || '—'}`,
    `- Горизонт: ${horizonDays || '—'} дней`,
    `- Риск-толерантность: ${riskTolerance || '—'} / 10`,
    `- Цель: ${goal}`,
    `- Ожидаемая доходность: ${targetReturnPct || '—'}%`,
    `- Макс. просадка: ${maxLossPct || '—'}%`,
    `- Комментарий инвестора: ${expectationNotes.trim() || '—'}`,
    '',
    'Результат анализа:',
    `- Action: ${analysis.action}`,
    `- Confidence: ${analysis.confidence}%`,
    `- Risk level: ${analysis.riskLevel}`,
    `- Summary: ${shortText(analysis.summary, 260)}`,
    '',
    'Рыночный снапшот:',
    `- Источник: ${market?.source || '—'}`,
    `- Компания: ${market?.companyName || '—'}`,
    `- Тикер: ${market?.resolvedTicker || ticker.toUpperCase()}`,
    `- Цена актива: ${market?.assetLastPrice ?? '—'}`,
    `- Индекс: ${market?.marketLastPrice ?? '—'}`,
    `- Исторических точек: ${market?.points ?? '—'}`,
    '',
    'ML сигналы:',
    `- Logistic Up Probability: ${mlSignals?.logisticUpProbability ?? '—'}%`,
    `- Regression Expected Return: ${mlSignals?.regressionExpectedReturn ?? '—'}%`,
    `- Pattern Confidence: ${mlSignals?.patternConfidence ?? '—'}%`,
    '',
    'Доходность и деньги:',
    `- Диапазон доходности: ${range ? `${range.downside}% ... ${range.upside}%` : '—'}`,
    `- Оценка PnL: ${estimated ? `${formatUsd(estimated.downside)} ... ${formatUsd(estimated.upside)}` : '—'}`,
    `- Базовый PnL: ${estimated ? formatUsd(estimated.base) : '—'}`,
    `- Сценарии доходности (Bull/Base/Bear): ${
      scenarios ? `${scenarios.bull}% / ${scenarios.base}% / ${scenarios.bear}%` : '—'
    }`,
    `- Сценарии PnL (Bull/Base/Bear): ${
      scenarioPnL ? `${formatUsd(scenarioPnL.bull)} / ${formatUsd(scenarioPnL.base)} / ${formatUsd(scenarioPnL.bear)}` : '—'
    }`,
    '',
    `Entry plan: ${analysis.entryPlan || '—'}`,
    `Exit plan: ${analysis.exitPlan || '—'}`,
    '',
    `Ключевые сигналы: ${analysis.keySignals.map((item) => shortText(item, 80)).join(' | ')}`,
    `Топ-новости макро: ${macro.length ? macro.join(' | ') : '—'}`,
    `Топ-новости геополитика: ${geopolitical.length ? geopolitical.join(' | ') : '—'}`
  ].join('\n');
};

const buildCompanyAiContext = (params: {
  companyName: string;
  industry: string;
  fundingTarget: string;
  timelineMonths: string;
  roundGoal: string;
  risks: string;
  analysis: CompanyAnalysisResult;
}) => {
  const { companyName, industry, fundingTarget, timelineMonths, roundGoal, risks, analysis } = params;
  const benchmarks = analysis.benchmarks;
  const valuation = analysis.valuationRangeUsd;
  const scenarios = analysis.scenarios;
  const macro =
    analysis.impactNews?.macro
      .slice(0, 2)
      .map((item) => `${shortText(item.title, 110)} (${formatDate(item.publishedAt)})`) || [];
  const geopolitical =
    analysis.impactNews?.geopolitics
      .slice(0, 2)
      .map((item) => `${shortText(item.title, 110)} (${formatDate(item.publishedAt)})`) || [];

  return [
    'Анкета компании:',
    `- Компания: ${companyName.trim() || '—'}`,
    `- Industry: ${industry.trim() || '—'}`,
    `- Funding target: ${fundingTarget || '—'}`,
    `- Timeline months: ${timelineMonths || '—'}`,
    `- Round goal: ${roundGoal.trim() || '—'}`,
    `- Risks input: ${risks.trim() || '—'}`,
    '',
    'Результат анализа:',
    `- Readiness: ${analysis.readiness}`,
    `- Confidence: ${analysis.confidence}%`,
    `- Summary: ${shortText(analysis.summary, 260)}`,
    `- Recommendation: ${shortText(analysis.recommendation, 260)}`,
    `- Score: ${analysis.score ?? '—'}`,
    '',
    'Финансовые метрики:',
    `- Revenue growth: ${benchmarks?.revenueGrowthPct ?? '—'}%`,
    `- EBITDA margin: ${benchmarks?.ebitdaMarginPct ?? '—'}%`,
    `- Net margin: ${benchmarks?.netMarginPct ?? '—'}%`,
    `- Cash flow margin: ${benchmarks?.cashFlowMarginPct ?? '—'}%`,
    `- Debt/Equity: ${benchmarks?.debtToEquity ?? '—'}`,
    `- Runway: ${benchmarks?.runwayMonths ?? '—'} мес`,
    `- Valuation range: ${
      valuation ? `$${valuation.low.toLocaleString('en-US')} ... $${valuation.high.toLocaleString('en-US')}` : '—'
    }`,
    `- Scenarios (Best/Base/Stress): ${
      scenarios ? `${scenarios.best}% / ${scenarios.base}% / ${scenarios.stress}%` : '—'
    }`,
    '',
    'ML-метрики качества:',
    `- Revenue Trend R2: ${analysis.mlMetrics?.revenueTrendR2Pct ?? '—'}%`,
    `- Forecast MAE: ${analysis.mlMetrics?.forecastMaePct ?? '—'}%`,
    `- Margin Stability: ${analysis.mlMetrics?.marginStabilityPct ?? '—'}%`,
    '',
    `- Key signals: ${analysis.keySignals.map((item) => shortText(item, 80)).join(' | ')}`,
    `- Action plan: ${analysis.actionPlan?.map((item) => shortText(item, 120)).join(' | ') || '—'}`,
    `- Top macro news: ${macro.length ? macro.join(' | ') : '—'}`,
    `- Top geopolitics news: ${geopolitical.length ? geopolitical.join(' | ') : '—'}`
  ].join('\n');
};

const normalizeKey = (value: string) => value.trim().toLowerCase().replace(/[\s_\-./\\]+/g, '');

const columnAliases = {
  period: ['period', 'date', 'quarter', 'month', 'дата', 'период', 'квартал', 'месяц'],
  revenue: ['revenue', 'sales', 'выручка', 'оборот'],
  ebitda: ['ebitda'],
  netIncome: ['netincome', 'netprofit', 'profit', 'чистаяприбыль', 'прибыль'],
  cashFlow: ['cashflow', 'operatingcashflow', 'денежныйпоток', 'операционныйденежныйпоток', 'ocf'],
  debt: ['debt', 'totaldebt', 'долг'],
  equity: ['equity', 'капитал'],
  activeUsers: ['activeusers', 'users', 'customers', 'клиенты', 'пользователи'],
  burnRate: ['burnrate', 'burn', 'cashburn', 'burnratepermonth', 'сжиганиеденег']
} as const;

const getValueByAliases = (row: Record<string, unknown>, aliases: readonly string[]) => {
  const normalizedRow: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(row)) {
    normalizedRow[normalizeKey(key)] = value;
  }

  for (const alias of aliases) {
    const found = normalizedRow[normalizeKey(alias)];
    if (found !== undefined && found !== null && found !== '') {
      return found;
    }
  }
  return undefined;
};

const toNumberOrUndefined = (value: unknown) => {
  if (value === '' || value === null || value === undefined) {
    return undefined;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : undefined;
};

const parseMetricsRows = (rows: Record<string, unknown>[]) => {
  const metrics: CompanyMetricRow[] = [];

  for (const row of rows) {
    const periodRaw = getValueByAliases(row, columnAliases.period);
    const revenue = toNumberOrUndefined(getValueByAliases(row, columnAliases.revenue));
    const ebitda = toNumberOrUndefined(getValueByAliases(row, columnAliases.ebitda));
    const netIncome = toNumberOrUndefined(getValueByAliases(row, columnAliases.netIncome));
    const cashFlow = toNumberOrUndefined(getValueByAliases(row, columnAliases.cashFlow));
    const debt = toNumberOrUndefined(getValueByAliases(row, columnAliases.debt));
    const equity = toNumberOrUndefined(getValueByAliases(row, columnAliases.equity));

    const period = String(periodRaw || '').trim();
    if (!period) {
      continue;
    }
    if (
      revenue === undefined ||
      ebitda === undefined ||
      netIncome === undefined ||
      cashFlow === undefined ||
      debt === undefined ||
      equity === undefined
    ) {
      continue;
    }

    metrics.push({
      period,
      revenue,
      ebitda,
      netIncome,
      cashFlow,
      debt,
      equity,
      activeUsers: toNumberOrUndefined(getValueByAliases(row, columnAliases.activeUsers)),
      burnRate: toNumberOrUndefined(getValueByAliases(row, columnAliases.burnRate))
    });
  }

  return metrics;
};

const DashboardWorkspacePage = () => {
  const navigate = useNavigate();
  const [user, setUser] = useState<AuthUser | null>(getUser());
  const [isLoading, setIsLoading] = useState(true);

  const [ticker, setTicker] = useState('AAPL');
  const [investmentAmount, setInvestmentAmount] = useState('10000');
  const [horizonDays, setHorizonDays] = useState('180');
  const [riskTolerance, setRiskTolerance] = useState('6');
  const [goal, setGoal] = useState<InvestorGoal>('balanced');
  const [targetReturnPct, setTargetReturnPct] = useState('20');
  const [maxLossPct, setMaxLossPct] = useState('12');
  const [expectationNotes, setExpectationNotes] = useState('');

  const [analysisResult, setAnalysisResult] = useState<InvestorAnalysisResult | null>(null);
  const [analysisError, setAnalysisError] = useState('');
  const [analysisLoading, setAnalysisLoading] = useState(false);

  const [companyName, setCompanyName] = useState('');
  const [industry, setIndustry] = useState('SaaS');
  const [roundGoal, setRoundGoal] = useState('');
  const [fundingTarget, setFundingTarget] = useState('1000000');
  const [timelineMonths, setTimelineMonths] = useState('12');
  const [risks, setRisks] = useState('');
  const [companyFileName, setCompanyFileName] = useState('');
  const [companyMetrics, setCompanyMetrics] = useState<CompanyMetricRow[]>([]);
  const [companyAnalysisResult, setCompanyAnalysisResult] = useState<CompanyAnalysisResult | null>(null);
  const [companyAnalysisError, setCompanyAnalysisError] = useState('');
  const [companyAnalysisLoading, setCompanyAnalysisLoading] = useState(false);
  const [isAiChatOpen, setIsAiChatOpen] = useState(false);

  useEffect(() => {
    const token = getToken();
    if (!token) {
      navigate('/sign-in', { replace: true });
      return;
    }

    meRequest(token)
      .then((payload) => {
        setUser(payload.user);
        saveSession({ token, user: payload.user });
      })
      .catch(() => {
        clearSession();
        navigate('/sign-in', { replace: true });
      })
      .finally(() => setIsLoading(false));
  }, [navigate]);

  const handleLogout = () => {
    clearSession();
    navigate('/', { replace: true });
  };

  const runInvestorAnalysis = async () => {
    const token = getToken();
    if (!token) {
      navigate('/sign-in', { replace: true });
      return;
    }

    const parsedTicker = ticker.trim().toUpperCase();
    const parsedInvestmentAmount = Number(investmentAmount);
    const parsedHorizonDays = Number(horizonDays);
    const parsedRiskTolerance = Number(riskTolerance);
    const parsedTargetReturn = Number(targetReturnPct);
    const parsedMaxLoss = Number(maxLossPct);

    if (!parsedTicker) {
      setAnalysisError('Укажи тикер (например AAPL, TSLA, NVDA).');
      return;
    }

    if (
      !inRange(parsedInvestmentAmount, 100, 10_000_000_000) ||
      !inRange(parsedHorizonDays, 7, 3650) ||
      !inRange(parsedRiskTolerance, 1, 10)
    ) {
      setAnalysisError('Проверь сумму, горизонт и риск-толерантность.');
      return;
    }

    if (targetReturnPct && !inRange(parsedTargetReturn, -100, 500)) {
      setAnalysisError('Целевая доходность должна быть в диапазоне -100% ... 500%.');
      return;
    }

    if (maxLossPct && !inRange(parsedMaxLoss, 1, 100)) {
      setAnalysisError('Лимит потери должен быть в диапазоне 1% ... 100%.');
      return;
    }

    setAnalysisError('');
    setAnalysisLoading(true);

    try {
      const response = await investorAnalysisRequest(token, {
        ticker: parsedTicker,
        investmentAmount: parsedInvestmentAmount,
        horizonDays: parsedHorizonDays,
        riskTolerance: parsedRiskTolerance,
        goal,
        targetReturnPct: targetReturnPct ? parsedTargetReturn : undefined,
        maxLossPct: maxLossPct ? parsedMaxLoss : undefined,
        expectationNotes: expectationNotes.trim() || undefined
      });

      setAnalysisResult(response.analysis);
    } catch (error) {
      setAnalysisError(error instanceof Error ? error.message : 'Не удалось выполнить анализ');
    } finally {
      setAnalysisLoading(false);
    }
  };

  const downloadCompanyTemplate = () => {
    const csv = [
      'period,revenue,ebitda,netIncome,cashFlow,debt,equity,activeUsers,burnRate',
      '2025-Q1,120000,25000,14000,9000,30000,80000,5200,0',
      '2025-Q2,140000,30000,17000,12000,32000,87000,6000,0',
      '2025-Q3,165000,36000,22000,18000,31500,98000,7100,0',
      '2025-Q4,190000,43000,28000,24000,30000,110000,8300,0'
    ].join('\n');

    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'company_metrics_template.csv';
    link.click();
    URL.revokeObjectURL(url);
  };

  const onCompanyFileChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) {
      return;
    }

    setCompanyAnalysisError('');
    setCompanyAnalysisResult(null);

    try {
      const buffer = await file.arrayBuffer();
      const workbook = XLSX.read(buffer, { type: 'array' });
      const firstSheet = workbook.Sheets[workbook.SheetNames[0]];
      const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(firstSheet, { defval: '' });
      const metrics = parseMetricsRows(rows);

      if (metrics.length < 4) {
        setCompanyAnalysisError(
          'Не удалось прочитать метрики. Проверь колонки: period, revenue, ebitda, netIncome, cashFlow, debt, equity.'
        );
        setCompanyMetrics([]);
        setCompanyFileName(file.name);
        return;
      }

      setCompanyMetrics(metrics);
      setCompanyFileName(file.name);
    } catch {
      setCompanyAnalysisError('Не удалось прочитать файл. Загрузи .xlsx/.xls/.csv с таблицей на первом листе.');
      setCompanyMetrics([]);
      setCompanyFileName(file.name);
    }
  };

  const runCompanyAnalysis = async () => {
    const token = getToken();
    if (!token) {
      navigate('/sign-in', { replace: true });
      return;
    }

    const parsedFundingTarget = Number(fundingTarget);
    const parsedTimelineMonths = Number(timelineMonths);

    if (!companyName.trim()) {
      setCompanyAnalysisError('Укажи название компании.');
      return;
    }
    if (!industry.trim()) {
      setCompanyAnalysisError('Укажи индустрию.');
      return;
    }
    if (!roundGoal.trim()) {
      setCompanyAnalysisError('Опиши цель раунда.');
      return;
    }
    if (!inRange(parsedFundingTarget, 1_000, 10_000_000_000)) {
      setCompanyAnalysisError('Некорректная сумма привлечения.');
      return;
    }
    if (!inRange(parsedTimelineMonths, 1, 120)) {
      setCompanyAnalysisError('Некорректный срок достижения KPI (месяцы).');
      return;
    }
    if (companyMetrics.length < 4) {
      setCompanyAnalysisError('Загрузи Excel/CSV минимум с 4 строками метрик.');
      return;
    }

    setCompanyAnalysisError('');
    setCompanyAnalysisLoading(true);

    try {
      const response = await companyAnalysisRequest(token, {
        companyName: companyName.trim(),
        industry: industry.trim(),
        fundingTarget: parsedFundingTarget,
        timelineMonths: parsedTimelineMonths,
        roundGoal: roundGoal.trim(),
        risks: risks.trim() || undefined,
        metrics: companyMetrics
      });

      setCompanyAnalysisResult(response.analysis);
    } catch (error) {
      setCompanyAnalysisError(error instanceof Error ? error.message : 'Не удалось выполнить анализ компании');
    } finally {
      setCompanyAnalysisLoading(false);
    }
  };

  if (isLoading) {
    return <div className="flex min-h-screen items-center justify-center bg-slate-950 text-slate-200">Загрузка...</div>;
  }

  if (!user) {
    return null;
  }

  const token = getToken() || '';
  const investorAnalysisContext =
    user.role === 'investor' && analysisResult
      ? buildInvestorAiContext({
          ticker,
          investmentAmount,
          horizonDays,
          riskTolerance,
          goal,
          targetReturnPct,
          maxLossPct,
          expectationNotes,
          analysis: analysisResult
        })
      : undefined;
  const companyAnalysisContext =
    user.role === 'company' && companyAnalysisResult
      ? buildCompanyAiContext({
          companyName,
          industry,
          fundingTarget,
          timelineMonths,
          roundGoal,
          risks,
          analysis: companyAnalysisResult
        })
      : undefined;
  const analysisContext = investorAnalysisContext || companyAnalysisContext;

  return (
    <div className="min-h-screen bg-slate-950 px-4 py-10 text-slate-100">
      <div className="mx-auto max-w-6xl space-y-6">
        <DashboardTopNav user={user} active="workspace" onLogout={handleLogout} />

        {user.role === 'investor' ? (
          <section className="rounded-3xl border border-white/10 bg-slate-900/70 p-6">
            <p className="text-xs uppercase tracking-[0.24em] text-cyan-300">Рабочая зона инвестора</p>
            <h2 className="mt-2 text-3xl font-bold text-white">Анализ по тикеру</h2>
            <p className="mt-2 text-sm text-slate-300">
              Ты заполняешь только анкету инвестора. Рыночные, фундаментальные и тех-данные подтягиваются автоматически
              через API.
            </p>

            <div className="mt-4 grid gap-2 text-xs text-slate-300 md:grid-cols-3">
              <div className="rounded-xl border border-white/10 bg-slate-950/40 px-3 py-2">1) Тикер + сумма + горизонт</div>
              <div className="rounded-xl border border-white/10 bg-slate-950/40 px-3 py-2">2) Риск-профиль + цель инвестиций</div>
              <div className="rounded-xl border border-white/10 bg-slate-950/40 px-3 py-2">3) Ожидания по доходности и просадке</div>
            </div>

            <div className="mt-5 grid gap-4 md:grid-cols-2">
              <label>
                <span className="mb-1 block text-sm text-slate-300">Куда вложить (тикер)</span>
                <input
                  value={ticker}
                  onChange={(event) => setTicker(event.target.value)}
                  placeholder="AAPL"
                  className="w-full rounded-xl border border-white/15 bg-slate-950/60 px-3 py-2 text-white outline-none ring-cyan-400 transition focus:ring-2"
                />
              </label>

              <label>
                <span className="mb-1 block text-sm text-slate-300">Сумма инвестиций ($)</span>
                <input
                  value={investmentAmount}
                  onChange={(event) => setInvestmentAmount(event.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-slate-950/60 px-3 py-2 text-white outline-none ring-cyan-400 transition focus:ring-2"
                />
              </label>

              <label>
                <span className="mb-1 block text-sm text-slate-300">Горизонт (дней)</span>
                <input
                  value={horizonDays}
                  onChange={(event) => setHorizonDays(event.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-slate-950/60 px-3 py-2 text-white outline-none ring-cyan-400 transition focus:ring-2"
                />
              </label>

              <label>
                <span className="mb-1 block text-sm text-slate-300">Риск-толерантность (1-10)</span>
                <input
                  value={riskTolerance}
                  onChange={(event) => setRiskTolerance(event.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-slate-950/60 px-3 py-2 text-white outline-none ring-cyan-400 transition focus:ring-2"
                />
              </label>

              <label>
                <span className="mb-1 block text-sm text-slate-300">Цель инвестирования</span>
                <select
                  value={goal}
                  onChange={(event) => setGoal(event.target.value as InvestorGoal)}
                  className="w-full rounded-xl border border-white/15 bg-slate-950/60 px-3 py-2 text-white outline-none ring-cyan-400 transition focus:ring-2"
                >
                  <option value="growth">Рост капитала</option>
                  <option value="balanced">Сбалансировано</option>
                  <option value="income">Доход/дивиденды</option>
                  <option value="preservation">Сохранение капитала</option>
                </select>
              </label>

              <label>
                <span className="mb-1 block text-sm text-slate-300">Ожидаемая доходность % (опц.)</span>
                <input
                  value={targetReturnPct}
                  onChange={(event) => setTargetReturnPct(event.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-slate-950/60 px-3 py-2 text-white outline-none ring-cyan-400 transition focus:ring-2"
                />
              </label>

              <label>
                <span className="mb-1 block text-sm text-slate-300">Макс. просадка % (опц.)</span>
                <input
                  value={maxLossPct}
                  onChange={(event) => setMaxLossPct(event.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-slate-950/60 px-3 py-2 text-white outline-none ring-cyan-400 transition focus:ring-2"
                />
              </label>

              <label className="md:col-span-2">
                <span className="mb-1 block text-sm text-slate-300">Что ожидаешь от инвестиции (опц.)</span>
                <textarea
                  rows={3}
                  value={expectationNotes}
                  onChange={(event) => setExpectationNotes(event.target.value)}
                  placeholder="Например: готов держать 1 год, хочу умеренный рост без сильной волатильности"
                  className="w-full rounded-xl border border-white/15 bg-slate-950/60 px-3 py-2 text-white outline-none ring-cyan-400 transition focus:ring-2"
                />
              </label>
            </div>

            <button
              type="button"
              onClick={runInvestorAnalysis}
              disabled={analysisLoading}
              className="mt-6 rounded-xl bg-cyan-500 px-5 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-70"
            >
              {analysisLoading ? 'Загружаем API и анализируем...' : 'Запустить анализ'}
            </button>

            {analysisError ? (
              <p className="mt-4 rounded-xl border border-rose-400/25 bg-rose-400/10 px-4 py-3 text-sm text-rose-200">
                {analysisError}
              </p>
            ) : null}

            {analysisResult ? (
              <div className="mt-5 space-y-4">
                <div className="rounded-2xl border border-cyan-400/25 bg-gradient-to-r from-cyan-500/15 to-sky-500/10 p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-lg border px-3 py-1 text-xs font-semibold ${
                        investorActionUi[analysisResult.action].chipClass
                      }`}
                    >
                      Действие: {investorActionUi[analysisResult.action].label}
                    </span>
                    <span className="rounded-lg border border-white/15 bg-slate-950/50 px-3 py-1 text-xs text-slate-200">
                      Уверенность: {analysisResult.confidence}%
                    </span>
                    <span
                      className={`rounded-lg border px-3 py-1 text-xs ${riskUi[analysisResult.riskLevel].className}`}
                    >
                      Риск: {riskUi[analysisResult.riskLevel].label}
                    </span>
                  </div>
                  <p className="mt-3 text-sm text-cyan-50">{analysisResult.summary}</p>
                  <p className="mt-2 text-xs text-cyan-100/90">{investorActionUi[analysisResult.action].note}</p>
                </div>

                <div className="grid gap-4 lg:grid-cols-2">
                  {analysisResult.marketSnapshot ? (
                    <div className="rounded-2xl border border-white/10 bg-slate-950/45 p-4">
                      <p className="text-sm font-semibold text-white">Подтянутые API-данные</p>
                      <p className="mt-1 text-xs text-slate-400">
                        Данные рынка и компании, на которых строился расчет.
                      </p>
                      <div className="mt-3 grid grid-cols-2 gap-3 text-sm text-slate-200">
                        <div className="rounded-xl border border-white/10 bg-slate-900/50 p-3">
                          <p className="text-xs text-slate-400">Источник</p>
                          <p className="mt-1 font-medium">{analysisResult.marketSnapshot.source}</p>
                        </div>
                        <div className="rounded-xl border border-white/10 bg-slate-900/50 p-3">
                          <p className="text-xs text-slate-400">Компания</p>
                          <p className="mt-1 font-medium">
                            {analysisResult.marketSnapshot.companyName || ticker.toUpperCase()}
                          </p>
                        </div>
                        <div className="rounded-xl border border-white/10 bg-slate-900/50 p-3">
                          <p className="text-xs text-slate-400">Тикер</p>
                          <p className="mt-1 font-medium">
                            {analysisResult.marketSnapshot.resolvedTicker || ticker.toUpperCase()}
                          </p>
                        </div>
                        <div className="rounded-xl border border-white/10 bg-slate-900/50 p-3">
                          <p className="text-xs text-slate-400">Цена актива</p>
                          <p className="mt-1 font-medium">{analysisResult.marketSnapshot.assetLastPrice}</p>
                        </div>
                        <div className="rounded-xl border border-white/10 bg-slate-900/50 p-3">
                          <p className="text-xs text-slate-400">Индекс</p>
                          <p className="mt-1 font-medium">{analysisResult.marketSnapshot.marketLastPrice}</p>
                        </div>
                        <div className="rounded-xl border border-white/10 bg-slate-900/50 p-3">
                          <p className="text-xs text-slate-400">История</p>
                          <p className="mt-1 font-medium">{analysisResult.marketSnapshot.points} точек</p>
                        </div>
                      </div>
                    </div>
                  ) : null}

                  <div className="rounded-2xl border border-white/10 bg-slate-950/45 p-4">
                    <p className="text-sm font-semibold text-white">Оценка прибыли/убытка по сумме</p>
                    <p className="mt-1 text-xs text-slate-400">
                      Денежный прогноз для твоей суммы, чтобы было понятно в долларах, а не только в процентах.
                    </p>
                    {analysisResult.estimatedPnLUsd ? (
                      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
                        <div className="rounded-xl border border-white/10 bg-slate-900/50 p-3">
                          <p className="text-xs text-slate-400">Базовый прогноз</p>
                          <p className="mt-1 text-base font-semibold text-cyan-100">
                            {formatUsd(analysisResult.estimatedPnLUsd.base)}
                          </p>
                        </div>
                        <div className="rounded-xl border border-rose-400/30 bg-rose-500/10 p-3">
                          <p className="text-xs text-rose-200/90">Нижняя граница</p>
                          <p className="mt-1 text-base font-semibold text-rose-100">
                            {formatUsd(analysisResult.estimatedPnLUsd.downside)}
                          </p>
                        </div>
                        <div className="rounded-xl border border-emerald-400/30 bg-emerald-500/10 p-3">
                          <p className="text-xs text-emerald-200/90">Верхняя граница</p>
                          <p className="mt-1 text-base font-semibold text-emerald-100">
                            {formatUsd(analysisResult.estimatedPnLUsd.upside)}
                          </p>
                        </div>
                      </div>
                    ) : (
                      <p className="mt-3 text-sm text-slate-300">Нет данных для денежного прогноза.</p>
                    )}
                  </div>
                </div>

                <div className="grid gap-4 lg:grid-cols-2">
                  <div className="rounded-2xl border border-white/10 bg-slate-950/45 p-4">
                    <p className="text-sm font-semibold text-white">Ключевые сигналы</p>
                    <p className="mt-1 text-xs text-slate-400">Факторы, которые сильнее всего повлияли на решение.</p>
                    <ul className="mt-3 space-y-2 text-sm text-slate-200">
                      {analysisResult.keySignals.map((signal) => (
                        <li key={signal} className="rounded-lg border border-white/10 bg-slate-900/50 px-3 py-2">
                          {signal}
                        </li>
                      ))}
                    </ul>
                  </div>

                  {analysisResult.mlSignals ? (
                    <div className="rounded-2xl border border-white/10 bg-slate-950/45 p-4">
                      <p className="text-sm font-semibold text-white">ML-модели: базовые сигналы</p>
                      <p className="mt-1 text-xs text-slate-400">
                        Логистическая модель, регрессия и паттерн-модель формируют итоговое действие.
                      </p>
                      <div className="mt-3 space-y-3">
                        <div className="rounded-lg border border-white/10 bg-slate-900/50 px-3 py-2 text-sm text-slate-200">
                          <p className="text-xs text-slate-400">Logistic Up Probability</p>
                          <p className="mt-1 font-semibold">{analysisResult.mlSignals.logisticUpProbability}%</p>
                          <p className="mt-1 text-xs text-slate-400">Вероятность роста в модели направления движения.</p>
                        </div>
                        <div className="rounded-lg border border-white/10 bg-slate-900/50 px-3 py-2 text-sm text-slate-200">
                          <p className="text-xs text-slate-400">Regression Expected Return</p>
                          <p className="mt-1 font-semibold">{analysisResult.mlSignals.regressionExpectedReturn}%</p>
                          <p className="mt-1 text-xs text-slate-400">Ожидаемая доходность по регрессионной модели.</p>
                        </div>
                        <div className="rounded-lg border border-white/10 bg-slate-900/50 px-3 py-2 text-sm text-slate-200">
                          <p className="text-xs text-slate-400">Pattern Confidence</p>
                          <p className="mt-1 font-semibold">{analysisResult.mlSignals.patternConfidence}%</p>
                          <p className="mt-1 text-xs text-slate-400">Насколько устойчив текущий технический паттерн.</p>
                        </div>
                      </div>
                    </div>
                  ) : null}
                </div>

                {analysisResult.mlMetrics ? (
                  <div className="rounded-2xl border border-white/10 bg-slate-950/45 p-4 text-sm text-slate-200">
                    <p className="font-semibold text-white">ML-метрики качества (3)</p>
                    <p className="mt-1 text-xs text-slate-400">
                      Эти метрики показывают качество модели на исторических данных.
                    </p>
                    <div className="mt-3 overflow-x-auto">
                      <table className="w-full min-w-[560px] text-left text-xs text-slate-300">
                        <thead>
                          <tr className="border-b border-white/10 text-slate-200">
                            <th className="pb-2 pr-3">Метрика</th>
                            <th className="pb-2 pr-3">Значение</th>
                            <th className="pb-2 pr-3">Визуализация</th>
                            <th className="pb-2">Интерпретация</th>
                          </tr>
                        </thead>
                        <tbody>
                          <tr className="border-b border-white/5">
                            <td className="py-2 pr-3">Directional Accuracy</td>
                            <td className="py-2 pr-3">{analysisResult.mlMetrics.directionalAccuracyPct}%</td>
                            <td className="py-2 pr-3">
                              <div className="h-2 rounded-full bg-slate-800">
                                <div
                                  className="h-2 rounded-full bg-cyan-400"
                                  style={{ width: metricBarWidth(analysisResult.mlMetrics.directionalAccuracyPct) }}
                                />
                              </div>
                            </td>
                            <td className="py-2">Чем выше, тем точнее направление движения цены.</td>
                          </tr>
                          <tr className="border-b border-white/5">
                            <td className="py-2 pr-3">Up Precision</td>
                            <td className="py-2 pr-3">{analysisResult.mlMetrics.upPrecisionPct}%</td>
                            <td className="py-2 pr-3">
                              <div className="h-2 rounded-full bg-slate-800">
                                <div
                                  className="h-2 rounded-full bg-emerald-400"
                                  style={{ width: metricBarWidth(analysisResult.mlMetrics.upPrecisionPct) }}
                                />
                              </div>
                            </td>
                            <td className="py-2">Качество именно сигналов «рост».</td>
                          </tr>
                          <tr>
                            <td className="py-2 pr-3">Regression MAE</td>
                            <td className="py-2 pr-3">{analysisResult.mlMetrics.regressionMaePct}%</td>
                            <td className="py-2 pr-3">
                              <div className="h-2 rounded-full bg-slate-800">
                                <div
                                  className="h-2 rounded-full bg-amber-400"
                                  style={{ width: metricBarWidth(analysisResult.mlMetrics.regressionMaePct, true) }}
                                />
                              </div>
                            </td>
                            <td className="py-2">Средняя ошибка прогноза доходности (меньше — лучше).</td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </div>
                ) : null}

                {analysisResult.plan === 'pro' && analysisResult.modelScores ? (
                  <div className="rounded-2xl border border-emerald-400/30 bg-emerald-500/10 p-4 text-emerald-100">
                    <p className="font-semibold text-white">Pro-модели и сценарии</p>
                    <p className="mt-1 text-xs text-emerald-100/80">
                      Ниже детальный breakdown: внутренние скоры моделей, диапазоны и сценарии в процентах и в деньгах.
                    </p>

                    <div className="mt-4 grid gap-4 lg:grid-cols-2">
                      <div className="rounded-xl border border-white/10 bg-slate-950/45 p-3">
                        <p className="text-sm font-semibold text-white">График качества Pro-моделей</p>
                        <p className="mt-1 text-xs text-slate-400">
                          Чем выше Trend/Fundamentals/Sentiment, тем сильнее поддержка сценария роста.
                        </p>
                        {[
                          {
                            label: 'Trend',
                            value: analysisResult.modelScores.trend,
                            color: 'bg-cyan-400',
                            hint: 'Сила текущего ценового тренда.'
                          },
                          {
                            label: 'Fundamentals',
                            value: analysisResult.modelScores.fundamentals,
                            color: 'bg-violet-400',
                            hint: 'Фундаментальная устойчивость актива.'
                          },
                          {
                            label: 'Sentiment',
                            value: analysisResult.modelScores.sentiment,
                            color: 'bg-indigo-400',
                            hint: 'Новостной и рыночный сентимент.'
                          },
                          {
                            label: 'Risk',
                            value: analysisResult.modelScores.risk,
                            color: 'bg-rose-400',
                            hint: 'Риск-скор: выше = выше риск.'
                          }
                        ].map((item) => (
                          <div key={item.label} className="mt-3">
                            <div className="flex items-center justify-between text-xs text-slate-200">
                              <span>{item.label}</span>
                              <span>{item.value}%</span>
                            </div>
                            <div className="mt-1 h-2 rounded-full bg-slate-800">
                              <div className={`h-2 rounded-full ${item.color}`} style={{ width: scoreBarWidth(item.value) }} />
                            </div>
                            <p className="mt-1 text-[11px] text-slate-400">{item.hint}</p>
                          </div>
                        ))}
                      </div>

                      <div className="rounded-xl border border-white/10 bg-slate-950/45 p-3">
                        <p className="text-sm font-semibold text-white">Сценарии доходности и суммы</p>
                        <p className="mt-1 text-xs text-slate-400">
                          Сравнение Bull/Base/Bear по процентам и деньгам для твоей суммы.
                        </p>
                        {analysisResult.expectedRangePct ? (
                          <div className="mt-3 rounded-lg border border-white/10 bg-slate-900/50 px-3 py-2 text-sm text-slate-200">
                            Диапазон: {analysisResult.expectedRangePct.downside}% ... {analysisResult.expectedRangePct.upside}%
                          </div>
                        ) : null}
                        {analysisResult.scenarios ? (
                          <div className="mt-3 space-y-2">
                            {[
                              {
                                label: 'Bull',
                                pct: analysisResult.scenarios.bull,
                                money: analysisResult.scenarioPnLUsd?.bull
                              },
                              {
                                label: 'Base',
                                pct: analysisResult.scenarios.base,
                                money: analysisResult.scenarioPnLUsd?.base
                              },
                              {
                                label: 'Bear',
                                pct: analysisResult.scenarios.bear,
                                money: analysisResult.scenarioPnLUsd?.bear
                              }
                            ].map((item) => (
                              <div key={item.label} className="rounded-lg border border-white/10 bg-slate-900/50 px-3 py-2">
                                <div className="flex items-center justify-between text-sm text-slate-100">
                                  <span>{item.label}</span>
                                  <span>
                                    {formatPct(item.pct)} {item.money !== undefined ? `· ${formatUsd(item.money)}` : ''}
                                  </span>
                                </div>
                                <div className="mt-1 h-2 rounded-full bg-slate-800">
                                  <div
                                    className={`h-2 rounded-full ${item.pct >= 0 ? 'bg-emerald-400' : 'bg-rose-400'}`}
                                    style={{ width: `${clamp(Math.abs(item.pct) * 4, 8, 100)}%` }}
                                  />
                                </div>
                              </div>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    </div>

                    <div className="mt-4 grid gap-3 md:grid-cols-2">
                      <div className="rounded-xl border border-white/10 bg-slate-950/45 p-3 text-sm text-slate-200">
                        <p className="text-xs text-slate-400">Entry plan</p>
                        <p className="mt-1">{analysisResult.entryPlan || 'Нет сигнала для входа.'}</p>
                      </div>
                      <div className="rounded-xl border border-white/10 bg-slate-950/45 p-3 text-sm text-slate-200">
                        <p className="text-xs text-slate-400">Exit plan</p>
                        <p className="mt-1">{analysisResult.exitPlan || 'Нет сигнала для выхода.'}</p>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-xl border border-white/10 bg-slate-950/40 p-4 text-sm text-slate-300">
                    Для полного breakdown модели, диапазона и сценариев активируй Pro-план.
                  </div>
                )}

                {analysisResult.impactNews ? (
                  <div className="grid gap-3 md:grid-cols-2">
                    <div className="rounded-xl border border-white/10 bg-slate-950/40 p-4 text-sm text-slate-200">
                      <p className="font-semibold text-white">Новости мировой экономики</p>
                      <p className="mt-1 text-xs text-slate-400">Макро-фон, который может изменить риск/доходность.</p>
                      <ul className="mt-2 space-y-2">
                        {analysisResult.impactNews.macro.map((news) => (
                          <li key={news.url} className="rounded-lg border border-white/10 bg-slate-900/40 p-2">
                            <a
                              href={news.url}
                              target="_blank"
                              rel="noreferrer"
                              className="text-cyan-200 hover:text-cyan-100 hover:underline"
                            >
                              {news.title}
                            </a>
                            <p className="mt-1 text-xs text-slate-400">
                              {news.source} · {new Date(news.publishedAt).toLocaleDateString()} · impact: {news.impact}
                            </p>
                          </li>
                        ))}
                        {analysisResult.impactNews.macro.length === 0 ? (
                          <li className="text-xs text-slate-400">Сейчас нет доступных макро-новостей.</li>
                        ) : null}
                      </ul>
                    </div>

                    <div className="rounded-xl border border-white/10 bg-slate-950/40 p-4 text-sm text-slate-200">
                      <p className="font-semibold text-white">Геополитика и конфликты</p>
                      <p className="mt-1 text-xs text-slate-400">События, которые могут резко поднять волатильность.</p>
                      <ul className="mt-2 space-y-2">
                        {analysisResult.impactNews.geopolitics.map((news) => (
                          <li key={news.url} className="rounded-lg border border-white/10 bg-slate-900/40 p-2">
                            <a
                              href={news.url}
                              target="_blank"
                              rel="noreferrer"
                              className="text-cyan-200 hover:text-cyan-100 hover:underline"
                            >
                              {news.title}
                            </a>
                            <p className="mt-1 text-xs text-slate-400">
                              {news.source} · {new Date(news.publishedAt).toLocaleDateString()} · impact: {news.impact}
                            </p>
                          </li>
                        ))}
                        {analysisResult.impactNews.geopolitics.length === 0 ? (
                          <li className="text-xs text-slate-400">Сейчас нет доступных геополитических новостей.</li>
                        ) : null}
                      </ul>
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}
          </section>
        ) : (
          <section className="rounded-3xl border border-white/10 bg-slate-900/70 p-6">
            <p className="text-xs uppercase tracking-[0.24em] text-cyan-300">Рабочая зона компании</p>
            <h2 className="mt-2 text-3xl font-bold text-white">ML-анализ компании из Excel</h2>
            <p className="mt-2 text-sm text-slate-300">
              Загрузи Excel/CSV с финансовой динамикой — платформа сама рассчитает метрики и готовность к привлечению
              инвесторов.
            </p>

            <div className="mt-4 grid gap-2 text-xs text-slate-300 md:grid-cols-3">
              <div className="rounded-xl border border-white/10 bg-slate-950/40 px-3 py-2">
                1) Анкета: компания, индустрия, цель раунда
              </div>
              <div className="rounded-xl border border-white/10 bg-slate-950/40 px-3 py-2">
                2) Файл: .xlsx / .xls / .csv (1 лист)
              </div>
              <div className="rounded-xl border border-white/10 bg-slate-950/40 px-3 py-2">
                3) Минимум 4 строки по периодам
              </div>
            </div>

            <div className="mt-5 grid gap-4 md:grid-cols-2">
              <label>
                <span className="mb-1 block text-sm text-slate-300">Название компании</span>
                <input
                  value={companyName}
                  onChange={(event) => setCompanyName(event.target.value)}
                  placeholder="VisionAI Labs"
                  className="w-full rounded-xl border border-white/15 bg-slate-950/60 px-3 py-2 text-white outline-none ring-cyan-400 transition focus:ring-2"
                />
              </label>
              <label>
                <span className="mb-1 block text-sm text-slate-300">Индустрия</span>
                <input
                  value={industry}
                  onChange={(event) => setIndustry(event.target.value)}
                  placeholder="SaaS / AI / Fintech / Retail"
                  className="w-full rounded-xl border border-white/15 bg-slate-950/60 px-3 py-2 text-white outline-none ring-cyan-400 transition focus:ring-2"
                />
              </label>
              <label>
                <span className="mb-1 block text-sm text-slate-300">Цель раунда</span>
                <input
                  value={roundGoal}
                  onChange={(event) => setRoundGoal(event.target.value)}
                  placeholder="Масштабирование продаж и выход на рынок US/EU"
                  className="w-full rounded-xl border border-white/15 bg-slate-950/60 px-3 py-2 text-white outline-none ring-cyan-400 transition focus:ring-2"
                />
              </label>
              <label>
                <span className="mb-1 block text-sm text-slate-300">Необходимое финансирование ($)</span>
                <input
                  value={fundingTarget}
                  onChange={(event) => setFundingTarget(event.target.value)}
                  placeholder="1000000"
                  className="w-full rounded-xl border border-white/15 bg-slate-950/60 px-3 py-2 text-white outline-none ring-cyan-400 transition focus:ring-2"
                />
              </label>
              <label>
                <span className="mb-1 block text-sm text-slate-300">Срок достижения KPI (месяцы)</span>
                <input
                  value={timelineMonths}
                  onChange={(event) => setTimelineMonths(event.target.value)}
                  placeholder="12"
                  className="w-full rounded-xl border border-white/15 bg-slate-950/60 px-3 py-2 text-white outline-none ring-cyan-400 transition focus:ring-2"
                />
              </label>
              <label className="md:col-span-2">
                <span className="mb-1 block text-sm text-slate-300">Ключевые риски (опц.)</span>
                <textarea
                  value={risks}
                  onChange={(event) => setRisks(event.target.value)}
                  rows={3}
                  placeholder="Регуляторные, операционные, рыночные риски"
                  className="w-full rounded-xl border border-white/15 bg-slate-950/60 px-3 py-2 text-white outline-none ring-cyan-400 transition focus:ring-2"
                />
              </label>
            </div>

            <div className="mt-4 rounded-xl border border-white/10 bg-slate-950/40 p-4">
              <div className="flex flex-wrap items-center gap-3">
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  onChange={onCompanyFileChange}
                  className="text-sm text-slate-300 file:mr-3 file:rounded-lg file:border-0 file:bg-cyan-500 file:px-3 file:py-1.5 file:font-semibold file:text-slate-950 hover:file:bg-cyan-400"
                />
                <button
                  type="button"
                  onClick={downloadCompanyTemplate}
                  className="rounded-lg border border-white/20 px-3 py-1.5 text-xs text-white hover:border-white/40"
                >
                  Скачать шаблон CSV
                </button>
              </div>
              <p className="mt-2 text-xs text-slate-400">
                Обязательные колонки: <b>period, revenue, ebitda, netIncome, cashFlow, debt, equity</b>. Опционально:
                activeUsers, burnRate.
              </p>
              {companyFileName ? (
                <p className="mt-2 text-xs text-cyan-200">
                  Файл: {companyFileName} · распознано строк: {companyMetrics.length}
                </p>
              ) : null}
            </div>

            {companyMetrics.length > 0 ? (
              <div className="mt-3 overflow-hidden rounded-xl border border-white/10">
                <table className="w-full text-left text-xs text-slate-300">
                  <thead className="bg-slate-900/70 text-slate-200">
                    <tr>
                      <th className="px-3 py-2">Period</th>
                      <th className="px-3 py-2">Revenue</th>
                      <th className="px-3 py-2">EBITDA</th>
                      <th className="px-3 py-2">Net Income</th>
                      <th className="px-3 py-2">Cash Flow</th>
                    </tr>
                  </thead>
                  <tbody>
                    {companyMetrics.slice(0, 5).map((row) => (
                      <tr key={row.period} className="border-t border-white/10 bg-slate-950/40">
                        <td className="px-3 py-2">{row.period}</td>
                        <td className="px-3 py-2">{row.revenue}</td>
                        <td className="px-3 py-2">{row.ebitda}</td>
                        <td className="px-3 py-2">{row.netIncome}</td>
                        <td className="px-3 py-2">{row.cashFlow}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}

            <button
              type="button"
              onClick={runCompanyAnalysis}
              disabled={companyAnalysisLoading}
              className="mt-6 rounded-xl bg-cyan-500 px-5 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-70"
            >
              {companyAnalysisLoading ? 'Анализируем...' : 'Запустить ML-анализ компании'}
            </button>

            {companyAnalysisError ? (
              <p className="mt-4 rounded-xl border border-rose-400/25 bg-rose-400/10 px-4 py-3 text-sm text-rose-200">
                {companyAnalysisError}
              </p>
            ) : null}

            {companyAnalysisResult ? (
              <div className="mt-5 space-y-4">
                <div className="rounded-2xl border border-cyan-400/25 bg-gradient-to-r from-cyan-500/15 to-sky-500/10 p-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`rounded-lg border px-3 py-1 text-xs font-semibold ${
                        companyReadinessUi[companyAnalysisResult.readiness].chipClass
                      }`}
                    >
                      Readiness: {companyReadinessUi[companyAnalysisResult.readiness].label}
                    </span>
                    <span className="rounded-lg border border-white/15 bg-slate-950/50 px-3 py-1 text-xs text-slate-200">
                      Уверенность: {companyAnalysisResult.confidence}%
                    </span>
                    {companyAnalysisResult.score !== undefined ? (
                      <span className="rounded-lg border border-white/15 bg-slate-950/50 px-3 py-1 text-xs text-slate-200">
                        Score: {companyAnalysisResult.score}
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-3 text-sm text-cyan-50">{companyAnalysisResult.summary}</p>
                  <p className="mt-2 text-xs text-cyan-100/90">
                    {companyReadinessUi[companyAnalysisResult.readiness].note}
                  </p>
                  <p className="mt-2 text-sm text-cyan-100">{companyAnalysisResult.recommendation}</p>
                </div>

                <div className="grid gap-4 lg:grid-cols-2">
                  <div className="rounded-2xl border border-white/10 bg-slate-950/45 p-4">
                    <p className="text-sm font-semibold text-white">Профиль компании</p>
                    <p className="mt-1 text-xs text-slate-400">Исходные данные анкеты, которые использовались в анализе.</p>
                    <div className="mt-3 grid grid-cols-2 gap-3 text-sm text-slate-200">
                      <div className="rounded-xl border border-white/10 bg-slate-900/50 p-3">
                        <p className="text-xs text-slate-400">Компания</p>
                        <p className="mt-1 font-medium">{companyName || '—'}</p>
                      </div>
                      <div className="rounded-xl border border-white/10 bg-slate-900/50 p-3">
                        <p className="text-xs text-slate-400">Индустрия</p>
                        <p className="mt-1 font-medium">{industry || '—'}</p>
                      </div>
                      <div className="rounded-xl border border-white/10 bg-slate-900/50 p-3">
                        <p className="text-xs text-slate-400">Цель раунда</p>
                        <p className="mt-1 font-medium">{roundGoal || '—'}</p>
                      </div>
                      <div className="rounded-xl border border-white/10 bg-slate-900/50 p-3">
                        <p className="text-xs text-slate-400">Funding target</p>
                        <p className="mt-1 font-medium">
                          {Number.isFinite(Number(fundingTarget))
                            ? `$${Number(fundingTarget).toLocaleString('en-US')}`
                            : '—'}
                        </p>
                      </div>
                      <div className="rounded-xl border border-white/10 bg-slate-900/50 p-3">
                        <p className="text-xs text-slate-400">Timeline</p>
                        <p className="mt-1 font-medium">{timelineMonths || '—'} мес.</p>
                      </div>
                      <div className="rounded-xl border border-white/10 bg-slate-900/50 p-3">
                        <p className="text-xs text-slate-400">Строк в файле</p>
                        <p className="mt-1 font-medium">{companyMetrics.length}</p>
                      </div>
                    </div>
                  </div>

                  <div className="rounded-2xl border border-white/10 bg-slate-950/45 p-4">
                    <p className="text-sm font-semibold text-white">Ключевые сигналы</p>
                    <p className="mt-1 text-xs text-slate-400">
                      Главные факторы, которые повлияли на готовность компании к инвестициям.
                    </p>
                    <ul className="mt-3 space-y-2 text-sm text-slate-200">
                      {companyAnalysisResult.keySignals.map((signal) => (
                        <li key={signal} className="rounded-lg border border-white/10 bg-slate-900/50 px-3 py-2">
                          {signal}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                {companyAnalysisResult.mlMetrics ? (
                  <div className="rounded-2xl border border-white/10 bg-slate-950/45 p-4 text-sm text-slate-200">
                    <p className="font-semibold text-white">ML-метрики качества (3)</p>
                    <p className="mt-1 text-xs text-slate-400">
                      Эти показатели отражают надежность прогноза по финансовой динамике.
                    </p>
                    <div className="mt-3 overflow-x-auto">
                      <table className="w-full min-w-[560px] text-left text-xs text-slate-300">
                        <thead>
                          <tr className="border-b border-white/10 text-slate-200">
                            <th className="pb-2 pr-3">Метрика</th>
                            <th className="pb-2 pr-3">Значение</th>
                            <th className="pb-2 pr-3">Визуализация</th>
                            <th className="pb-2">Интерпретация</th>
                          </tr>
                        </thead>
                        <tbody>
                          <tr className="border-b border-white/5">
                            <td className="py-2 pr-3">Revenue Trend R²</td>
                            <td className="py-2 pr-3">{companyAnalysisResult.mlMetrics.revenueTrendR2Pct}%</td>
                            <td className="py-2 pr-3">
                              <div className="h-2 rounded-full bg-slate-800">
                                <div
                                  className="h-2 rounded-full bg-cyan-400"
                                  style={{ width: metricBarWidth(companyAnalysisResult.mlMetrics.revenueTrendR2Pct) }}
                                />
                              </div>
                            </td>
                            <td className="py-2">Насколько хорошо тренд выручки объясняется моделью.</td>
                          </tr>
                          <tr className="border-b border-white/5">
                            <td className="py-2 pr-3">Forecast MAE</td>
                            <td className="py-2 pr-3">{companyAnalysisResult.mlMetrics.forecastMaePct}%</td>
                            <td className="py-2 pr-3">
                              <div className="h-2 rounded-full bg-slate-800">
                                <div
                                  className="h-2 rounded-full bg-amber-400"
                                  style={{ width: metricBarWidth(companyAnalysisResult.mlMetrics.forecastMaePct, true) }}
                                />
                              </div>
                            </td>
                            <td className="py-2">Средняя ошибка прогноза выручки (меньше — лучше).</td>
                          </tr>
                          <tr>
                            <td className="py-2 pr-3">Margin Stability</td>
                            <td className="py-2 pr-3">{companyAnalysisResult.mlMetrics.marginStabilityPct}%</td>
                            <td className="py-2 pr-3">
                              <div className="h-2 rounded-full bg-slate-800">
                                <div
                                  className="h-2 rounded-full bg-emerald-400"
                                  style={{ width: metricBarWidth(companyAnalysisResult.mlMetrics.marginStabilityPct) }}
                                />
                              </div>
                            </td>
                            <td className="py-2">Стабильность операционной маржи по периодам.</td>
                          </tr>
                        </tbody>
                      </table>
                    </div>
                  </div>
                ) : null}

                {companyAnalysisResult.plan === 'pro' && companyAnalysisResult.benchmarks ? (
                  <div className="rounded-2xl border border-emerald-400/30 bg-emerald-500/10 p-4 text-emerald-100">
                    <p className="font-semibold text-white">Pro-детализация компании</p>
                    <p className="mt-1 text-xs text-emerald-100/80">
                      Бенчмарки и сценарии для подготовки к встрече с инвесторами.
                    </p>

                    <div className="mt-4 grid gap-4 lg:grid-cols-2">
                      <div className="rounded-xl border border-white/10 bg-slate-950/45 p-3">
                        <p className="text-sm font-semibold text-white">График бизнес-метрик</p>
                        <p className="mt-1 text-xs text-slate-400">
                          Визуальный срез: рост, маржа, кэш и долговая нагрузка.
                        </p>
                        {[
                          {
                            label: 'Revenue Growth',
                            value: companyAnalysisResult.benchmarks.revenueGrowthPct,
                            color: 'bg-cyan-400'
                          },
                          {
                            label: 'EBITDA Margin',
                            value: companyAnalysisResult.benchmarks.ebitdaMarginPct,
                            color: 'bg-violet-400'
                          },
                          {
                            label: 'Net Margin',
                            value: companyAnalysisResult.benchmarks.netMarginPct,
                            color: 'bg-indigo-400'
                          },
                          {
                            label: 'Cash Flow Margin',
                            value: companyAnalysisResult.benchmarks.cashFlowMarginPct,
                            color: 'bg-emerald-400'
                          }
                        ].map((item) => (
                          <div key={item.label} className="mt-3">
                            <div className="flex items-center justify-between text-xs text-slate-200">
                              <span>{item.label}</span>
                              <span>{formatPct(item.value)}</span>
                            </div>
                            <div className="mt-1 h-2 rounded-full bg-slate-800">
                              <div
                                className={`h-2 rounded-full ${item.color}`}
                                style={{ width: `${clamp(Math.abs(item.value) * 2.5, 8, 100)}%` }}
                              />
                            </div>
                          </div>
                        ))}
                        <div className="mt-3 rounded-lg border border-white/10 bg-slate-900/50 px-3 py-2 text-xs text-slate-300">
                          Debt/Equity: {companyAnalysisResult.benchmarks.debtToEquity} · Runway:{' '}
                          {companyAnalysisResult.benchmarks.runwayMonths} мес.
                        </div>
                      </div>

                      <div className="rounded-xl border border-white/10 bg-slate-950/45 p-3">
                        <p className="text-sm font-semibold text-white">Сценарии и valuation</p>
                        <p className="mt-1 text-xs text-slate-400">
                          Показывает диапазон оценки и возможные сценарии развития.
                        </p>
                        {companyAnalysisResult.valuationRangeUsd ? (
                          <div className="mt-3 rounded-lg border border-white/10 bg-slate-900/50 px-3 py-2 text-sm text-slate-200">
                            Valuation range: ${companyAnalysisResult.valuationRangeUsd.low.toLocaleString('en-US')} — $
                            {companyAnalysisResult.valuationRangeUsd.high.toLocaleString('en-US')}
                          </div>
                        ) : null}
                        {companyAnalysisResult.scenarios ? (
                          <div className="mt-3 space-y-2">
                            {[
                              { label: 'Best', value: companyAnalysisResult.scenarios.best },
                              { label: 'Base', value: companyAnalysisResult.scenarios.base },
                              { label: 'Stress', value: companyAnalysisResult.scenarios.stress }
                            ].map((item) => (
                              <div key={item.label} className="rounded-lg border border-white/10 bg-slate-900/50 px-3 py-2">
                                <div className="flex items-center justify-between text-sm text-slate-100">
                                  <span>{item.label}</span>
                                  <span>{formatPct(item.value)}</span>
                                </div>
                                <div className="mt-1 h-2 rounded-full bg-slate-800">
                                  <div
                                    className={`h-2 rounded-full ${item.value >= 0 ? 'bg-emerald-400' : 'bg-rose-400'}`}
                                    style={{ width: `${clamp(Math.abs(item.value) * 4, 8, 100)}%` }}
                                  />
                                </div>
                              </div>
                            ))}
                          </div>
                        ) : null}
                      </div>
                    </div>

                    {companyAnalysisResult.actionPlan?.length ? (
                      <div className="mt-4 rounded-xl border border-white/10 bg-slate-950/45 p-3">
                        <p className="text-sm font-semibold text-white">Action plan</p>
                        <ul className="mt-2 space-y-2 text-sm text-slate-200">
                          {companyAnalysisResult.actionPlan.map((item) => (
                            <li key={item} className="rounded-lg border border-white/10 bg-slate-900/50 px-3 py-2">
                              {item}
                            </li>
                          ))}
                        </ul>
                      </div>
                    ) : null}
                  </div>
                ) : (
                  <div className="mt-4 rounded-xl border border-white/10 bg-slate-950/40 p-4 text-sm text-slate-300">
                    Pro-функции заблокированы: детальные бенчмарки, valuation range и action plan.
                    <button
                      type="button"
                      onClick={() => navigate('/dashboard')}
                      className="ml-3 rounded-lg border border-white/20 px-3 py-1 text-xs text-white hover:border-white/40"
                    >
                      Перейти к покупке
                    </button>
                  </div>
                )}

                {companyAnalysisResult.impactNews ? (
                  <div className="grid gap-3 md:grid-cols-2">
                    <div className="rounded-xl border border-white/10 bg-slate-950/40 p-4 text-sm text-slate-200">
                      <p className="font-semibold text-white">Новости экономики по индустрии: {industry || '—'}</p>
                      <p className="mt-1 text-xs text-slate-400">Макро-факторы для выбранной индустрии компании.</p>
                      <ul className="mt-2 space-y-2">
                        {companyAnalysisResult.impactNews.macro.map((news) => (
                          <li key={news.url} className="rounded-lg border border-white/10 bg-slate-900/40 p-2">
                            <a
                              href={news.url}
                              target="_blank"
                              rel="noreferrer"
                              className="text-cyan-200 hover:text-cyan-100 hover:underline"
                            >
                              {news.title}
                            </a>
                            <p className="mt-1 text-xs text-slate-400">
                              {news.source} · {new Date(news.publishedAt).toLocaleDateString()} · impact: {news.impact}
                            </p>
                          </li>
                        ))}
                        {companyAnalysisResult.impactNews.macro.length === 0 ? (
                          <li className="text-xs text-slate-400">Сейчас нет доступных отраслевых макро-новостей.</li>
                        ) : null}
                      </ul>
                    </div>

                    <div className="rounded-xl border border-white/10 bg-slate-950/40 p-4 text-sm text-slate-200">
                      <p className="font-semibold text-white">Геополитика и конфликты для индустрии: {industry || '—'}</p>
                      <p className="mt-1 text-xs text-slate-400">События, которые могут повлиять на раунд и оценку.</p>
                      <ul className="mt-2 space-y-2">
                        {companyAnalysisResult.impactNews.geopolitics.map((news) => (
                          <li key={news.url} className="rounded-lg border border-white/10 bg-slate-900/40 p-2">
                            <a
                              href={news.url}
                              target="_blank"
                              rel="noreferrer"
                              className="text-cyan-200 hover:text-cyan-100 hover:underline"
                            >
                              {news.title}
                            </a>
                            <p className="mt-1 text-xs text-slate-400">
                              {news.source} · {new Date(news.publishedAt).toLocaleDateString()} · impact: {news.impact}
                            </p>
                          </li>
                        ))}
                        {companyAnalysisResult.impactNews.geopolitics.length === 0 ? (
                          <li className="text-xs text-slate-400">Сейчас нет доступных геополитических новостей.</li>
                        ) : null}
                      </ul>
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}
          </section>
        )}

      </div>

      <button
        type="button"
        onClick={() => setIsAiChatOpen((prev) => !prev)}
        className="fixed bottom-5 right-5 z-40 rounded-xl border border-cyan-300/30 bg-cyan-500 px-4 py-2.5 text-sm font-semibold text-slate-950 shadow-xl shadow-cyan-900/40 transition hover:bg-cyan-400"
      >
        {isAiChatOpen ? 'Скрыть AI-чат' : 'Открыть AI-чат'}
      </button>

      <div
        className={`fixed right-4 top-20 z-40 w-[min(30rem,calc(100vw-2rem))] transition-all duration-300 ${
          isAiChatOpen ? 'translate-x-0 opacity-100' : 'pointer-events-none translate-x-[110%] opacity-0'
        }`}
      >
        <div className="max-h-[calc(100vh-7rem)] overflow-y-auto rounded-2xl border border-white/10 bg-slate-950/95 shadow-2xl shadow-slate-950/70">
          <AiChatPanel token={token} role={user.role} plan={user.plan} analysisContext={analysisContext} />
        </div>
      </div>
    </div>
  );
};

export default DashboardWorkspacePage;

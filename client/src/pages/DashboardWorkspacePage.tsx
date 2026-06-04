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
const compactUsdFormatter = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
  notation: 'compact',
  maximumFractionDigits: 1
});
const formatCompactUsd = (value: number) => {
  const amount = compactUsdFormatter.format(Math.abs(value));
  if (value > 0) {
    return `+${amount}`;
  }
  if (value < 0) {
    return `-${amount}`;
  }
  return amount;
};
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

type ProModelScoreChartItem = {
  label: string;
  shortLabel: string;
  value: number;
  color: string;
};

type ScenarioOutcomeChartItem = {
  label: string;
  pct: number;
  money?: number;
};

type BusinessMetricChartItem = {
  label: string;
  shortLabel: string;
  value: number;
  color: string;
};

type CompanyScenarioChartItem = {
  label: string;
  value: number;
};

type InvestorAnalysisFormSnapshot = {
  ticker: string;
  investmentAmount: string;
  horizonDays: string;
  riskTolerance: string;
  goal: InvestorGoal;
  targetReturnPct: string;
  maxLossPct: string;
  expectationNotes: string;
};

type CompanyAnalysisFormSnapshot = {
  companyName: string;
  industry: string;
  fundingTarget: string;
  timelineMonths: string;
  roundGoal: string;
  risks: string;
};

const ProModelScoreChart = ({ items }: { items: ProModelScoreChartItem[] }) => {
  const baselineY = 136;
  const maxBarHeight = 96;
  const chartPoints = items
    .map((item, index) => {
      const x = 54 + index * 75 + 18;
      const y = baselineY - (clamp(item.value, 0, 100) / 100) * maxBarHeight;
      return `${x},${y}`;
    })
    .join(' ');

  return (
    <div className="mt-3 rounded-xl border border-white/10 bg-slate-900/50 px-3 py-3">
      <div className="mb-2 flex items-center justify-between gap-3 text-[11px] text-slate-400">
        <span>Скоры моделей</span>
        <span>0-100%</span>
      </div>
      <svg viewBox="0 0 340 170" role="img" aria-label="График качества Pro-моделей" className="h-44 w-full">
        {[0, 50, 100].map((tick) => {
          const y = baselineY - (tick / 100) * maxBarHeight;
          return (
            <g key={tick}>
              <line x1="34" x2="320" y1={y} y2={y} stroke="#334155" strokeDasharray={tick === 0 ? '0' : '4 4'} />
              <text x="8" y={y + 4} fill="#94a3b8" fontSize="10">
                {tick}
              </text>
            </g>
          );
        })}
        {items.map((item, index) => {
          const barHeight = (clamp(item.value, 0, 100) / 100) * maxBarHeight;
          const x = 54 + index * 75;
          const y = baselineY - barHeight;
          return (
            <g key={item.label}>
              <rect x={x} y={y} width="36" height={barHeight} rx="7" fill={item.color} opacity="0.9" />
              <text x={x + 18} y={y - 8} textAnchor="middle" fill="#e2e8f0" fontSize="11" fontWeight="700">
                {item.value}%
              </text>
              <text x={x + 18} y="158" textAnchor="middle" fill="#cbd5e1" fontSize="10" fontWeight="600">
                {item.shortLabel}
              </text>
            </g>
          );
        })}
        <polyline points={chartPoints} fill="none" stroke="#e2e8f0" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        {items.map((item, index) => {
          const cx = 54 + index * 75 + 18;
          const cy = baselineY - (clamp(item.value, 0, 100) / 100) * maxBarHeight;
          return <circle key={`point-${item.label}`} cx={cx} cy={cy} r="4" fill="#020617" stroke={item.color} strokeWidth="2.5" />;
        })}
      </svg>
    </div>
  );
};

const ScenarioOutcomeChart = ({ items }: { items: ScenarioOutcomeChartItem[] }) => {
  const zeroY = 84;
  const maxBarHeight = 52;
  const maxPctAbs = Math.max(1, ...items.map((item) => Math.abs(item.pct)));
  const moneyValues = items.flatMap((item) => (item.money === undefined ? [] : [item.money]));
  const maxMoneyAbs = Math.max(1, ...moneyValues.map((value) => Math.abs(value)));

  const renderBars = (mode: 'pct' | 'money') => {
    const maxAbs = mode === 'pct' ? maxPctAbs : maxMoneyAbs;
    return items.map((item, index) => {
      const value = mode === 'pct' ? item.pct : item.money;
      if (value === undefined) {
        return null;
      }
      const height = (Math.abs(value) / maxAbs) * maxBarHeight;
      const x = 58 + index * 80;
      const y = value >= 0 ? zeroY - height : zeroY;
      const fill = value >= 0 ? '#34d399' : '#fb7185';
      const label = mode === 'pct' ? formatPct(value) : formatCompactUsd(value);

      return (
        <g key={`${mode}-${item.label}`}>
          <rect x={x} y={y} width="42" height={Math.max(height, 3)} rx="7" fill={fill} opacity="0.92" />
          <text
            x={x + 21}
            y={value >= 0 ? y - 7 : y + height + 15}
            textAnchor="middle"
            fill="#e2e8f0"
            fontSize="10"
            fontWeight="700"
          >
            {label}
          </text>
          <text x={x + 21} y="176" textAnchor="middle" fill="#cbd5e1" fontSize="11" fontWeight="700">
            {item.label}
          </text>
        </g>
      );
    });
  };

  return (
    <div className="mt-3 grid gap-3 sm:grid-cols-2">
      <div className="rounded-xl border border-white/10 bg-slate-900/50 px-3 py-3">
        <div className="mb-2 flex items-center justify-between gap-3 text-[11px] text-slate-400">
          <span>Доходность</span>
          <span>%</span>
        </div>
        <svg viewBox="0 0 320 190" role="img" aria-label="Сценарии доходности в процентах" className="h-44 w-full">
          <line x1="28" x2="300" y1="32" y2="32" stroke="#334155" strokeDasharray="4 4" />
          <line x1="28" x2="300" y1={zeroY} y2={zeroY} stroke="#64748b" strokeWidth="1.2" />
          <line x1="28" x2="300" y1="136" y2="136" stroke="#334155" strokeDasharray="4 4" />
          <text x="8" y="35" fill="#94a3b8" fontSize="10">
            +
          </text>
          <text x="8" y={zeroY + 4} fill="#94a3b8" fontSize="10">
            0
          </text>
          <text x="8" y="139" fill="#94a3b8" fontSize="10">
            -
          </text>
          {renderBars('pct')}
        </svg>
      </div>

      {moneyValues.length ? (
        <div className="rounded-xl border border-white/10 bg-slate-900/50 px-3 py-3">
          <div className="mb-2 flex items-center justify-between gap-3 text-[11px] text-slate-400">
            <span>Сумма PnL</span>
            <span>$</span>
          </div>
          <svg viewBox="0 0 320 190" role="img" aria-label="Сценарии прибыли и убытка в долларах" className="h-44 w-full">
            <line x1="28" x2="300" y1="32" y2="32" stroke="#334155" strokeDasharray="4 4" />
            <line x1="28" x2="300" y1={zeroY} y2={zeroY} stroke="#64748b" strokeWidth="1.2" />
            <line x1="28" x2="300" y1="136" y2="136" stroke="#334155" strokeDasharray="4 4" />
            <text x="8" y="35" fill="#94a3b8" fontSize="10">
              +
            </text>
            <text x="8" y={zeroY + 4} fill="#94a3b8" fontSize="10">
              0
            </text>
            <text x="8" y="139" fill="#94a3b8" fontSize="10">
              -
            </text>
            {renderBars('money')}
          </svg>
        </div>
      ) : null}
    </div>
  );
};

const BusinessMetricsChart = ({ items }: { items: BusinessMetricChartItem[] }) => {
  const zeroY = 92;
  const maxBarHeight = 54;
  const maxAbs = Math.max(1, ...items.map((item) => Math.abs(item.value)));
  const linePoints = items
    .map((item, index) => {
      const x = 54 + index * 75 + 18;
      const y = zeroY - (item.value / maxAbs) * maxBarHeight;
      return `${x},${y}`;
    })
    .join(' ');

  return (
    <div className="mt-3 rounded-xl border border-white/10 bg-slate-900/50 px-3 py-3">
      <div className="mb-2 flex items-center justify-between gap-3 text-[11px] text-slate-400">
        <span>Рост и маржинальность</span>
        <span>%</span>
      </div>
      <svg viewBox="0 0 340 190" role="img" aria-label="График бизнес-метрик компании" className="h-44 w-full">
        <line x1="34" x2="320" y1="38" y2="38" stroke="#334155" strokeDasharray="4 4" />
        <line x1="34" x2="320" y1={zeroY} y2={zeroY} stroke="#64748b" strokeWidth="1.2" />
        <line x1="34" x2="320" y1="146" y2="146" stroke="#334155" strokeDasharray="4 4" />
        <text x="8" y="41" fill="#94a3b8" fontSize="10">
          +
        </text>
        <text x="8" y={zeroY + 4} fill="#94a3b8" fontSize="10">
          0
        </text>
        <text x="8" y="149" fill="#94a3b8" fontSize="10">
          -
        </text>
        {items.map((item, index) => {
          const height = (Math.abs(item.value) / maxAbs) * maxBarHeight;
          const x = 54 + index * 75;
          const y = item.value >= 0 ? zeroY - height : zeroY;
          return (
            <g key={item.label}>
              <rect x={x} y={y} width="36" height={Math.max(height, 3)} rx="7" fill={item.color} opacity="0.9" />
              <text
                x={x + 18}
                y={item.value >= 0 ? y - 7 : y + height + 15}
                textAnchor="middle"
                fill="#e2e8f0"
                fontSize="10"
                fontWeight="700"
              >
                {formatPct(item.value)}
              </text>
              <text x={x + 18} y="176" textAnchor="middle" fill="#cbd5e1" fontSize="10" fontWeight="700">
                {item.shortLabel}
              </text>
            </g>
          );
        })}
        <polyline points={linePoints} fill="none" stroke="#e2e8f0" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
        {items.map((item, index) => {
          const cx = 54 + index * 75 + 18;
          const cy = zeroY - (item.value / maxAbs) * maxBarHeight;
          return <circle key={`business-point-${item.label}`} cx={cx} cy={cy} r="4" fill="#020617" stroke={item.color} strokeWidth="2.5" />;
        })}
      </svg>
    </div>
  );
};

const CompanyScenarioValuationChart = ({
  scenarios,
  valuation
}: {
  scenarios: CompanyScenarioChartItem[];
  valuation?: { low: number; high: number };
}) => {
  const zeroY = 84;
  const maxBarHeight = 52;
  const maxAbs = Math.max(1, ...scenarios.map((item) => Math.abs(item.value)));
  const valuationMidpoint = valuation ? (valuation.low + valuation.high) / 2 : undefined;

  return (
    <div className="mt-3 grid gap-3 sm:grid-cols-2">
      {valuation ? (
        <div className="rounded-xl border border-white/10 bg-slate-900/50 px-3 py-3">
          <div className="mb-2 flex items-center justify-between gap-3 text-[11px] text-slate-400">
            <span>Диапазон оценки</span>
            <span>{compactUsdFormatter.format(valuation.high)}</span>
          </div>
          <svg viewBox="0 0 320 190" role="img" aria-label="Диапазон оценки компании" className="h-44 w-full">
            <line x1="44" x2="276" y1="92" y2="92" stroke="#334155" strokeWidth="18" strokeLinecap="round" />
            <line x1="44" x2="276" y1="92" y2="92" stroke="#22d3ee" strokeWidth="18" strokeLinecap="round" />
            <circle cx="44" cy="92" r="7" fill="#020617" stroke="#22d3ee" strokeWidth="3" />
            <circle cx="276" cy="92" r="7" fill="#020617" stroke="#34d399" strokeWidth="3" />
            <circle cx="160" cy="92" r="7" fill="#020617" stroke="#e2e8f0" strokeWidth="3" />
            <text x="44" y="64" textAnchor="middle" fill="#e2e8f0" fontSize="12" fontWeight="700">
              {compactUsdFormatter.format(valuation.low)}
            </text>
            <text x="160" y="124" textAnchor="middle" fill="#cbd5e1" fontSize="11" fontWeight="700">
              {valuationMidpoint !== undefined ? compactUsdFormatter.format(valuationMidpoint) : ''}
            </text>
            <text x="276" y="64" textAnchor="middle" fill="#e2e8f0" fontSize="12" fontWeight="700">
              {compactUsdFormatter.format(valuation.high)}
            </text>
            <text x="44" y="158" textAnchor="middle" fill="#94a3b8" fontSize="10">
              Мин
            </text>
            <text x="160" y="158" textAnchor="middle" fill="#94a3b8" fontSize="10">
              Средняя
            </text>
            <text x="276" y="158" textAnchor="middle" fill="#94a3b8" fontSize="10">
              Макс
            </text>
          </svg>
        </div>
      ) : null}

      {scenarios.length ? (
        <div className="rounded-xl border border-white/10 bg-slate-900/50 px-3 py-3">
          <div className="mb-2 flex items-center justify-between gap-3 text-[11px] text-slate-400">
            <span>Сценарии развития</span>
            <span>%</span>
          </div>
          <svg viewBox="0 0 320 190" role="img" aria-label="Сценарии развития компании" className="h-44 w-full">
            <line x1="28" x2="300" y1="32" y2="32" stroke="#334155" strokeDasharray="4 4" />
            <line x1="28" x2="300" y1={zeroY} y2={zeroY} stroke="#64748b" strokeWidth="1.2" />
            <line x1="28" x2="300" y1="136" y2="136" stroke="#334155" strokeDasharray="4 4" />
            <text x="8" y="35" fill="#94a3b8" fontSize="10">
              +
            </text>
            <text x="8" y={zeroY + 4} fill="#94a3b8" fontSize="10">
              0
            </text>
            <text x="8" y="139" fill="#94a3b8" fontSize="10">
              -
            </text>
            {scenarios.map((item, index) => {
              const height = (Math.abs(item.value) / maxAbs) * maxBarHeight;
              const x = 58 + index * 80;
              const y = item.value >= 0 ? zeroY - height : zeroY;
              const fill = item.value >= 0 ? '#34d399' : '#fb7185';
              return (
                <g key={item.label}>
                  <rect x={x} y={y} width="42" height={Math.max(height, 3)} rx="7" fill={fill} opacity="0.92" />
                  <text
                    x={x + 21}
                    y={item.value >= 0 ? y - 7 : y + height + 15}
                    textAnchor="middle"
                    fill="#e2e8f0"
                    fontSize="10"
                    fontWeight="700"
                  >
                    {formatPct(item.value)}
                  </text>
                  <text x={x + 21} y="176" textAnchor="middle" fill="#cbd5e1" fontSize="11" fontWeight="700">
                    {item.label}
                  </text>
                </g>
              );
            })}
          </svg>
        </div>
      ) : null}
    </div>
  );
};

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
  const analyzedTicker = market?.resolvedTicker || ticker.toUpperCase();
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
    `- Тикер: ${analyzedTicker}`,
    `- Запрошенный тикер: ${ticker.toUpperCase()}`,
    `- Сумма: $${investmentAmount || '—'}`,
    `- Горизонт: ${horizonDays || '—'} дней`,
    `- Риск-толерантность: ${riskTolerance || '—'} / 10`,
    `- Цель: ${goal}`,
    `- Ожидаемая доходность: ${targetReturnPct || '—'}%`,
    `- Макс. просадка: ${maxLossPct || '—'}%`,
    `- Комментарий инвестора: ${expectationNotes.trim() || '—'}`,
    '',
    'Результат анализа:',
    `- Действие: ${analysis.action}`,
    `- Уверенность: ${analysis.confidence}%`,
    `- Уровень риска: ${analysis.riskLevel}`,
    `- Резюме: ${shortText(analysis.summary, 260)}`,
    '',
    'Рыночный снапшот:',
    `- Источник: ${market?.source || '—'}`,
    `- Компания: ${market?.companyName || '—'}`,
    `- Рыночный тикер: ${analyzedTicker}`,
    `- Цена актива: ${market?.assetLastPrice ?? '—'}`,
    `- Индекс: ${market?.marketLastPrice ?? '—'}`,
    `- Исторических точек: ${market?.points ?? '—'}`,
    '',
    'ML сигналы:',
    `- Вероятность роста: ${mlSignals?.logisticUpProbability ?? '—'}%`,
    `- Ожидаемая доходность: ${mlSignals?.regressionExpectedReturn ?? '—'}%`,
    `- Уверенность паттерна: ${mlSignals?.patternConfidence ?? '—'}%`,
    '',
    'Доходность и деньги:',
    `- Диапазон доходности: ${range ? `${range.downside}% ... ${range.upside}%` : '—'}`,
    `- Оценка PnL: ${estimated ? `${formatUsd(estimated.downside)} ... ${formatUsd(estimated.upside)}` : '—'}`,
    `- Базовый PnL: ${estimated ? formatUsd(estimated.base) : '—'}`,
    `- Сценарии доходности (рост/база/снижение): ${
      scenarios ? `${scenarios.bull}% / ${scenarios.base}% / ${scenarios.bear}%` : '—'
    }`,
    `- Сценарии PnL (рост/база/снижение): ${
      scenarioPnL ? `${formatUsd(scenarioPnL.bull)} / ${formatUsd(scenarioPnL.base)} / ${formatUsd(scenarioPnL.bear)}` : '—'
    }`,
    '',
    `План входа: ${analysis.entryPlan || '—'}`,
    `План выхода: ${analysis.exitPlan || '—'}`,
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
    `- Индустрия: ${industry.trim() || '—'}`,
    `- Сумма привлечения: ${fundingTarget || '—'}`,
    `- Срок достижения KPI: ${timelineMonths || '—'}`,
    `- Цель раунда: ${roundGoal.trim() || '—'}`,
    `- Риски: ${risks.trim() || '—'}`,
    '',
    'Результат анализа:',
    `- Готовность: ${analysis.readiness}`,
    `- Уверенность: ${analysis.confidence}%`,
    `- Резюме: ${shortText(analysis.summary, 260)}`,
    `- Рекомендация: ${shortText(analysis.recommendation, 260)}`,
    `- Оценка: ${analysis.score ?? '—'}`,
    '',
    'Финансовые метрики:',
    `- Рост выручки: ${benchmarks?.revenueGrowthPct ?? '—'}%`,
    `- Маржа EBITDA: ${benchmarks?.ebitdaMarginPct ?? '—'}%`,
    `- Чистая маржа: ${benchmarks?.netMarginPct ?? '—'}%`,
    `- Маржа cash flow: ${benchmarks?.cashFlowMarginPct ?? '—'}%`,
    `- Долг/капитал: ${benchmarks?.debtToEquity ?? '—'}`,
    `- Runway: ${benchmarks?.runwayMonths ?? '—'} мес`,
    `- Диапазон оценки: ${
      valuation ? `$${valuation.low.toLocaleString('en-US')} ... $${valuation.high.toLocaleString('en-US')}` : '—'
    }`,
    `- Сценарии (лучший/базовый/стресс): ${
      scenarios ? `${scenarios.best}% / ${scenarios.base}% / ${scenarios.stress}%` : '—'
    }`,
    '',
    'ML-метрики качества:',
    `- Тренд выручки R2: ${analysis.mlMetrics?.revenueTrendR2Pct ?? '—'}%`,
    `- Ошибка прогноза MAE: ${analysis.mlMetrics?.forecastMaePct ?? '—'}%`,
    `- Стабильность маржи: ${analysis.mlMetrics?.marginStabilityPct ?? '—'}%`,
    '',
    `- Ключевые сигналы: ${analysis.keySignals.map((item) => shortText(item, 80)).join(' | ')}`,
    `- План действий: ${analysis.actionPlan?.map((item) => shortText(item, 120)).join(' | ') || '—'}`,
    `- Топ-новости макро: ${macro.length ? macro.join(' | ') : '—'}`,
    `- Топ-новости геополитика: ${geopolitical.length ? geopolitical.join(' | ') : '—'}`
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
  const [investorAnalysisFormSnapshot, setInvestorAnalysisFormSnapshot] = useState<InvestorAnalysisFormSnapshot | null>(null);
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
  const [companyAnalysisFormSnapshot, setCompanyAnalysisFormSnapshot] = useState<CompanyAnalysisFormSnapshot | null>(null);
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
      setInvestorAnalysisFormSnapshot({
        ticker: parsedTicker,
        investmentAmount: String(parsedInvestmentAmount),
        horizonDays: String(parsedHorizonDays),
        riskTolerance: String(parsedRiskTolerance),
        goal,
        targetReturnPct: targetReturnPct ? String(parsedTargetReturn) : '',
        maxLossPct: maxLossPct ? String(parsedMaxLoss) : '',
        expectationNotes: expectationNotes.trim()
      });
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
    setCompanyAnalysisFormSnapshot(null);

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
      setCompanyAnalysisFormSnapshot({
        companyName: companyName.trim(),
        industry: industry.trim(),
        fundingTarget: String(parsedFundingTarget),
        timelineMonths: String(parsedTimelineMonths),
        roundGoal: roundGoal.trim(),
        risks: risks.trim()
      });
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
  const investorContextForm = investorAnalysisFormSnapshot ?? {
    ticker,
    investmentAmount,
    horizonDays,
    riskTolerance,
    goal,
    targetReturnPct,
    maxLossPct,
    expectationNotes
  };
  const investorAnalysisContext =
    user.role === 'investor' && analysisResult
      ? buildInvestorAiContext({
          ticker: investorContextForm.ticker,
          investmentAmount: investorContextForm.investmentAmount,
          horizonDays: investorContextForm.horizonDays,
          riskTolerance: investorContextForm.riskTolerance,
          goal: investorContextForm.goal,
          targetReturnPct: investorContextForm.targetReturnPct,
          maxLossPct: investorContextForm.maxLossPct,
          expectationNotes: investorContextForm.expectationNotes,
          analysis: analysisResult
        })
      : undefined;
  const companyContextForm = companyAnalysisFormSnapshot ?? {
    companyName,
    industry,
    fundingTarget,
    timelineMonths,
    roundGoal,
    risks
  };
  const companyAnalysisContext =
    user.role === 'company' && companyAnalysisResult
      ? buildCompanyAiContext({
          companyName: companyContextForm.companyName,
          industry: companyContextForm.industry,
          fundingTarget: companyContextForm.fundingTarget,
          timelineMonths: companyContextForm.timelineMonths,
          roundGoal: companyContextForm.roundGoal,
          risks: companyContextForm.risks,
          analysis: companyAnalysisResult
        })
      : undefined;
  const analysisContext = investorAnalysisContext || companyAnalysisContext;
  const proModelScoreItems = analysisResult?.modelScores
    ? [
        {
          label: 'Тренд',
          shortLabel: 'Тренд',
          value: analysisResult.modelScores.trend,
          color: '#22d3ee',
          colorClass: 'bg-cyan-400',
          hint: 'Сила текущего ценового тренда.'
        },
        {
          label: 'Фундаментал',
          shortLabel: 'Фунд.',
          value: analysisResult.modelScores.fundamentals,
          color: '#a78bfa',
          colorClass: 'bg-violet-400',
          hint: 'Фундаментальная устойчивость актива.'
        },
        {
          label: 'Сентимент',
          shortLabel: 'Сент.',
          value: analysisResult.modelScores.sentiment,
          color: '#818cf8',
          colorClass: 'bg-indigo-400',
          hint: 'Новостной и рыночный сентимент.'
        },
        {
          label: 'Риск',
          shortLabel: 'Риск',
          value: analysisResult.modelScores.risk,
          color: '#fb7185',
          colorClass: 'bg-rose-400',
          hint: 'Риск-скор: выше = выше риск.'
        }
      ]
    : [];
  const scenarioOutcomeItems = analysisResult?.scenarios
    ? [
        {
          label: 'Рост',
          pct: analysisResult.scenarios.bull,
          money: analysisResult.scenarioPnLUsd?.bull
        },
        {
          label: 'База',
          pct: analysisResult.scenarios.base,
          money: analysisResult.scenarioPnLUsd?.base
        },
        {
          label: 'Снижение',
          pct: analysisResult.scenarios.bear,
          money: analysisResult.scenarioPnLUsd?.bear
        }
      ]
    : [];
  const companyBusinessMetricItems = companyAnalysisResult?.benchmarks
    ? [
        {
          label: 'Рост выручки',
          shortLabel: 'Выручка',
          value: companyAnalysisResult.benchmarks.revenueGrowthPct,
          color: '#22d3ee',
          colorClass: 'bg-cyan-400'
        },
        {
          label: 'Маржа EBITDA',
          shortLabel: 'EBITDA',
          value: companyAnalysisResult.benchmarks.ebitdaMarginPct,
          color: '#a78bfa',
          colorClass: 'bg-violet-400'
        },
        {
          label: 'Чистая маржа',
          shortLabel: 'Чистая',
          value: companyAnalysisResult.benchmarks.netMarginPct,
          color: '#818cf8',
          colorClass: 'bg-indigo-400'
        },
        {
          label: 'Маржа cash flow',
          shortLabel: 'Cash flow',
          value: companyAnalysisResult.benchmarks.cashFlowMarginPct,
          color: '#34d399',
          colorClass: 'bg-emerald-400'
        }
      ]
    : [];
  const companyScenarioItems = companyAnalysisResult?.scenarios
    ? [
        { label: 'Лучший', value: companyAnalysisResult.scenarios.best },
        { label: 'Базовый', value: companyAnalysisResult.scenarios.base },
        { label: 'Стресс', value: companyAnalysisResult.scenarios.stress }
      ]
    : [];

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
                <span className="mb-1 block text-sm text-slate-300">Ожидаемая доходность %</span>
                <input
                  value={targetReturnPct}
                  onChange={(event) => setTargetReturnPct(event.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-slate-950/60 px-3 py-2 text-white outline-none ring-cyan-400 transition focus:ring-2"
                />
              </label>

              <label>
                <span className="mb-1 block text-sm text-slate-300">Макс. просадка %</span>
                <input
                  value={maxLossPct}
                  onChange={(event) => setMaxLossPct(event.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-slate-950/60 px-3 py-2 text-white outline-none ring-cyan-400 transition focus:ring-2"
                />
              </label>

              <label className="md:col-span-2">
                <span className="mb-1 block text-sm text-slate-300">Что ожидаешь от инвестиции</span>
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
                          <p className="text-xs text-slate-400">Вероятность роста</p>
                          <p className="mt-1 font-semibold">{analysisResult.mlSignals.logisticUpProbability}%</p>
                          <p className="mt-1 text-xs text-slate-400">Вероятность роста в модели направления движения.</p>
                        </div>
                        <div className="rounded-lg border border-white/10 bg-slate-900/50 px-3 py-2 text-sm text-slate-200">
                          <p className="text-xs text-slate-400">Ожидаемая доходность</p>
                          <p className="mt-1 font-semibold">{analysisResult.mlSignals.regressionExpectedReturn}%</p>
                          <p className="mt-1 text-xs text-slate-400">Ожидаемая доходность по регрессионной модели.</p>
                        </div>
                        <div className="rounded-lg border border-white/10 bg-slate-900/50 px-3 py-2 text-sm text-slate-200">
                          <p className="text-xs text-slate-400">Уверенность паттерна</p>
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
                            <td className="py-2 pr-3">Точность направления</td>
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
                            <td className="py-2 pr-3">Точность сигналов роста</td>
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
                            <td className="py-2 pr-3">Ошибка регрессии MAE</td>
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
                      Ниже детальная разбивка: внутренние скоры моделей, диапазоны и сценарии в процентах и в деньгах.
                    </p>

                    <div className="mt-4 grid gap-4 lg:grid-cols-2">
                      <div className="rounded-xl border border-white/10 bg-slate-950/45 p-3">
                        <p className="text-sm font-semibold text-white">График качества Pro-моделей</p>
                        <p className="mt-1 text-xs text-slate-400">
                          Чем выше тренд, фундаментал и сентимент, тем сильнее поддержка сценария роста.
                        </p>
                        <ProModelScoreChart items={proModelScoreItems} />
                        {proModelScoreItems.map((item) => (
                          <div key={item.label} className="mt-3">
                            <div className="flex items-center justify-between text-xs text-slate-200">
                              <span>{item.label}</span>
                              <span>{item.value}%</span>
                            </div>
                            <div className="mt-1 h-2 rounded-full bg-slate-800">
                              <div className={`h-2 rounded-full ${item.colorClass}`} style={{ width: scoreBarWidth(item.value) }} />
                            </div>
                            <p className="mt-1 text-[11px] text-slate-400">{item.hint}</p>
                          </div>
                        ))}
                      </div>

                      <div className="rounded-xl border border-white/10 bg-slate-950/45 p-3">
                        <p className="text-sm font-semibold text-white">Сценарии доходности и суммы</p>
                        <p className="mt-1 text-xs text-slate-400">
                          Сравнение сценариев роста, базы и снижения по процентам и деньгам для твоей суммы.
                        </p>
                        {analysisResult.expectedRangePct ? (
                          <div className="mt-3 rounded-lg border border-white/10 bg-slate-900/50 px-3 py-2 text-sm text-slate-200">
                            Диапазон: {analysisResult.expectedRangePct.downside}% ... {analysisResult.expectedRangePct.upside}%
                          </div>
                        ) : null}
                        {analysisResult.scenarios ? (
                          <>
                            <ScenarioOutcomeChart items={scenarioOutcomeItems} />
                            <div className="mt-3 space-y-2">
                              {scenarioOutcomeItems.map((item) => (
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
                          </>
                        ) : null}
                      </div>
                    </div>

                    <div className="mt-4 grid gap-3 md:grid-cols-2">
                      <div className="rounded-xl border border-white/10 bg-slate-950/45 p-3 text-sm text-slate-200">
                        <p className="text-xs text-slate-400">План входа</p>
                        <p className="mt-1">{analysisResult.entryPlan || 'Нет сигнала для входа.'}</p>
                      </div>
                      <div className="rounded-xl border border-white/10 bg-slate-950/45 p-3 text-sm text-slate-200">
                        <p className="text-xs text-slate-400">План выхода</p>
                        <p className="mt-1">{analysisResult.exitPlan || 'Нет сигнала для выхода.'}</p>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-xl border border-white/10 bg-slate-950/40 p-4 text-sm text-slate-300">
                    Для полной детализации модели, диапазона и сценариев активируй Pro-план.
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
                              {news.source} · {new Date(news.publishedAt).toLocaleDateString()} · влияние: {news.impact}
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
                              {news.source} · {new Date(news.publishedAt).toLocaleDateString()} · влияние: {news.impact}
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
                  placeholder="Valora Labs"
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
                <span className="mb-1 block text-sm text-slate-300">Ключевые риски</span>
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
                Обязательные колонки: <b>period, revenue, ebitda, netIncome, cashFlow, debt, equity</b>. Дополнительно:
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
                      <th className="px-3 py-2">Период</th>
                      <th className="px-3 py-2">Выручка</th>
                      <th className="px-3 py-2">EBITDA</th>
                      <th className="px-3 py-2">Чистая прибыль</th>
                      <th className="px-3 py-2">Cash flow</th>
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
                      Готовность: {companyReadinessUi[companyAnalysisResult.readiness].label}
                    </span>
                    <span className="rounded-lg border border-white/15 bg-slate-950/50 px-3 py-1 text-xs text-slate-200">
                      Уверенность: {companyAnalysisResult.confidence}%
                    </span>
                    {companyAnalysisResult.score !== undefined ? (
                      <span className="rounded-lg border border-white/15 bg-slate-950/50 px-3 py-1 text-xs text-slate-200">
                        Оценка: {companyAnalysisResult.score}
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
                        <p className="text-xs text-slate-400">Сумма привлечения</p>
                        <p className="mt-1 font-medium">
                          {Number.isFinite(Number(fundingTarget))
                            ? `$${Number(fundingTarget).toLocaleString('en-US')}`
                            : '—'}
                        </p>
                      </div>
                      <div className="rounded-xl border border-white/10 bg-slate-900/50 p-3">
                        <p className="text-xs text-slate-400">Срок</p>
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
                            <td className="py-2 pr-3">Тренд выручки R²</td>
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
                            <td className="py-2 pr-3">Ошибка прогноза MAE</td>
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
                            <td className="py-2 pr-3">Стабильность маржи</td>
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
                        <BusinessMetricsChart items={companyBusinessMetricItems} />
                        {companyBusinessMetricItems.map((item) => (
                          <div key={item.label} className="mt-3">
                            <div className="flex items-center justify-between text-xs text-slate-200">
                              <span>{item.label}</span>
                              <span>{formatPct(item.value)}</span>
                            </div>
                            <div className="mt-1 h-2 rounded-full bg-slate-800">
                              <div
                                className={`h-2 rounded-full ${item.colorClass}`}
                                style={{ width: `${clamp(Math.abs(item.value) * 2.5, 8, 100)}%` }}
                              />
                            </div>
                          </div>
                        ))}
                        <div className="mt-3 rounded-lg border border-white/10 bg-slate-900/50 px-3 py-2 text-xs text-slate-300">
                          Долг/капитал: {companyAnalysisResult.benchmarks.debtToEquity} · Runway:{' '}
                          {companyAnalysisResult.benchmarks.runwayMonths} мес.
                        </div>
                      </div>

                      <div className="rounded-xl border border-white/10 bg-slate-950/45 p-3">
                        <p className="text-sm font-semibold text-white">Сценарии и оценка</p>
                        <p className="mt-1 text-xs text-slate-400">
                          Показывает диапазон оценки и возможные сценарии развития.
                        </p>
                        {companyAnalysisResult.valuationRangeUsd ? (
                          <div className="mt-3 rounded-lg border border-white/10 bg-slate-900/50 px-3 py-2 text-sm text-slate-200">
                            Диапазон оценки: ${companyAnalysisResult.valuationRangeUsd.low.toLocaleString('en-US')} — $
                            {companyAnalysisResult.valuationRangeUsd.high.toLocaleString('en-US')}
                          </div>
                        ) : null}
                        {companyAnalysisResult.scenarios ? (
                          <>
                            <CompanyScenarioValuationChart
                              scenarios={companyScenarioItems}
                              valuation={companyAnalysisResult.valuationRangeUsd}
                            />
                            <div className="mt-3 space-y-2">
                              {companyScenarioItems.map((item) => (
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
                          </>
                        ) : null}
                      </div>
                    </div>

                    {companyAnalysisResult.actionPlan?.length ? (
                      <div className="mt-4 rounded-xl border border-white/10 bg-slate-950/45 p-3">
                        <p className="text-sm font-semibold text-white">План действий</p>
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
                    Pro-функции заблокированы: детальные бенчмарки, диапазон оценки и план действий.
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
                              {news.source} · {new Date(news.publishedAt).toLocaleDateString()} · влияние: {news.impact}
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
                              {news.source} · {new Date(news.publishedAt).toLocaleDateString()} · влияние: {news.impact}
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
        {isAiChatOpen ? 'Скрыть ИИ-чат' : 'Открыть ИИ-чат'}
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

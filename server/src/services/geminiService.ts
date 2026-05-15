import { UserPlan, UserRole } from '../types/auth';
import { AiChatHistoryItem } from '../types/ai';

type GeminiContent = {
  role: 'user' | 'model';
  parts: Array<{ text: string }>;
};

type GeminiResponse = {
  candidates?: Array<{
    content?: {
      parts?: Array<{ text?: string }>;
    };
    finishReason?: string;
  }>;
  promptFeedback?: {
    blockReason?: string;
  };
  modelVersion?: string;
};

const DEFAULT_MODEL = 'gemini-2.5-flash';
const API_URL = 'https://generativelanguage.googleapis.com/v1beta/models';
const RETRYABLE_HTTP_CODES = new Set([429, 500, 502, 503, 504]);
const CONTINUATION_NUDGE_REGEX =
  /^(давай|ну давай|так давай|ок|окей|продолжай|дальше|go|continue|ещ[её]|ага|угу)[\s.!?]*$/i;
const OVERALL_DEADLINE_MS = 32_000;

const buildSystemInstruction = (role: UserRole, plan: UserPlan, analysisContext?: string) => {
  const roleContext =
    role === 'investor'
      ? 'Пользователь — инвестор. Помогай по рынку, рискам, тикерам, диверсификации и планированию.'
      : 'Пользователь — компания. Помогай по метрикам, фандрайзингу, презентации для инвесторов и рискам бизнеса.';
  const planContext =
    plan === 'pro'
      ? 'Пользователь на Pro-тарифе, можно предлагать продвинутые сценарии и детальный разбор.'
      : 'Пользователь на Free-тарифе, ответы держи практичными и короткими.';

  const baseInstruction = [
    'Ты AI-ассистент платформы предсказания инвестиционных рисков.',
    roleContext,
    planContext,
    'Отвечай на русском языке, структурировано и без воды.',
    'Не начинай ответ с вводных фраз вроде "Отлично, давайте..." — сразу переходи к сути.',
    'Давай конкретику: цифры, уровни риска, шаги и приоритеты.',
    'Если пользователь просит советы/оценку, давай минимум 5 практических пунктов.',
    'Не выдумывай факты. Если данных не хватает, прямо скажи и предложи, что запросить у пользователя.',
    'Не давай категоричных обещаний доходности.'
  ].join(' ');

  if (!analysisContext) {
    return baseInstruction;
  }

  const contextHint =
    role === 'investor'
      ? 'Ниже фактический контекст последнего анализа инвестора в этой системе. Используй его как приоритетную базу для ответа.'
      : 'Ниже фактический контекст последнего анализа компании в этой системе. Используй его как приоритетную базу для ответа.';
  const usageHint =
    role === 'investor'
      ? 'Если пользователь спрашивает про вход/выход, риск, ожидание прибыли или убытка — опирайся именно на этот контекст.'
      : 'Если пользователь спрашивает про готовность, риски бизнеса, план действий или фандрайзинг — опирайся именно на этот контекст.';

  return [
    baseInstruction,
    contextHint,
    usageHint,
    `Контекст анализа:\n${analysisContext}`
  ].join('\n\n');
};

const toGeminiHistory = (history: AiChatHistoryItem[]): GeminiContent[] =>
  history.map((item) => ({
    role: item.role === 'assistant' ? 'model' : 'user',
    parts: [{ text: item.text }]
  }));

const extractReplyText = (payload: GeminiResponse) => {
  const parts = payload.candidates?.[0]?.content?.parts || [];
  const text = parts
    .map((part) => (typeof part.text === 'string' ? part.text : ''))
    .join('')
    .trim();
  return text;
};

const truncateText = (value: string, limit: number) => {
  if (value.length <= limit) {
    return value;
  }
  return `${value.slice(0, limit)}…`;
};

const shrinkHistory = (history: AiChatHistoryItem[]) =>
  history.slice(-8).map((item) => ({
    role: item.role,
    text: truncateText(item.text, 700)
  }));

const isContinuationNudge = (value: string) => CONTINUATION_NUDGE_REGEX.test(value.trim());

const findLatestSubstantiveUserMessage = (history: AiChatHistoryItem[]) => {
  for (let index = history.length - 1; index >= 0; index -= 1) {
    const item = history[index];
    if (item.role !== 'user') {
      continue;
    }
    if (!isContinuationNudge(item.text)) {
      return item.text;
    }
  }
  return '';
};

const normalizeUserMessage = (params: {
  message: string;
  history: AiChatHistoryItem[];
  userRole: UserRole;
  hasAnalysisContext: boolean;
}) => {
  const message = params.message.trim();
  if (!isContinuationNudge(message)) {
    return message;
  }

  const lastSubstantive = findLatestSubstantiveUserMessage(params.history);
  const roleTask =
    params.userRole === 'investor'
      ? 'Дай конкретный разбор: 1) итог по текущему анализу, 2) ключевые риски, 3) что делать сейчас, 4) план на 7-30 дней, 5) какие метрики отслеживать.'
      : 'Дай конкретный разбор: 1) итог по текущим данным, 2) ключевые риски, 3) что делать сейчас, 4) план на 7-30 дней, 5) какие метрики отслеживать.';
  const contextHint = params.hasAnalysisContext
    ? 'Опирайся на контекст анализа из системы и используй цифры из него.'
    : 'Опирайся на доступные данные диалога.';

  if (lastSubstantive) {
    return `Продолжи и заверши ответ на прошлый запрос пользователя: "${truncateText(
      lastSubstantive,
      220
    )}". ${roleTask} ${contextHint}`;
  }

  return `Сформируй практический ответ без вступления. ${roleTask} ${contextHint}`;
};

const isLowValueReply = (text: string) => {
  const cleaned = text.trim().toLowerCase();
  const introPatterns = ['отлично, давайте', 'давайте разберем', 'давайте разберём', 'давайте погрузимся'];
  const hasOnlyIntroTone = introPatterns.some((pattern) => cleaned.startsWith(pattern));
  const hasBulletsOrSteps = /(^|\n)\s*([-\d]+\)|[-•]\s)/m.test(text);
  const hasActionWords = /(риск|шаг|сдела|план|метрик|порог|вход|выход|stop-loss|take-profit)/i.test(text);
  const shortReply = cleaned.length < 260;
  return (hasOnlyIntroTone && !hasBulletsOrSteps) || (shortReply && !hasActionWords);
};

const parseContextField = (context: string, label: string) => {
  const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`^\\s*-?\\s*${escaped}:\\s*(.+)$`, 'im');
  const match = context.match(regex);
  return match?.[1]?.trim() || '';
};

const buildInvestorFallbackReply = (context: string, message: string) => {
  const action = parseContextField(context, 'Action') || 'wait';
  const confidence = parseContextField(context, 'Confidence') || '—';
  const riskLevel = parseContextField(context, 'Risk level') || '—';
  const entryPlan = parseContextField(context, 'Entry plan') || 'Вход частями после подтверждения сигнала.';
  const exitPlan = parseContextField(context, 'Exit plan') || 'Определи stop-loss и take-profit заранее.';
  const basePnl = parseContextField(context, 'Базовый PnL') || '—';
  const pnlRange = parseContextField(context, 'Оценка PnL') || '—';
  const logistic = parseContextField(context, 'Logistic Up Probability') || '—';
  const regression = parseContextField(context, 'Regression Expected Return') || '—';
  const ticker = parseContextField(context, 'Тикер') || 'актив';

  return [
    `Короткий разбор по ${ticker} (fallback, без Gemini):`,
    `1) Текущий сигнал: ${action.toUpperCase()} (confidence ${confidence}, risk ${riskLevel}).`,
    `2) Риск-профиль: ключевая зона неопределенности видна по ML (Logistic ${logistic}, Regression ${regression}).`,
    `3) Ожидания по деньгам: база ${basePnl}, рабочий диапазон ${pnlRange}.`,
    `4) Что делать сейчас: ${entryPlan}`,
    `5) Контроль риска: ${exitPlan}`,
    '6) Фичи на будущее: добавить алерты при смене Action, трекинг ошибок прогноза, журнал сделок (план vs факт), backtest по истории, и авто-обновление анализа раз в день.',
    `7) По твоему запросу "${truncateText(message, 120)}": если хочешь, дальше дам конкретный чеклист на 7 дней по этому активу.`
  ].join('\n');
};

const buildCompanyFallbackReply = (context: string, message: string) => {
  const company = parseContextField(context, 'Компания') || 'компания';
  const readiness = parseContextField(context, 'Readiness') || 'medium';
  const confidence = parseContextField(context, 'Confidence') || '—';
  const recommendation = parseContextField(context, 'Recommendation') || 'Сфокусироваться на улучшении метрик перед активным раундом.';
  const summary = parseContextField(context, 'Summary') || 'Контекст анализа недоступен полностью.';
  const revenueGrowth = parseContextField(context, 'Revenue growth') || '—';
  const ebitdaMargin = parseContextField(context, 'EBITDA margin') || '—';
  const debtEquity = parseContextField(context, 'Debt/Equity') || '—';
  const runway = parseContextField(context, 'Runway') || '—';
  const valuationRange = parseContextField(context, 'Valuation range') || '—';
  const actionPlan = parseContextField(context, 'Action plan') || 'Подготовить roadmap улучшения KPI на 30 дней.';

  return [
    `Короткий разбор по ${company} (fallback, без Gemini):`,
    `1) Готовность к инвестициям: ${readiness.toUpperCase()} (confidence ${confidence}).`,
    `2) Ключевые риски: Debt/Equity ${debtEquity}, runway ${runway}, волатильность метрик и риск недостижения KPI.`,
    `3) Текущее состояние по метрикам: рост выручки ${revenueGrowth}, EBITDA margin ${ebitdaMargin}, оценка ${valuationRange}.`,
    `4) Что делать сейчас: ${recommendation}`,
    `5) Конкретный план: ${actionPlan}`,
    '6) Фичи на будущее: автотрекинг KPI, сценарный стресс-тест, сравнение с отраслевыми бенчмарками, PDF-отчет для инвесторов, и алерты при ухудшении метрик.',
    `7) По твоему запросу "${truncateText(message, 120)}": могу детализировать недельный план для CEO/CFO (операции, финансы, фандрайзинг).`,
    `Доп. итог: ${summary}`
  ].join('\n');
};

const waitMs = (timeout: number) => new Promise((resolve) => setTimeout(resolve, timeout));

const buildPayload = (params: {
  systemInstruction: string;
  history: AiChatHistoryItem[];
  message: string;
  temperature: number;
  maxOutputTokens: number;
}) => ({
  systemInstruction: {
    parts: [{ text: params.systemInstruction }]
  },
  contents: [
    ...toGeminiHistory(params.history),
    {
      role: 'user' as const,
      parts: [{ text: params.message }]
    }
  ],
  generationConfig: {
    temperature: params.temperature,
    maxOutputTokens: params.maxOutputTokens
  }
});

const requestGemini = async (params: {
  apiKey: string;
  model: string;
  body: Record<string, unknown>;
  timeoutMs: number;
}) => {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), params.timeoutMs);

  try {
    const response = await fetch(`${API_URL}/${encodeURIComponent(params.model)}:generateContent`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': params.apiKey
      },
      signal: controller.signal,
      body: JSON.stringify(params.body)
    });

    const payload = (await response.json().catch(() => ({}))) as GeminiResponse & {
      error?: { message?: string };
    };

    return { response, payload };
  } finally {
    clearTimeout(timeout);
  }
};

export const generateGeminiChatReply = async (params: {
  message: string;
  history: AiChatHistoryItem[];
  analysisContext?: string;
  userRole: UserRole;
  userPlan: UserPlan;
}) => {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY_MISSING');
  }

  const model = process.env.GEMINI_MODEL || DEFAULT_MODEL;
  const baseSystemInstruction = buildSystemInstruction(
    params.userRole,
    params.userPlan,
    params.analysisContext
  );
  const normalizedMessage = normalizeUserMessage({
    message: params.message,
    history: params.history,
    userRole: params.userRole,
    hasAnalysisContext: Boolean(params.analysisContext)
  });
  const preparedHistory = shrinkHistory(params.history);
  const shortMessage = truncateText(normalizedMessage, 1500);

  const attempts: Array<{
    systemInstruction: string;
    history: AiChatHistoryItem[];
    message: string;
    timeoutMs: number;
    maxOutputTokens: number;
    temperature: number;
    backoffMs: number;
  }> = [
    {
      systemInstruction: baseSystemInstruction,
      history: preparedHistory,
      message: shortMessage,
      timeoutMs: 11_000,
      maxOutputTokens: 900,
      temperature: 0.5,
      backoffMs: 350
    },
    {
      systemInstruction: `${baseSystemInstruction}\n\nОтвет строго в структуре:\n1) Вывод\n2) Риски\n3) Действия на сейчас\n4) План на 7-30 дней\n5) Что отслеживать`,
      history: preparedHistory.slice(-6),
      message: shortMessage,
      timeoutMs: 12_000,
      maxOutputTokens: 700,
      temperature: 0.4,
      backoffMs: 550
    },
    {
      systemInstruction: `${baseSystemInstruction}\n\nКритично: ответ строго краткий, только вывод и конкретные шаги.`,
      history: preparedHistory.slice(-4),
      message: shortMessage,
      timeoutMs: 13_000,
      maxOutputTokens: 520,
      temperature: 0.35,
      backoffMs: 0
    }
  ];

  const startedAt = Date.now();
  let lastError: Error | null = null;

  for (let index = 0; index < attempts.length; index += 1) {
    const attempt = attempts[index];
    try {
      const elapsed = Date.now() - startedAt;
      const remaining = OVERALL_DEADLINE_MS - elapsed;
      if (remaining <= 2_000) {
        break;
      }

      const { response, payload } = await requestGemini({
        apiKey,
        model,
        timeoutMs: Math.max(2_000, Math.min(attempt.timeoutMs, remaining - 500)),
        body: buildPayload({
          systemInstruction: attempt.systemInstruction,
          history: attempt.history,
          message: attempt.message,
          temperature: attempt.temperature,
          maxOutputTokens: attempt.maxOutputTokens
        })
      });

      if (!response.ok) {
        const message = payload.error?.message || 'Gemini API request failed';
        if (RETRYABLE_HTTP_CODES.has(response.status) && index < attempts.length - 1) {
          if (attempt.backoffMs > 0) {
            const elapsed = Date.now() - startedAt;
            const remaining = OVERALL_DEADLINE_MS - elapsed;
            if (remaining > attempt.backoffMs + 800) {
              await waitMs(attempt.backoffMs);
            }
          }
          continue;
        }
        throw new Error(`GEMINI_API_ERROR:${message}`);
      }

      if (payload.promptFeedback?.blockReason) {
        return {
          reply: 'Запрос отклонён фильтрами безопасности Gemini. Переформулируй вопрос более нейтрально.',
          model: payload.modelVersion || model
        };
      }

      const text = extractReplyText(payload);
      if (!text) {
        const finishReason = payload.candidates?.[0]?.finishReason;
        if (finishReason === 'MAX_TOKENS' && index < attempts.length - 1) {
          if (attempt.backoffMs > 0) {
            const elapsed = Date.now() - startedAt;
            const remaining = OVERALL_DEADLINE_MS - elapsed;
            if (remaining > attempt.backoffMs + 800) {
              await waitMs(attempt.backoffMs);
            }
          }
          continue;
        }
        throw new Error('GEMINI_EMPTY_RESPONSE');
      }

      if (isLowValueReply(text) && index < attempts.length - 1) {
        if (attempt.backoffMs > 0) {
          const elapsed = Date.now() - startedAt;
          const remaining = OVERALL_DEADLINE_MS - elapsed;
          if (remaining > attempt.backoffMs + 800) {
            await waitMs(attempt.backoffMs);
          }
        }
        continue;
      }

      return {
        reply: text,
        model: payload.modelVersion || model
      };
    } catch (error) {
      if (error instanceof Error) {
        lastError = error;
      }
      if (error instanceof Error && error.name === 'AbortError' && index < attempts.length - 1) {
        if (attempt.backoffMs > 0) {
          const elapsed = Date.now() - startedAt;
          const remaining = OVERALL_DEADLINE_MS - elapsed;
          if (remaining > attempt.backoffMs + 800) {
            await waitMs(attempt.backoffMs);
          }
        }
        continue;
      }

      if (error instanceof Error && error.message === 'GEMINI_EMPTY_RESPONSE' && index < attempts.length - 1) {
        if (attempt.backoffMs > 0) {
          const elapsed = Date.now() - startedAt;
          const remaining = OVERALL_DEADLINE_MS - elapsed;
          if (remaining > attempt.backoffMs + 800) {
            await waitMs(attempt.backoffMs);
          }
        }
        continue;
      }

      throw error;
    }
  }

  if (params.userRole === 'investor' && params.analysisContext) {
    return {
      reply: buildInvestorFallbackReply(params.analysisContext, params.message),
      model: `${model} (fallback)`
    };
  }

  if (params.userRole === 'company' && params.analysisContext) {
    return {
      reply: buildCompanyFallbackReply(params.analysisContext, params.message),
      model: `${model} (fallback)`
    };
  }

  if (lastError) {
    throw lastError;
  }
  throw new Error('GEMINI_API_ERROR:Unknown Gemini failure');
};

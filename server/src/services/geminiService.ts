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
const ANALYSIS_REVIEW_REGEX =
  /(что\s+скажешь|прокоммент|разбер[иём]|оцени|мнение).*(анализ|результат|сигнал|тикер|актив)|(анализ|результат|сигнал).*(что\s+скажешь|прокоммент|разбер[иём]|оцени|мнение)/i;
const OVERALL_DEADLINE_MS = 45_000;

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
    'Ты ИИ-ассистент платформы Valora для оценки инвестиционных рисков.',
    roleContext,
    planContext,
    'Отвечай на русском языке, структурировано и без воды.',
    'Не начинай ответ с вводных фраз вроде "Отлично, давайте..." — сразу переходи к сути.',
    'Давай конкретику: цифры, уровни риска, шаги и приоритеты.',
    'Используй Markdown: короткие заголовки, списки, жирное выделение ключевых цифр.',
    'Если пользователь просит советы/оценку/разбор анализа, давай полноценный ответ из 5-7 смысловых блоков.',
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
      ? 'Если пользователь спрашивает про вход/выход, риск, ожидание прибыли или убытка — опирайся именно на этот контекст. Для общего вопроса "что скажешь про анализ" дай: 1) итог, 2) почему такой сигнал, 3) риск, 4) сценарии в % и деньгах, 5) что делать сейчас, 6) что отслеживать.'
      : 'Если пользователь спрашивает про готовность, риски бизнеса, план действий, valuation или фандрайзинг — опирайся именно на этот контекст. Для общего вопроса "что скажешь про анализ" дай: 1) итоговую готовность, 2) сильные метрики, 3) слабые места и риски, 4) valuation и сценарии, 5) что делать сейчас, 6) план подготовки к инвесторам.';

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
    if (params.hasAnalysisContext && ANALYSIS_REVIEW_REGEX.test(message)) {
      return params.userRole === 'investor'
        ? [
            'Пользователь просит оценить последний инвестиционный анализ.',
            'Дай нормальный аналитический ответ по контексту системы, не короткую заготовку.',
            'Структура: 1) Итоговый вывод, 2) Сигнал и уверенность, 3) Доходность и PnL-сценарии, 4) Главные риски, 5) Что делать сейчас, 6) План контроля на 7-30 дней.',
            `Исходный вопрос пользователя: "${truncateText(message, 220)}"`
          ].join(' ')
        : [
            'Пользователь просит оценить последний анализ компании.',
            'Дай нормальный аналитический ответ по контексту системы, не короткую заготовку.',
            'Структура: 1) Итоговая готовность, 2) Сильные метрики, 3) Риски, 4) Valuation и сценарии, 5) Что делать сейчас, 6) План подготовки к инвесторам.',
            `Исходный вопрос пользователя: "${truncateText(message, 220)}"`
          ].join(' ');
    }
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

const isLowValueReply = (text: string, hasAnalysisContext: boolean) => {
  const cleaned = text.trim().toLowerCase();
  const introPatterns = ['отлично, давайте', 'давайте разберем', 'давайте разберём', 'давайте погрузимся'];
  const hasOnlyIntroTone = introPatterns.some((pattern) => cleaned.startsWith(pattern));
  const hasBulletsOrSteps = /(^|\n)\s*([-\d]+\)|[-•]\s)/m.test(text);
  const hasActionWords = /(риск|шаг|сдела|план|метрик|порог|вход|выход|stop-loss|take-profit)/i.test(text);
  const sectionMarkers = (text.match(/(^|\n)\s*(#{1,3}\s*)?\*{0,2}[А-ЯA-Z][^:\n]{2,40}:?/g) || []).length;
  const shortReply = cleaned.length < 260;
  const tooShallowForContext = hasAnalysisContext && cleaned.length < 650 && sectionMarkers < 3;
  return (hasOnlyIntroTone && !hasBulletsOrSteps) || (shortReply && !hasActionWords) || tooShallowForContext;
};

const parseContextField = (context: string, label: string) => {
  const escaped = label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const regex = new RegExp(`^\\s*-?\\s*${escaped}:\\s*(.+)$`, 'im');
  const match = context.match(regex);
  return match?.[1]?.trim() || '';
};

const parseContextFieldAny = (context: string, labels: string[]) => {
  for (const label of labels) {
    const value = parseContextField(context, label);
    if (value) {
      return value;
    }
  }
  return '';
};

const buildInvestorFallbackReply = (context: string, message: string) => {
  const action = parseContextFieldAny(context, ['Действие', 'Action']) || 'wait';
  const confidence = parseContextFieldAny(context, ['Уверенность', 'Confidence']) || '—';
  const riskLevel = parseContextFieldAny(context, ['Уровень риска', 'Risk level']) || '—';
  const entryPlan = parseContextFieldAny(context, ['План входа', 'Entry plan']) || 'Вход частями после подтверждения сигнала.';
  const exitPlan = parseContextFieldAny(context, ['План выхода', 'Exit plan']) || 'Определи stop-loss и take-profit заранее.';
  const basePnl = parseContextField(context, 'Базовый PnL') || '—';
  const pnlRange = parseContextField(context, 'Оценка PnL') || '—';
  const logistic = parseContextFieldAny(context, ['Вероятность роста', 'Logistic Up Probability']) || '—';
  const regression = parseContextFieldAny(context, ['Ожидаемая доходность', 'Regression Expected Return']) || '—';
  const ticker = parseContextField(context, 'Тикер') || 'актив';

  return [
    `**Разбор по ${ticker}**`,
    '',
    `1. **Итоговый сигнал:** ${action.toUpperCase()} при уверенности ${confidence} и уровне риска ${riskLevel}.`,
    `2. **ML-картина:** вероятность роста ${logistic}, ожидаемая доходность по регрессии ${regression}.`,
    `3. **Деньги:** базовый PnL ${basePnl}, рабочий диапазон ${pnlRange}.`,
    `4. **Что делать сейчас:** ${entryPlan}`,
    `5. **Контроль риска:** ${exitPlan}`,
    `6. **Что отслеживать:** смену action/confidence, пробой ключевых уровней, новости по активу, расхождение фактической цены с базовым сценарием.`,
    '',
    `По вопросу "${truncateText(message, 120)}": анализ выглядит пригодным как база для решения, но вход лучше делать только с заранее заданными stop-loss, take-profit и датой пересмотра.`
  ].join('\n');
};

const buildCompanyFallbackReply = (context: string, message: string) => {
  const company = parseContextField(context, 'Компания') || 'компания';
  const readiness = parseContextFieldAny(context, ['Готовность', 'Readiness']) || 'medium';
  const confidence = parseContextFieldAny(context, ['Уверенность', 'Confidence']) || '—';
  const recommendation =
    parseContextFieldAny(context, ['Рекомендация', 'Recommendation']) || 'Сфокусироваться на улучшении метрик перед активным раундом.';
  const summary = parseContextFieldAny(context, ['Резюме', 'Summary']) || 'Контекст анализа недоступен полностью.';
  const revenueGrowth = parseContextFieldAny(context, ['Рост выручки', 'Revenue growth']) || '—';
  const ebitdaMargin = parseContextFieldAny(context, ['Маржа EBITDA', 'EBITDA margin']) || '—';
  const debtEquity = parseContextFieldAny(context, ['Долг/капитал', 'Debt/Equity']) || '—';
  const runway = parseContextField(context, 'Runway') || '—';
  const valuationRange = parseContextFieldAny(context, ['Диапазон оценки', 'Valuation range']) || '—';
  const actionPlan = parseContextFieldAny(context, ['План действий', 'Action plan']) || 'Подготовить roadmap улучшения KPI на 30 дней.';

  return [
    `**Разбор по ${company}**`,
    '',
    `1. **Готовность к инвестициям:** ${readiness.toUpperCase()} при уверенности ${confidence}.`,
    `2. **Метрики:** рост выручки ${revenueGrowth}, маржа EBITDA ${ebitdaMargin}, долг/капитал ${debtEquity}, runway ${runway}.`,
    `3. **Оценка:** ${valuationRange}.`,
    `4. **Главный риск:** волатильность метрик и риск недостижения KPI перед раундом.`,
    `5. **Что делать сейчас:** ${recommendation}`,
    `6. **План:** ${actionPlan}`,
    '',
    `Итог: ${summary}. По вопросу "${truncateText(message, 120)}" фокус должен быть на доказуемости роста, маржинальности и runway.`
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
      timeoutMs: 18_000,
      maxOutputTokens: 1800,
      temperature: 0.5,
      backoffMs: 350
    },
    {
      systemInstruction: `${baseSystemInstruction}\n\nОтвет строго в структуре:\n1) Вывод\n2) Риски\n3) Действия на сейчас\n4) План на 7-30 дней\n5) Что отслеживать`,
      history: preparedHistory.slice(-6),
      message: shortMessage,
      timeoutMs: 16_000,
      maxOutputTokens: 1400,
      temperature: 0.4,
      backoffMs: 550
    },
    {
      systemInstruction: `${baseSystemInstruction}\n\nКритично: дай завершенный ответ. Не обрывай предложение. Только вывод, риски и конкретные шаги.`,
      history: preparedHistory.slice(-4),
      message: shortMessage,
      timeoutMs: 12_000,
      maxOutputTokens: 1000,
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
      const finishReason = payload.candidates?.[0]?.finishReason;
      if (finishReason === 'MAX_TOKENS') {
        lastError = new Error('GEMINI_TRUNCATED_RESPONSE');
        if (index < attempts.length - 1) {
          if (attempt.backoffMs > 0) {
            const elapsed = Date.now() - startedAt;
            const remaining = OVERALL_DEADLINE_MS - elapsed;
            if (remaining > attempt.backoffMs + 800) {
              await waitMs(attempt.backoffMs);
            }
          }
          continue;
        }
        break;
      }

      if (!text) {
        throw new Error('GEMINI_EMPTY_RESPONSE');
      }

      const lowValueReply = isLowValueReply(text, Boolean(params.analysisContext));
      if (lowValueReply) {
        lastError = new Error('GEMINI_LOW_VALUE_RESPONSE');
        if (index < attempts.length - 1) {
          if (attempt.backoffMs > 0) {
            const elapsed = Date.now() - startedAt;
            const remaining = OVERALL_DEADLINE_MS - elapsed;
            if (remaining > attempt.backoffMs + 800) {
              await waitMs(attempt.backoffMs);
            }
          }
          continue;
        }
        break;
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

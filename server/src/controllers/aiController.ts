import { Request, Response } from 'express';
import { generateGeminiChatReply } from '../services/geminiService';
import { AiChatHistoryItem, AiChatRequestBody } from '../types/ai';

const MAX_MESSAGE_LENGTH = 2000;
const MAX_HISTORY_ITEMS = 8;
const MAX_HISTORY_TEXT_LENGTH = 900;
const MAX_ANALYSIS_CONTEXT_LENGTH = 5000;

const sanitizeHistoryItem = (value: unknown): AiChatHistoryItem | null => {
  if (!value || typeof value !== 'object') {
    return null;
  }

  const item = value as Record<string, unknown>;
  const role = item.role === 'assistant' ? 'assistant' : item.role === 'user' ? 'user' : null;
  const rawText = typeof item.text === 'string' ? item.text.trim() : '';
  const text = rawText.replace(/\s+/g, ' ').slice(0, MAX_HISTORY_TEXT_LENGTH);
  if (!role || !text) {
    return null;
  }

  return {
    role,
    text: text.slice(0, MAX_MESSAGE_LENGTH)
  };
};

const parseHistory = (value: unknown) => {
  if (!Array.isArray(value)) {
    return [] as AiChatHistoryItem[];
  }

  const prepared = value
    .map(sanitizeHistoryItem)
    .filter((item): item is AiChatHistoryItem => Boolean(item))
    .slice(-MAX_HISTORY_ITEMS);

  const deduped: AiChatHistoryItem[] = [];
  for (const item of prepared) {
    const previous = deduped[deduped.length - 1];
    if (previous && previous.role === item.role && previous.text === item.text) {
      continue;
    }
    deduped.push(item);
  }

  return deduped;
};

export const chatWithAi = async (req: Request, res: Response) => {
  if (!req.user) {
    return res.status(401).json({ message: 'Не авторизован' });
  }

  const body = req.body as AiChatRequestBody;
  const message = typeof body.message === 'string' ? body.message.trim() : '';
  const history = parseHistory(body.history);
  const rawContext =
    (typeof body.analysisContext === 'string' && body.analysisContext) ||
    (typeof body.investorAnalysisContext === 'string' && body.investorAnalysisContext) ||
    (typeof body.companyAnalysisContext === 'string' && body.companyAnalysisContext) ||
    '';
  const analysisContext = rawContext.trim()
    ? rawContext.trim().slice(0, MAX_ANALYSIS_CONTEXT_LENGTH)
    : undefined;

  if (!message) {
    return res.status(400).json({ message: 'Введи вопрос для AI-чата' });
  }
  if (message.length > MAX_MESSAGE_LENGTH) {
    return res.status(400).json({ message: `Вопрос слишком длинный (максимум ${MAX_MESSAGE_LENGTH} символов)` });
  }

  try {
    const result = await generateGeminiChatReply({
      message,
      history,
      analysisContext,
      userRole: req.user.role,
      userPlan: req.user.plan
    });

    return res.status(200).json(result);
  } catch (error) {
    if (error instanceof Error && error.message === 'GEMINI_API_KEY_MISSING') {
      return res.status(503).json({ message: 'AI-чат временно недоступен: не настроен GEMINI_API_KEY на сервере' });
    }

    if (error instanceof Error && error.message.startsWith('GEMINI_API_ERROR:')) {
      return res.status(502).json({
        message: `Gemini API error: ${error.message.replace('GEMINI_API_ERROR:', '')}`
      });
    }

    if (error instanceof Error && error.name === 'AbortError') {
      return res.status(504).json({ message: 'AI-чат не успел ответить. Попробуй еще раз.' });
    }

    return res.status(502).json({ message: 'Не удалось получить ответ от AI-чата' });
  }
};

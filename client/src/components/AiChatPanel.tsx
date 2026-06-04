import { KeyboardEvent, useEffect, useMemo, useRef, useState } from 'react';
import { aiChatRequest } from '../lib/authApi';
import { AiChatHistoryItem } from '../types/ai';
import { UserPlan, UserRole } from '../types/auth';

type Props = {
  token: string;
  role: UserRole;
  plan: UserPlan;
  analysisContext?: string;
};

const GREETING_BY_ROLE: Record<UserRole, string> = {
  investor:
    'Привет! Я ИИ-ассистент. Могу помочь с тикерами, риском, горизонтом, диверсификацией и разбором результата анализа.',
  company:
    'Привет! Я ИИ-ассистент. Могу помочь с метриками компании, фандрайзингом, подготовкой к встрече с инвесторами и рисками.'
};

const renderInlineMarkdown = (text: string) =>
  text.split(/(\*\*[^*]+\*\*)/g).map((part, index) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={`${part}-${index}`} className="font-semibold text-white">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return part;
  });

const FormattedChatMessage = ({ text }: { text: string }) => {
  const lines = text.replace(/\r\n/g, '\n').split('\n');

  return (
    <div className="space-y-2 leading-relaxed">
      {lines.map((line, index) => {
        const trimmed = line.trim();
        if (!trimmed) {
          return <div key={`space-${index}`} className="h-1" />;
        }

        const heading = trimmed.match(/^#{1,3}\s+(.+)$/);
        if (heading) {
          return (
            <p key={`heading-${index}`} className="pt-1 text-sm font-semibold text-white">
              {renderInlineMarkdown(heading[1])}
            </p>
          );
        }

        const numbered = trimmed.match(/^(\d+)[).]\s+(.+)$/);
        if (numbered) {
          return (
            <div key={`numbered-${index}`} className="grid grid-cols-[1.5rem_1fr] gap-2">
              <span className="text-right text-cyan-200">{numbered[1]}.</span>
              <p>{renderInlineMarkdown(numbered[2])}</p>
            </div>
          );
        }

        const bullet = trimmed.match(/^[-•]\s+(.+)$/);
        if (bullet) {
          return (
            <div key={`bullet-${index}`} className="grid grid-cols-[1rem_1fr] gap-2">
              <span className="text-cyan-200">•</span>
              <p>{renderInlineMarkdown(bullet[1])}</p>
            </div>
          );
        }

        return <p key={`paragraph-${index}`}>{renderInlineMarkdown(trimmed)}</p>;
      })}
    </div>
  );
};

const AiChatPanel = ({ token, role, plan, analysisContext }: Props) => {
  const greeting = useMemo(() => GREETING_BY_ROLE[role], [role]);
  const [messages, setMessages] = useState<AiChatHistoryItem[]>([{ role: 'assistant', text: greeting }]);
  const [draft, setDraft] = useState('');
  const [isSending, setIsSending] = useState(false);
  const [error, setError] = useState('');
  const [modelUsed, setModelUsed] = useState('');
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const sendingLockRef = useRef(false);
  const lastSentRef = useRef<{ text: string; at: number } | null>(null);
  const watchdogRef = useRef<number | null>(null);

  useEffect(() => {
    setMessages([{ role: 'assistant', text: greeting }]);
    setError('');
    setModelUsed('');
  }, [greeting, analysisContext]);

  useEffect(() => {
    if (!scrollRef.current) {
      return;
    }
    scrollRef.current.scrollTo({
      top: scrollRef.current.scrollHeight,
      behavior: 'smooth'
    });
  }, [messages, isSending]);

  useEffect(
    () => () => {
      if (watchdogRef.current !== null) {
        window.clearTimeout(watchdogRef.current);
      }
    },
    []
  );

  const sendMessage = async () => {
    const question = draft.trim();
    if (!question || isSending || sendingLockRef.current) {
      return;
    }

    if (!token) {
      setError('Токен сессии не найден. Перезайди в аккаунт.');
      return;
    }

    const previous = lastSentRef.current;
    const now = Date.now();
    if (previous && previous.text === question && now - previous.at < 2500) {
      return;
    }

    const userMessage: AiChatHistoryItem = { role: 'user', text: question };
    const history = messages.slice(-10);
    sendingLockRef.current = true;
    lastSentRef.current = { text: question, at: now };
    if (watchdogRef.current !== null) {
      window.clearTimeout(watchdogRef.current);
      watchdogRef.current = null;
    }
    watchdogRef.current = window.setTimeout(() => {
      setIsSending(false);
      sendingLockRef.current = false;
      setError('ИИ-чат отвечает слишком долго. Попробуй еще раз.');
    }, 65_000);

    setMessages((prev) => [...prev, userMessage]);
    setDraft('');
    setError('');
    setIsSending(true);

    try {
      const response = await aiChatRequest(token, {
        message: question,
        history,
        analysisContext
      });
      setMessages((prev) => [...prev, { role: 'assistant', text: response.reply }]);
      setModelUsed(response.model);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Не удалось получить ответ');
    } finally {
      setIsSending(false);
      sendingLockRef.current = false;
      if (watchdogRef.current !== null) {
        window.clearTimeout(watchdogRef.current);
        watchdogRef.current = null;
      }
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      void sendMessage();
    }
  };

  return (
    <section className="rounded-3xl border border-white/10 bg-slate-900/70 p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs uppercase tracking-[0.24em] text-cyan-300">ИИ-чат</p>
          <h3 className="mt-1 text-xl font-semibold text-white">Вопросы и ответы</h3>
        </div>
        <div className="flex items-center gap-2">
          <span className="rounded-lg border border-white/15 bg-slate-950/40 px-2 py-1 text-xs text-slate-300">
            План: {plan.toUpperCase()}
          </span>
          <span
            className={`rounded-lg border px-2 py-1 text-xs ${
              analysisContext
                ? 'border-emerald-400/30 bg-emerald-400/10 text-emerald-200'
                : 'border-amber-400/30 bg-amber-400/10 text-amber-200'
            }`}
          >
            {analysisContext ? 'Контекст анализа: подключен' : 'Контекст анализа: нет'}
          </span>
          <button
            type="button"
            onClick={() => {
              setMessages([{ role: 'assistant', text: greeting }]);
              setError('');
              setModelUsed('');
            }}
            className="rounded-lg border border-white/20 px-3 py-1.5 text-xs text-white hover:border-white/40"
          >
            Очистить
          </button>
        </div>
      </div>

      <div
        ref={scrollRef}
        className="mt-4 max-h-[calc(100vh-24rem)] min-h-64 space-y-3 overflow-y-auto rounded-xl border border-white/10 bg-slate-950/40 p-3"
      >
        {messages.map((item, index) => (
          <div
            key={`${item.role}-${index}`}
            className={`rounded-xl px-3 py-2 text-sm ${
              item.role === 'assistant'
                ? 'border border-cyan-300/20 bg-cyan-400/10 text-cyan-50'
                : 'border border-white/10 bg-slate-900/80 text-slate-100'
            }`}
          >
            <p className="mb-1 text-xs uppercase tracking-wide text-slate-300">
              {item.role === 'assistant' ? 'ИИ' : 'Вы'}
            </p>
            <FormattedChatMessage text={item.text} />
          </div>
        ))}
        {isSending ? (
          <div className="rounded-xl border border-cyan-300/20 bg-cyan-400/10 px-3 py-2 text-sm text-cyan-100">
            ИИ печатает...
          </div>
        ) : null}
      </div>

      {modelUsed ? <p className="mt-2 text-xs text-slate-400">Модель: {modelUsed}</p> : null}
      {error ? <p className="mt-2 text-sm text-rose-300">{error}</p> : null}

      <div className="mt-3">
        <textarea
          rows={3}
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={onKeyDown}
          placeholder="Задай вопрос по инвестициям, рискам, аналитике или фандрайзингу..."
          className="w-full rounded-xl border border-white/15 bg-slate-950/60 px-3 py-2 text-white outline-none ring-cyan-400 transition focus:ring-2"
        />
        <div className="mt-2 flex items-center justify-between">
          <p className="text-xs text-slate-400">Enter — отправить, Shift+Enter — новая строка</p>
          <button
            type="button"
            onClick={sendMessage}
            disabled={isSending || !draft.trim()}
            className="rounded-xl bg-cyan-500 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-cyan-400 disabled:cursor-not-allowed disabled:opacity-70"
          >
            {isSending ? 'Отправляем...' : 'Отправить'}
          </button>
        </div>
      </div>
    </section>
  );
};

export default AiChatPanel;

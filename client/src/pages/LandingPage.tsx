import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import PublicTopNav from '../components/PublicTopNav';
import { marketNewsRequest, marketOverviewRequest } from '../lib/authApi';
import { getToken } from '../lib/authStorage';
import { MarketMoverItem, MarketNewsItem } from '../types/market';

type Plan = {
  title: string;
  audience: string;
  price: string;
  description: string;
  features: string[];
  accent: string;
};

const plans: Plan[] = [
  {
    title: 'Free Insight',
    audience: 'Для начинающих',
    price: 'Бесплатно',
    description: 'Быстрый ответ по активу: базовая оценка, краткий обзор рисков и мини-рекомендация.',
    features: ['Короткая сводка по запросу', 'Базовые сигналы рынка', 'Мини-рекомендации без глубокой аналитики'],
    accent: 'from-cyan-500/20 to-sky-500/10'
  },
  {
    title: 'Investor Pro',
    audience: 'Для инвесторов',
    price: '$29 / месяц',
    description: 'Продвинутая аналитика с учетом цены, трендов, волатильности и внешнего новостного фона.',
    features: [
      'Технический + фундаментальный анализ',
      'Сценарии «когда купить / подождать / продать»',
      'Сигналы по новостям: ЦБ, война, технологии, события компании'
    ],
    accent: 'from-indigo-500/25 to-violet-500/15'
  },
  {
    title: 'B2B Showcase',
    audience: 'Для компаний',
    price: 'Индивидуально',
    description: 'Витрина компании для инвесторов с единой страницей метрик и экспортом PDF-отчетов.',
    features: [
      'Загрузка отчетности, P/E, дивидендов и рисков',
      'Инвестор видит все ключевые метрики в одном месте',
      'PDF-отчеты и заявки на встречу прямо в платформе'
    ],
    accent: 'from-emerald-500/25 to-teal-500/15'
  }
];

const fallbackGainers: MarketMoverItem[] = [
  {
    symbol: 'NVDA',
    name: 'NVIDIA Corporation',
    price: 0,
    change: 0,
    changePercent: 0,
    volume: 0,
    avgVolume3m: 0,
    marketCap: 0,
    peRatio: 0
  },
  {
    symbol: 'SMCI',
    name: 'Super Micro Computer',
    price: 0,
    change: 0,
    changePercent: 0,
    volume: 0,
    avgVolume3m: 0,
    marketCap: 0,
    peRatio: 0
  },
  {
    symbol: 'AMD',
    name: 'Advanced Micro Devices',
    price: 0,
    change: 0,
    changePercent: 0,
    volume: 0,
    avgVolume3m: 0,
    marketCap: 0,
    peRatio: 0
  }
];

const earningsEvents = [
  { date: 'MAY 20', symbol: 'NVDA', company: 'NVIDIA Corporation' },
  { date: 'MAY 21', symbol: 'WMT', company: 'Walmart Inc.' },
  { date: 'JUN 02', symbol: 'NIO', company: 'NIO Inc.' },
  { date: 'JUN 05', symbol: 'BULL', company: 'Webull Corporation' }
];

const usd = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const signed = (value: number) => `${value >= 0 ? '+' : ''}${value.toFixed(2)}`;

const formatAgo = (value: string) => {
  const timestamp = new Date(value).getTime();
  if (!Number.isFinite(timestamp)) {
    return value;
  }
  const diffMin = Math.round((Date.now() - timestamp) / 60000);
  if (diffMin < 60) {
    return `${diffMin}м назад`;
  }
  const diffHour = Math.round(diffMin / 60);
  if (diffHour < 24) {
    return `${diffHour}ч назад`;
  }
  return `${Math.round(diffHour / 24)}д назад`;
};

const LandingPage = () => {
  const isAuthorized = Boolean(getToken());
  const [gainers, setGainers] = useState<MarketMoverItem[]>([]);
  const [news, setNews] = useState<MarketNewsItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    setIsLoading(true);
    Promise.all([marketOverviewRequest().catch(() => null), marketNewsRequest(8).catch(() => null)])
      .then(([overview, newsPayload]) => {
        if (overview?.topGainers?.length) {
          setGainers(overview.topGainers.slice(0, 5));
        }
        if (newsPayload?.news?.length) {
          setNews(newsPayload.news.slice(0, 6));
        }
      })
      .finally(() => setIsLoading(false));
  }, []);

  const gainersList = gainers.length ? gainers : fallbackGainers;
  const topNews = useMemo(() => news.slice(0, 3), [news]);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute left-[-10%] top-[-20%] h-96 w-96 rounded-full bg-cyan-500/20 blur-3xl" />
        <div className="absolute bottom-[-15%] right-[-8%] h-[28rem] w-[28rem] rounded-full bg-indigo-500/20 blur-3xl" />
      </div>

      <div className="relative mx-auto flex min-h-screen w-full max-w-7xl flex-col px-4 pb-10 pt-6 sm:px-6 lg:px-8">
        <PublicTopNav active="home" />

        <main className="mt-10 flex flex-col gap-8">
          <section className="grid gap-6 xl:grid-cols-[1.05fr_0.95fr]">
            <div className="rounded-3xl border border-white/10 bg-slate-900/75 p-6">
              <p className="text-xs uppercase tracking-[0.24em] text-cyan-300">RiskVision</p>
              <h1 className="mt-2 text-4xl font-black leading-tight text-white sm:text-5xl">
                Платформа для оценки инвестиционных рисков
              </h1>
              <p className="mt-4 max-w-2xl text-base text-slate-300">
                RiskVision собирает рыночные данные, мировые финансовые новости и ML-сигналы в одном окне. В итоге ты
                получаешь понятное решение: входить, ждать или сокращать риск.
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                <Link
                  to="/news"
                  className="rounded-xl bg-cyan-500 px-5 py-2.5 text-sm font-semibold text-slate-950 transition hover:bg-cyan-400"
                >
                  Смотреть новости рынка
                </Link>
                <Link
                  to="/market"
                  className="rounded-xl border border-white/20 px-5 py-2.5 text-sm font-semibold text-white transition hover:border-white/45"
                >
                  Открыть рынок
                </Link>
              </div>
            </div>

            <div className="rounded-3xl border border-white/10 bg-slate-900/75 p-5">
              <p className="text-2xl font-bold text-white">Earnings events</p>
              <p className="mt-1 text-sm text-slate-400">Ближайшие отчеты компаний</p>
              <div className="mt-4 space-y-3">
                {earningsEvents.map((event) => (
                  <div key={`${event.date}-${event.symbol}`} className="flex items-start gap-4 rounded-xl border border-white/10 bg-slate-950/50 p-3">
                    <div className="min-w-[62px] rounded-lg border border-white/10 bg-slate-900 px-2 py-2 text-center">
                      <p className="text-[11px] text-slate-400">{event.date.split(' ')[0]}</p>
                      <p className="text-2xl font-bold text-white">{event.date.split(' ')[1]}</p>
                    </div>
                    <div>
                      <p className="text-xl font-semibold text-cyan-200">{event.symbol}</p>
                      <p className="text-sm text-slate-300">{event.company}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </section>

          <section className="grid gap-4 md:grid-cols-3">
            <article className="rounded-2xl border border-white/10 bg-slate-900/70 p-5">
              <p className="text-sm font-semibold text-white">Что делает система</p>
              <p className="mt-2 text-sm text-slate-300">Автоматически собирает цену, тренды, волатильность и новостной фон.</p>
            </article>
            <article className="rounded-2xl border border-white/10 bg-slate-900/70 p-5">
              <p className="text-sm font-semibold text-white">Что ты получаешь</p>
              <p className="mt-2 text-sm text-slate-300">Понятный вывод с риском, сценариями и денежной оценкой прибыли/убытка.</p>
            </article>
            <article className="rounded-2xl border border-white/10 bg-slate-900/70 p-5">
              <p className="text-sm font-semibold text-white">Кому подходит</p>
              <p className="mt-2 text-sm text-slate-300">Инвесторам для анализа активов и компаниям для подготовки к фандрайзингу.</p>
            </article>
          </section>

          <section className="grid gap-4 xl:grid-cols-[1.1fr_0.9fr]">
            <div className="rounded-3xl border border-white/10 bg-slate-900/70 p-5">
              <div className="flex items-center justify-between">
                <h2 className="text-2xl font-bold text-white">Растущие акции</h2>
                <Link to="/market" className="text-sm text-cyan-300 hover:text-cyan-200">
                  Весь рынок →
                </Link>
              </div>
              <div className="mt-4 overflow-hidden rounded-xl border border-white/10">
                <table className="w-full text-left text-sm text-slate-200">
                  <thead className="bg-slate-900 text-slate-300">
                    <tr>
                      <th className="px-3 py-2">Symbol</th>
                      <th className="px-3 py-2">Company</th>
                      <th className="px-3 py-2">Price</th>
                      <th className="px-3 py-2">Change %</th>
                    </tr>
                  </thead>
                  <tbody>
                    {gainersList.map((item) => (
                      <tr key={`gainer-${item.symbol}`} className="border-t border-white/10 bg-slate-950/40">
                        <td className="px-3 py-2 font-semibold text-cyan-200">{item.symbol}</td>
                        <td className="px-3 py-2">{item.name}</td>
                        <td className="px-3 py-2">{item.price > 0 ? usd.format(item.price) : '—'}</td>
                        <td className="px-3 py-2 font-semibold text-emerald-300">{signed(item.changePercent)}%</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              {isLoading ? <p className="mt-2 text-xs text-slate-400">Обновляем котировки...</p> : null}
            </div>

            <div className="rounded-3xl border border-white/10 bg-slate-900/70 p-5">
              <div className="flex items-center justify-between">
                <h2 className="text-2xl font-bold text-white">Последние новости</h2>
                <Link to="/news" className="text-sm text-cyan-300 hover:text-cyan-200">
                  Вся лента →
                </Link>
              </div>
              <div className="mt-4 space-y-3">
                {(topNews.length ? topNews : []).map((item) => (
                  <a
                    key={`${item.url}-${item.publishedAt}`}
                    href={item.url}
                    target="_blank"
                    rel="noreferrer"
                    className="block rounded-xl border border-white/10 bg-slate-950/50 p-3 transition hover:border-cyan-300/40"
                  >
                    <p className="text-base font-semibold text-white">{item.title}</p>
                    <p className="mt-1 text-xs text-slate-400">
                      {item.source} · {formatAgo(item.publishedAt)}
                    </p>
                  </a>
                ))}
                {!isLoading && topNews.length === 0 ? (
                  <p className="rounded-xl border border-white/10 bg-slate-950/50 p-3 text-sm text-slate-300">
                    Новости временно недоступны. Открой страницу новостей и обнови позже.
                  </p>
                ) : null}
              </div>
            </div>
          </section>

          <section className="rounded-3xl border border-white/10 bg-slate-900/70 p-6">
            <p className="text-xs uppercase tracking-[0.24em] text-cyan-300">Почему RiskVision</p>
            <h2 className="mt-2 text-3xl font-bold text-white">Почему стоит пользоваться системой</h2>
            <div className="mt-4 grid gap-3 md:grid-cols-2">
              <div className="rounded-xl border border-white/10 bg-slate-950/45 p-4">
                <p className="font-semibold text-white">1) Экономия времени</p>
                <p className="mt-1 text-sm text-slate-300">Не нужно проверять 10 сайтов: рынок, новости и анализ уже собраны в одном месте.</p>
              </div>
              <div className="rounded-xl border border-white/10 bg-slate-950/45 p-4">
                <p className="font-semibold text-white">2) Решения в цифрах</p>
                <p className="mt-1 text-sm text-slate-300">Система показывает не только проценты, но и денежный эффект для твоей суммы.</p>
              </div>
              <div className="rounded-xl border border-white/10 bg-slate-950/45 p-4">
                <p className="font-semibold text-white">3) Контроль риска</p>
                <p className="mt-1 text-sm text-slate-300">Понятные уровни риска, сценарии и точки пересмотра позиции.</p>
              </div>
              <div className="rounded-xl border border-white/10 bg-slate-950/45 p-4">
                <p className="font-semibold text-white">4) Для инвестора и компании</p>
                <p className="mt-1 text-sm text-slate-300">
                  Инвестор получает анализ активов, компания — структурированную витрину для инвесторов.
                </p>
              </div>
            </div>
          </section>

          <section id="plans" className="space-y-5">
            <div>
              <p className="text-xs uppercase tracking-[0.24em] text-cyan-300">Тарифы</p>
              <h2 className="mt-2 text-3xl font-bold text-white sm:text-4xl">Планы под разные роли</h2>
            </div>
            <div className="grid gap-4 lg:grid-cols-3">
              {plans.map((plan) => (
                <article
                  key={plan.title}
                  className={`rounded-3xl border border-white/10 bg-gradient-to-b ${plan.accent} p-5 backdrop-blur`}
                >
                  <div className="mb-5 flex items-start justify-between gap-3">
                    <div>
                      <p className="text-xs uppercase tracking-[0.2em] text-slate-300">{plan.audience}</p>
                      <h3 className="mt-2 text-2xl font-bold text-white">{plan.title}</h3>
                    </div>
                    <span className="rounded-xl border border-white/20 px-3 py-1 text-sm text-white">{plan.price}</span>
                  </div>
                  <p className="text-sm text-slate-200">{plan.description}</p>
                  <ul className="mt-5 space-y-2 text-sm text-slate-100">
                    {plan.features.map((item) => (
                      <li key={item} className="rounded-xl border border-white/15 bg-slate-900/45 px-3 py-2">
                        {item}
                      </li>
                    ))}
                  </ul>
                </article>
              ))}
            </div>
          </section>
        </main>

        <footer className="mt-12 border-t border-white/10 pt-6 text-sm text-slate-400">
          <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
            <p>© {new Date().getFullYear()} RiskVision</p>
            <p>Инвестиционная аналитика с фокусом на риск и прозрачность решений.</p>
          </div>
        </footer>
      </div>
    </div>
  );
};

export default LandingPage;

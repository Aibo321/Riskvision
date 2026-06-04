import { useEffect, useMemo, useState } from 'react';
import PublicTopNav from '../components/PublicTopNav';
import { marketNewsRequest } from '../lib/authApi';
import { MarketNewsCategory, MarketNewsItem } from '../types/market';

const categoryTabs: Array<{ key: 'all' | MarketNewsCategory; label: string }> = [
  { key: 'all', label: 'Все новости' },
  { key: 'market', label: 'Рынок' },
  { key: 'macro', label: 'Макро' },
  { key: 'geopolitics', label: 'Геополитика' }
];

const impactStyles = {
  low: 'border-cyan-400/30 bg-cyan-400/10 text-cyan-200',
  medium: 'border-amber-400/30 bg-amber-400/10 text-amber-200',
  high: 'border-rose-400/30 bg-rose-400/10 text-rose-200'
} as const;

const categoryLabel: Record<MarketNewsCategory, string> = {
  macro: 'Макро',
  market: 'Рынок',
  geopolitics: 'Геополитика'
};

const formatTimeAgo = (value: string) => {
  const timestamp = new Date(value).getTime();
  if (!Number.isFinite(timestamp)) {
    return value;
  }
  const diffMs = Date.now() - timestamp;
  const minutes = Math.round(diffMs / (1000 * 60));
  if (minutes < 60) {
    return `${minutes}м назад`;
  }
  const hours = Math.round(minutes / 60);
  if (hours < 24) {
    return `${hours}ч назад`;
  }
  const days = Math.round(hours / 24);
  return `${days}д назад`;
};

const NewsPage = () => {
  const [items, setItems] = useState<MarketNewsItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeTab, setActiveTab] = useState<'all' | MarketNewsCategory>('all');

  useEffect(() => {
    setIsLoading(true);
    setError('');
    marketNewsRequest(30)
      .then((payload) => {
        setItems(payload.news);
      })
      .catch((requestError) => {
        setError(requestError instanceof Error ? requestError.message : 'Не удалось загрузить новости');
      })
      .finally(() => setIsLoading(false));
  }, []);

  const filtered = useMemo(
    () => (activeTab === 'all' ? items : items.filter((item) => item.category === activeTab)),
    [items, activeTab]
  );

  const featured = filtered[0];
  const latest = filtered.slice(1);

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute left-[-10%] top-[-20%] h-96 w-96 rounded-full bg-cyan-500/15 blur-3xl" />
        <div className="absolute bottom-[-15%] right-[-8%] h-[28rem] w-[28rem] rounded-full bg-indigo-500/15 blur-3xl" />
      </div>

      <div className="relative mx-auto w-full max-w-7xl px-4 pb-10 pt-6 sm:px-6 lg:px-8">
        <PublicTopNav active="news" />

        <main className="mt-8 space-y-6">
          <section className="rounded-3xl border border-white/10 bg-slate-900/70 p-6">
            <p className="text-xs uppercase tracking-[0.24em] text-cyan-300">Новости</p>
            <h1 className="mt-2 text-3xl font-bold text-white sm:text-4xl">Мировые финансовые новости</h1>
            <p className="mt-2 text-sm text-slate-300">
              Актуальная лента по рынкам, макроэкономике и геополитике, влияющей на активы.
            </p>
            <div className="mt-4 flex flex-wrap gap-2">
              {categoryTabs.map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setActiveTab(tab.key)}
                  className={`rounded-xl border px-3 py-1.5 text-xs font-semibold transition ${
                    activeTab === tab.key
                      ? 'border-cyan-300 bg-cyan-400/15 text-cyan-100'
                      : 'border-white/15 bg-slate-950/50 text-slate-300 hover:border-white/30'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </section>

          {isLoading ? (
            <div className="rounded-2xl border border-white/10 bg-slate-900/70 p-5 text-sm text-slate-300">
              Загружаем новости...
            </div>
          ) : error ? (
            <div className="rounded-2xl border border-rose-400/25 bg-rose-400/10 p-5 text-sm text-rose-200">{error}</div>
          ) : filtered.length === 0 ? (
            <div className="rounded-2xl border border-white/10 bg-slate-900/70 p-5 text-sm text-slate-300">
              По выбранному фильтру пока нет новостей.
            </div>
          ) : (
            <section className="grid gap-4 lg:grid-cols-[1.05fr_0.95fr]">
              {featured ? (
                <article className="rounded-3xl border border-white/10 bg-slate-900/70 p-5">
                  <div className="rounded-2xl border border-white/10 bg-gradient-to-br from-slate-800 to-slate-900 p-6">
                    <p className="text-xs uppercase tracking-[0.22em] text-cyan-300">Главная новость</p>
                    <h2 className="mt-3 text-3xl font-bold leading-tight text-white">{featured.title}</h2>
                    <p className="mt-3 text-sm text-slate-300">
                      {featured.source} · {formatTimeAgo(featured.publishedAt)} · {categoryLabel[featured.category]}
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <span className={`rounded-lg border px-2 py-1 text-xs ${impactStyles[featured.impact]}`}>
                        влияние: {featured.impact}
                      </span>
                    </div>
                    <a
                      href={featured.url}
                      target="_blank"
                      rel="noreferrer"
                      className="mt-5 inline-flex rounded-xl bg-cyan-500 px-4 py-2 text-sm font-semibold text-slate-950 transition hover:bg-cyan-400"
                    >
                      Открыть источник
                    </a>
                  </div>
                </article>
              ) : null}

              <div className="space-y-3">
                {latest.slice(0, 9).map((item) => (
                  <article key={`${item.url}-${item.publishedAt}`} className="rounded-2xl border border-white/10 bg-slate-900/70 p-4">
                    <a href={item.url} target="_blank" rel="noreferrer" className="text-lg font-semibold text-white hover:text-cyan-200">
                      {item.title}
                    </a>
                    <p className="mt-1 text-sm text-slate-400">
                      {item.source} · {formatTimeAgo(item.publishedAt)}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                      <span className="rounded-lg border border-white/15 bg-slate-950/50 px-2 py-1 text-xs text-slate-300">
                        {categoryLabel[item.category]}
                      </span>
                      <span className={`rounded-lg border px-2 py-1 text-xs ${impactStyles[item.impact]}`}>
                        влияние: {item.impact}
                      </span>
                    </div>
                  </article>
                ))}
              </div>
            </section>
          )}
        </main>
      </div>
    </div>
  );
};

export default NewsPage;

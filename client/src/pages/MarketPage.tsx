import { useEffect, useMemo, useState } from 'react';
import PublicTopNav from '../components/PublicTopNav';
import { marketOverviewRequest } from '../lib/authApi';
import { MarketMoverItem, MarketOverviewResponse } from '../types/market';

type BoardKey = 'mostActive' | 'trending' | 'topGainers' | 'topLosers';

const boardTabs: Array<{ key: BoardKey; label: string }> = [
  { key: 'mostActive', label: 'Самые активные' },
  { key: 'trending', label: 'В тренде' },
  { key: 'topGainers', label: 'Лидеры роста' },
  { key: 'topLosers', label: 'Лидеры снижения' }
];

const usd = new Intl.NumberFormat('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const compact = new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 2 });

const formatSigned = (value: number, digits = 2) => `${value >= 0 ? '+' : ''}${value.toFixed(digits)}`;

const changeClass = (value: number) => (value >= 0 ? 'text-emerald-300' : 'text-rose-300');

const asTableItems = (data: MarketOverviewResponse, key: BoardKey) => data[key] || [];

const MarketMiniList = ({ title, items }: { title: string; items: MarketMoverItem[] }) => (
  <section className="rounded-2xl border border-white/10 bg-slate-900/70 p-4">
    <h3 className="text-xl font-bold text-white">{title}</h3>
    <div className="mt-3 space-y-2">
      {items.slice(0, 6).map((item) => (
        <div key={`${title}-${item.symbol}`} className="flex items-center justify-between rounded-lg border border-white/10 bg-slate-950/40 px-3 py-2">
          <div>
            <p className="text-sm font-semibold text-cyan-200">{item.symbol}</p>
            <p className="text-xs text-slate-400">{item.name}</p>
          </div>
          <div className="text-right">
            <p className="text-sm text-slate-100">{usd.format(item.price)}</p>
            <p className={`text-sm font-semibold ${changeClass(item.changePercent)}`}>{formatSigned(item.changePercent)}%</p>
          </div>
        </div>
      ))}
    </div>
  </section>
);

const MarketPage = () => {
  const [payload, setPayload] = useState<MarketOverviewResponse | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeBoard, setActiveBoard] = useState<BoardKey>('mostActive');

  useEffect(() => {
    setIsLoading(true);
    setError('');
    marketOverviewRequest()
      .then((response) => setPayload(response))
      .catch((requestError) => {
        setError(requestError instanceof Error ? requestError.message : 'Не удалось загрузить рынок');
      })
      .finally(() => setIsLoading(false));
  }, []);

  const tableItems = useMemo(
    () => (payload ? asTableItems(payload, activeBoard) : []),
    [payload, activeBoard]
  );

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100">
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="absolute left-[-8%] top-[-20%] h-96 w-96 rounded-full bg-cyan-500/15 blur-3xl" />
        <div className="absolute bottom-[-15%] right-[-8%] h-[30rem] w-[30rem] rounded-full bg-indigo-500/15 blur-3xl" />
      </div>

      <div className="relative mx-auto w-full max-w-7xl px-4 pb-10 pt-6 sm:px-6 lg:px-8">
        <PublicTopNav active="market" />

        <main className="mt-8 space-y-6">
          <section className="rounded-3xl border border-white/10 bg-slate-900/70 p-6">
            <p className="text-xs uppercase tracking-[0.24em] text-cyan-300">Рынок</p>
            <h1 className="mt-2 text-3xl font-bold text-white sm:text-4xl">Горячие и популярные акции</h1>
            <p className="mt-2 text-sm text-slate-300">
              Текущие лидеры рынка: самые активные, трендовые, растущие и падающие активы.
            </p>
            {payload?.indices?.length ? (
              <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
                {payload.indices.map((indexItem) => (
                  <div key={indexItem.symbol} className="rounded-xl border border-white/10 bg-slate-950/45 p-3">
                    <p className="text-xs text-slate-400">{indexItem.symbol}</p>
                    <p className="mt-1 text-sm font-semibold text-white">{indexItem.name}</p>
                    <p className="mt-1 text-sm text-slate-200">{usd.format(indexItem.price)}</p>
                    <p className={`text-sm font-semibold ${changeClass(indexItem.changePercent)}`}>
                      {formatSigned(indexItem.change)} ({formatSigned(indexItem.changePercent)}%)
                    </p>
                  </div>
                ))}
              </div>
            ) : null}
          </section>

          {isLoading ? (
            <div className="rounded-2xl border border-white/10 bg-slate-900/70 p-5 text-sm text-slate-300">
              Загружаем рынок...
            </div>
          ) : error ? (
            <div className="rounded-2xl border border-rose-400/25 bg-rose-400/10 p-5 text-sm text-rose-200">{error}</div>
          ) : payload ? (
            <section className="grid gap-4 xl:grid-cols-[1.35fr_0.65fr]">
              <div className="rounded-3xl border border-white/10 bg-slate-900/70 p-4">
                <div className="flex flex-wrap gap-2">
                  {boardTabs.map((tab) => (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setActiveBoard(tab.key)}
                      className={`rounded-xl border px-3 py-1.5 text-sm font-semibold transition ${
                        activeBoard === tab.key
                          ? 'border-cyan-300 bg-cyan-400/15 text-cyan-100'
                          : 'border-white/15 bg-slate-950/50 text-slate-300 hover:border-white/30'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>

                <div className="mt-4 overflow-x-auto">
                  <table className="w-full min-w-[860px] text-left text-sm text-slate-200">
                    <thead>
                      <tr className="border-b border-white/10 text-slate-300">
                        <th className="px-3 py-2">Тикер</th>
                        <th className="px-3 py-2">Название</th>
                        <th className="px-3 py-2">Цена</th>
                        <th className="px-3 py-2">Изменение</th>
                        <th className="px-3 py-2">Изменение %</th>
                        <th className="px-3 py-2">Объем</th>
                        <th className="px-3 py-2">Средний объем 3М</th>
                        <th className="px-3 py-2">Капитализация</th>
                      </tr>
                    </thead>
                    <tbody>
                      {tableItems.map((item) => (
                        <tr key={`${activeBoard}-${item.symbol}`} className="border-b border-white/5 hover:bg-slate-950/40">
                          <td className="px-3 py-2 font-semibold text-cyan-200">{item.symbol}</td>
                          <td className="px-3 py-2">{item.name}</td>
                          <td className="px-3 py-2">{usd.format(item.price)}</td>
                          <td className={`px-3 py-2 ${changeClass(item.change)}`}>{formatSigned(item.change)}</td>
                          <td className={`px-3 py-2 font-semibold ${changeClass(item.changePercent)}`}>
                            {formatSigned(item.changePercent)}%
                          </td>
                          <td className="px-3 py-2">{compact.format(item.volume)}</td>
                          <td className="px-3 py-2">{compact.format(item.avgVolume3m)}</td>
                          <td className="px-3 py-2">{compact.format(item.marketCap)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="space-y-4">
                <MarketMiniList title="Лидеры роста" items={payload.topGainers} />
                <MarketMiniList title="Лидеры снижения" items={payload.topLosers} />
              </div>
            </section>
          ) : null}
        </main>
      </div>
    </div>
  );
};

export default MarketPage;

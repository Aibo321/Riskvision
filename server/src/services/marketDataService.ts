import { MarketIndexItem, MarketMoverItem, PublicMarketOverview } from '../types/market';

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));

const toNumber = (value: unknown): number | undefined => {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (value && typeof value === 'object' && 'raw' in value) {
    const raw = (value as { raw?: unknown }).raw;
    if (typeof raw === 'number' && Number.isFinite(raw)) {
      return raw;
    }
  }
  return undefined;
};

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

const toReturns = (prices: number[]) => {
  const returns: number[] = [];
  for (let index = 1; index < prices.length; index += 1) {
    const previous = prices[index - 1];
    const current = prices[index];
    if (previous > 0) {
      returns.push((current - previous) / previous);
    }
  }
  return returns;
};

const calculateEma = (values: number[], period: number) => {
  if (values.length === 0) {
    return 0;
  }

  const multiplier = 2 / (period + 1);
  let ema = values[0];
  for (let index = 1; index < values.length; index += 1) {
    ema = values[index] * multiplier + ema * (1 - multiplier);
  }
  return ema;
};

const calculateRsi14 = (prices: number[]) => {
  const returns = toReturns(prices);
  const recent = returns.slice(-14);
  if (recent.length < 14) {
    return 50;
  }

  const gains = recent.filter((value) => value > 0);
  const losses = recent.filter((value) => value < 0).map((value) => Math.abs(value));
  const avgGain = average(gains);
  const avgLoss = average(losses);
  if (avgLoss <= 1e-9) {
    return 100;
  }

  const rs = avgGain / avgLoss;
  return clamp(100 - 100 / (1 + rs), 0, 100);
};

const resolveYahooRange = (horizonDays: number) => {
  if (horizonDays <= 90) {
    return '6mo';
  }
  if (horizonDays <= 180) {
    return '1y';
  }
  if (horizonDays <= 365) {
    return '2y';
  }
  return '5y';
};

const tickerAliasMap: Record<string, string> = {
  SBER: 'SBER.ME',
  GAZP: 'GAZP.ME',
  LKOH: 'LKOH.ME',
  YDEX: 'YDEX.ME',
  TATN: 'TATN.ME',
  VTBR: 'VTBR.ME',
  BTC: 'BTC-USD',
  ETH: 'ETH-USD',
  SOL: 'SOL-USD',
  BNB: 'BNB-USD',
  XRP: 'XRP-USD',
  DOGE: 'DOGE-USD',
  ADA: 'ADA-USD'
};

const toTickerCandidates = (input: string) => {
  const normalized = input.trim().toUpperCase();
  const compact = normalized.replace(/\s+/g, '');
  if (!compact) {
    return [];
  }

  const candidates = new Set<string>([compact]);

  const alias = tickerAliasMap[compact];
  if (alias) {
    candidates.add(alias);
  }

  if (/^[A-Z]{2,6}$/.test(compact)) {
    candidates.add(`${compact}.ME`);
  }

  return Array.from(candidates);
};

const fetchJson = async <T>(url: string): Promise<T> => {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 9000);
  try {
    const response = await fetch(url, {
      method: 'GET',
      signal: controller.signal,
      headers: {
        'User-Agent': 'DiplomaPlatform/1.0'
      }
    });

    if (!response.ok) {
      throw new Error(`HTTP ${response.status}`);
    }

    return (await response.json()) as T;
  } finally {
    clearTimeout(timer);
  }
};

const fetchYahooPrices = async (symbol: string, range: string): Promise<number[]> => {
  const encodedSymbol = encodeURIComponent(symbol);
  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodedSymbol}?range=${range}&interval=1d`;
  const payload = await fetchJson<{
    chart?: {
      result?: Array<{
        indicators?: {
          quote?: Array<{
            close?: Array<number | null>;
          }>;
        };
      }>;
    };
  }>(url);

  const closes = payload.chart?.result?.[0]?.indicators?.quote?.[0]?.close || [];
  return closes.map((value) => Number(value)).filter((value) => Number.isFinite(value) && value > 0);
};

const fetchYahooSearchSymbols = async (query: string): Promise<string[]> => {
  const url = `https://query1.finance.yahoo.com/v1/finance/search?q=${encodeURIComponent(query)}&quotesCount=10&newsCount=0`;
  const payload = await fetchJson<{
    quotes?: Array<{
      symbol?: string;
      quoteType?: string;
      isYahooFinance?: boolean;
    }>;
  }>(url);

  const priority = (quoteType?: string) => {
    switch (quoteType) {
      case 'EQUITY':
        return 0;
      case 'ETF':
        return 1;
      case 'MUTUALFUND':
        return 2;
      case 'CRYPTOCURRENCY':
        return 3;
      default:
        return 10;
    }
  };

  const quotes = (payload.quotes || [])
    .filter((item) => item.symbol && item.isYahooFinance !== false)
    .sort((left, right) => priority(left.quoteType) - priority(right.quoteType));

  const symbols = new Set<string>();
  for (const quote of quotes) {
    if (quote.symbol) {
      symbols.add(quote.symbol.toUpperCase());
    }
  }
  return Array.from(symbols);
};

type YahooQuote = {
  symbol?: string;
  shortName?: string;
  longName?: string;
  regularMarketChange?: number;
  regularMarketChangePercent?: number;
  regularMarketPrice?: number;
  regularMarketVolume?: number;
  averageDailyVolume3Month?: number;
  marketCap?: number;
  trailingPE?: number;
};

const fetchYahooQuotes = async (symbols: string[]) => {
  const param = symbols.map((symbol) => encodeURIComponent(symbol)).join(',');
  const url = `https://query1.finance.yahoo.com/v7/finance/quote?symbols=${param}`;
  const payload = await fetchJson<{
    quoteResponse?: {
      result?: YahooQuote[];
    };
  }>(url);

  const quotes = payload.quoteResponse?.result || [];
  const mapped = new Map<string, YahooQuote>();
  for (const quote of quotes) {
    if (quote.symbol) {
      mapped.set(quote.symbol, quote);
    }
  }
  return mapped;
};

const fetchYahooFundamentals = async (symbol: string) => {
  const encodedSymbol = encodeURIComponent(symbol);
  const modules = encodeURIComponent('financialData,defaultKeyStatistics,summaryDetail,price');
  const url = `https://query1.finance.yahoo.com/v10/finance/quoteSummary/${encodedSymbol}?modules=${modules}`;
  const payload = await fetchJson<{
    quoteSummary?: {
      result?: Array<{
        financialData?: Record<string, unknown>;
        summaryDetail?: Record<string, unknown>;
        defaultKeyStatistics?: Record<string, unknown>;
      }>;
    };
  }>(url);

  const result = payload.quoteSummary?.result?.[0];
  return {
    financialData: result?.financialData || {},
    summaryDetail: result?.summaryDetail || {},
    defaultKeyStatistics: result?.defaultKeyStatistics || {}
  };
};

const toMoverItem = (quote: YahooQuote): MarketMoverItem | null => {
  const symbol = typeof quote.symbol === 'string' ? quote.symbol.trim().toUpperCase() : '';
  const price = typeof quote.regularMarketPrice === 'number' ? quote.regularMarketPrice : undefined;
  if (!symbol || price === undefined || !Number.isFinite(price)) {
    return null;
  }

  const change = typeof quote.regularMarketChange === 'number' && Number.isFinite(quote.regularMarketChange)
    ? quote.regularMarketChange
    : 0;
  const changePercent =
    typeof quote.regularMarketChangePercent === 'number' && Number.isFinite(quote.regularMarketChangePercent)
      ? quote.regularMarketChangePercent
      : 0;

  return {
    symbol,
    name: (quote.shortName || quote.longName || symbol).trim(),
    price: Number(price.toFixed(2)),
    change: Number(change.toFixed(2)),
    changePercent: Number(changePercent.toFixed(2)),
    volume:
      typeof quote.regularMarketVolume === 'number' && Number.isFinite(quote.regularMarketVolume)
        ? Math.round(quote.regularMarketVolume)
        : 0,
    avgVolume3m:
      typeof quote.averageDailyVolume3Month === 'number' && Number.isFinite(quote.averageDailyVolume3Month)
        ? Math.round(quote.averageDailyVolume3Month)
        : 0,
    marketCap:
      typeof quote.marketCap === 'number' && Number.isFinite(quote.marketCap) ? Math.round(quote.marketCap) : 0,
    peRatio: typeof quote.trailingPE === 'number' && Number.isFinite(quote.trailingPE) ? Number(quote.trailingPE.toFixed(2)) : 0
  };
};

const toIndexItem = (quote: YahooQuote, fallbackSymbol: string): MarketIndexItem | null => {
  const symbol = typeof quote.symbol === 'string' ? quote.symbol.trim().toUpperCase() : fallbackSymbol;
  const price = typeof quote.regularMarketPrice === 'number' ? quote.regularMarketPrice : undefined;
  if (price === undefined || !Number.isFinite(price)) {
    return null;
  }
  const change = typeof quote.regularMarketChange === 'number' && Number.isFinite(quote.regularMarketChange)
    ? quote.regularMarketChange
    : 0;
  const changePercent =
    typeof quote.regularMarketChangePercent === 'number' && Number.isFinite(quote.regularMarketChangePercent)
      ? quote.regularMarketChangePercent
      : 0;

  return {
    symbol,
    name: (quote.shortName || quote.longName || symbol).trim(),
    price: Number(price.toFixed(2)),
    change: Number(change.toFixed(2)),
    changePercent: Number(changePercent.toFixed(2))
  };
};

const fetchYahooScreenerList = async (screenId: string, count = 10): Promise<MarketMoverItem[]> => {
  const encodedId = encodeURIComponent(screenId);
  const url = `https://query1.finance.yahoo.com/v1/finance/screener/predefined/saved?count=${count}&scrIds=${encodedId}&formatted=false&lang=en-US&region=US`;
  const payload = await fetchJson<{
    finance?: {
      result?: Array<{
        quotes?: YahooQuote[];
      }>;
    };
  }>(url);
  const quotes = payload.finance?.result?.[0]?.quotes || [];
  return quotes.map(toMoverItem).filter((item): item is MarketMoverItem => Boolean(item));
};

const fetchYahooTrendingSymbols = async (): Promise<string[]> => {
  const url = 'https://query1.finance.yahoo.com/v1/finance/trending/US';
  const payload = await fetchJson<{
    finance?: {
      result?: Array<{
        quotes?: Array<{ symbol?: string }>;
      }>;
    };
  }>(url);

  const symbols = payload.finance?.result?.[0]?.quotes || [];
  return symbols
    .map((item) => (typeof item.symbol === 'string' ? item.symbol.trim().toUpperCase() : ''))
    .filter((item) => Boolean(item))
    .slice(0, 12);
};

export interface InvestorMarketSnapshot {
  source: string;
  resolvedTicker: string;
  companyName?: string;
  assetPrices: number[];
  marketPrices: number[];
  peRatio: number;
  epsGrowth: number;
  revenueGrowth: number;
  debtToEquity: number;
  roe: number;
  rsi: number;
  macd: number;
  sma20: number;
  sma50: number;
  companyNewsSentiment: number;
  globalNewsSentiment: number;
  centralBankShock: number;
  geopoliticalRisk: number;
}

const fetchWithFallbackScreeners = async (screenIds: string[], count: number) => {
  for (const screenId of screenIds) {
    try {
      const items = await fetchYahooScreenerList(screenId, count);
      if (items.length > 0) {
        return items;
      }
    } catch {
      continue;
    }
  }
  return [] as MarketMoverItem[];
};

export const getPublicMarketOverview = async (): Promise<PublicMarketOverview> => {
  const [mostActive, topGainers, topLosers, trendingSymbols, indexQuoteMap] = await Promise.all([
    fetchWithFallbackScreeners(['most_actives', 'MOST_ACTIVES'], 8),
    fetchWithFallbackScreeners(['day_gainers', 'DAY_GAINERS'], 8),
    fetchWithFallbackScreeners(['day_losers', 'DAY_LOSERS'], 8),
    fetchYahooTrendingSymbols().catch(() => []),
    fetchYahooQuotes(['^GSPC', '^IXIC', '^DJI', '^VIX']).catch(() => new Map<string, YahooQuote>())
  ]);

  const indices: MarketIndexItem[] = [];
  const sp500 = indexQuoteMap.get('^GSPC');
  if (sp500) {
    const item = toIndexItem(sp500, '^GSPC');
    if (item) {
      indices.push(item);
    }
  }
  const nasdaq = indexQuoteMap.get('^IXIC');
  if (nasdaq) {
    const item = toIndexItem(nasdaq, '^IXIC');
    if (item) {
      indices.push(item);
    }
  }
  const dow = indexQuoteMap.get('^DJI');
  if (dow) {
    const item = toIndexItem(dow, '^DJI');
    if (item) {
      indices.push(item);
    }
  }
  const vix = indexQuoteMap.get('^VIX');
  if (vix) {
    const item = toIndexItem(vix, '^VIX');
    if (item) {
      indices.push(item);
    }
  }

  let trending: MarketMoverItem[] = [];
  if (trendingSymbols.length > 0) {
    const trendingQuotes = await fetchYahooQuotes(trendingSymbols).catch(() => new Map<string, YahooQuote>());
    trending = trendingSymbols
      .map((symbol) => trendingQuotes.get(symbol))
      .filter((item): item is YahooQuote => Boolean(item))
      .map(toMoverItem)
      .filter((item): item is MarketMoverItem => Boolean(item))
      .slice(0, 8);
  }

  if (trending.length === 0 && mostActive.length > 0) {
    trending = mostActive.slice(0, 8);
  }

  return {
    source: 'Yahoo Finance',
    asOf: new Date().toISOString(),
    indices,
    mostActive,
    topGainers,
    topLosers,
    trending
  };
};

export const getInvestorMarketSnapshot = async (ticker: string, horizonDays: number): Promise<InvestorMarketSnapshot> => {
  const range = resolveYahooRange(horizonDays);
  const inputTicker = ticker.trim();
  const initialCandidates = toTickerCandidates(inputTicker);
  if (initialCandidates.length === 0) {
    throw new Error('TICKER_NOT_FOUND');
  }

  const searchedCandidates = await fetchYahooSearchSymbols(inputTicker).catch(() => []);
  const candidates = Array.from(new Set([...initialCandidates, ...searchedCandidates]));

  let resolvedTicker = '';
  let assetPrices: number[] = [];
  for (const candidate of candidates) {
    try {
      const prices = await fetchYahooPrices(candidate, range);
      if (prices.length >= 30) {
        resolvedTicker = candidate;
        assetPrices = prices;
        break;
      }
    } catch {
      continue;
    }
  }

  if (!resolvedTicker || assetPrices.length < 30) {
    throw new Error('TICKER_NOT_FOUND');
  }

  const marketPrices = await fetchYahooPrices('^GSPC', range).catch(async () => fetchYahooPrices('^IXIC', range));

  if (marketPrices.length < 30) {
    throw new Error('Недостаточно рыночных данных по тикеру');
  }

  const [quoteMap, fundamentals] = await Promise.all([
    fetchYahooQuotes([resolvedTicker, '^GSPC', '^TNX', '^VIX']).catch(() => new Map<string, YahooQuote>()),
    fetchYahooFundamentals(resolvedTicker).catch(() => ({
      financialData: {} as Record<string, unknown>,
      summaryDetail: {} as Record<string, unknown>,
      defaultKeyStatistics: {} as Record<string, unknown>
    }))
  ]);

  const latestAssetPrice = assetPrices[assetPrices.length - 1];
  const latestMarketPrice = marketPrices[marketPrices.length - 1];
  const priceReturns = toReturns(assetPrices);
  const sma20 = average(assetPrices.slice(-20));
  const sma50 = average(assetPrices.slice(-50));
  const rsi = calculateRsi14(assetPrices);
  const macd = calculateEma(assetPrices, 12) - calculateEma(assetPrices, 26);

  const companyQuote = quoteMap.get(resolvedTicker);
  const marketQuote = quoteMap.get('^GSPC');
  const tnxQuote = quoteMap.get('^TNX');
  const vixQuote = quoteMap.get('^VIX');

  const companyChangePct = companyQuote?.regularMarketChangePercent ?? 0;
  const marketChangePct = marketQuote?.regularMarketChangePercent ?? 0;
  const tnxChangePct = tnxQuote?.regularMarketChangePercent ?? 0;
  const vixPrice = vixQuote?.regularMarketPrice ?? 18;
  const vixChangePct = vixQuote?.regularMarketChangePercent ?? 0;

  const companyNewsSentiment = clamp(companyChangePct / 8, -1, 1);
  const globalNewsSentiment = clamp(marketChangePct / 4, -1, 1);
  const centralBankShock = clamp(tnxChangePct / 2, -1, 1);
  const geopoliticalRisk = clamp(0.2 + Math.abs(vixChangePct) / 20 + (vixPrice > 25 ? 0.15 : 0), 0, 1);

  const trailingPe =
    toNumber(fundamentals.summaryDetail['trailingPE']) ?? toNumber(fundamentals.defaultKeyStatistics['trailingPE']);
  const earningsGrowth = toNumber(fundamentals.financialData['earningsGrowth']);
  const revenueGrowth = toNumber(fundamentals.financialData['revenueGrowth']);
  const debtToEquity = toNumber(fundamentals.financialData['debtToEquity']);
  const roe = toNumber(fundamentals.financialData['returnOnEquity']);

  const normalizedPe = clamp(trailingPe ?? 22, 0, 200);
  const normalizedEpsGrowth = clamp((earningsGrowth ?? average(priceReturns.slice(-60))) * 100, -100, 500);
  const normalizedRevenueGrowth = clamp((revenueGrowth ?? average(priceReturns.slice(-120))) * 100, -100, 500);
  const normalizedDebtToEquity = clamp((debtToEquity ?? 100) > 10 ? (debtToEquity ?? 100) / 100 : debtToEquity ?? 1, 0, 10);
  const normalizedRoe = clamp((roe ?? 0.15) <= 1 ? (roe ?? 0.15) * 100 : roe ?? 15, -100, 100);

  return {
    source: 'Yahoo Finance',
    resolvedTicker,
    companyName: companyQuote?.shortName,
    assetPrices,
    marketPrices,
    peRatio: normalizedPe,
    epsGrowth: normalizedEpsGrowth,
    revenueGrowth: normalizedRevenueGrowth,
    debtToEquity: normalizedDebtToEquity,
    roe: normalizedRoe,
    rsi,
    macd,
    sma20: sma20 || latestAssetPrice,
    sma50: sma50 || latestAssetPrice,
    companyNewsSentiment,
    globalNewsSentiment,
    centralBankShock,
    geopoliticalRisk
  };
};

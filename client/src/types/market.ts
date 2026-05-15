export type MarketNewsCategory = 'macro' | 'market' | 'geopolitics';

export interface MarketNewsItem {
  title: string;
  url: string;
  source: string;
  publishedAt: string;
  impact: 'low' | 'medium' | 'high';
  category: MarketNewsCategory;
}

export interface MarketNewsResponse {
  source: string;
  asOf: string;
  news: MarketNewsItem[];
}

export interface MarketMoverItem {
  symbol: string;
  name: string;
  price: number;
  change: number;
  changePercent: number;
  volume: number;
  avgVolume3m: number;
  marketCap: number;
  peRatio: number;
}

export interface MarketIndexItem {
  symbol: string;
  name: string;
  price: number;
  change: number;
  changePercent: number;
}

export interface MarketOverviewResponse {
  source: string;
  asOf: string;
  indices: MarketIndexItem[];
  mostActive: MarketMoverItem[];
  topGainers: MarketMoverItem[];
  topLosers: MarketMoverItem[];
  trending: MarketMoverItem[];
}

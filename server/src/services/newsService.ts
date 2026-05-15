import { PublicNewsItem } from '../types/market';

type ImpactLevel = 'low' | 'medium' | 'high';

type ImpactNewsItem = {
  title: string;
  url: string;
  source: string;
  publishedAt: string;
  impact: ImpactLevel;
};

const normalizeText = (value: string) => value.trim().toLowerCase();

const detectImpact = (title: string): ImpactLevel => {
  const normalized = normalizeText(title);

  const highKeywords = [
    'war',
    'invasion',
    'missile',
    'sanction',
    'armed conflict',
    'nuclear',
    'default',
    'bank collapse',
    'market crash',
    'emergency rate hike',
    'attack'
  ];

  if (highKeywords.some((keyword) => normalized.includes(keyword))) {
    return 'high';
  }

  const mediumKeywords = [
    'inflation',
    'interest rate',
    'central bank',
    'recession',
    'oil price',
    'tariff',
    'trade tension',
    'budget deficit',
    'bond yield',
    'gdp'
  ];

  if (mediumKeywords.some((keyword) => normalized.includes(keyword))) {
    return 'medium';
  }

  return 'low';
};

const parseDate = (value: string | undefined) => {
  if (!value) {
    return new Date().toISOString();
  }

  const parsed = Date.parse(value);
  if (Number.isNaN(parsed)) {
    const gdeltMatch = value.match(/^(\d{4})(\d{2})(\d{2})T?(\d{2})(\d{2})(\d{2})Z?$/);
    if (!gdeltMatch) {
      return new Date().toISOString();
    }
    const [, year, month, day, hour, minute, second] = gdeltMatch;
    return new Date(`${year}-${month}-${day}T${hour}:${minute}:${second}Z`).toISOString();
  }

  return new Date(parsed).toISOString();
};

const decodeXmlEntities = (value: string) =>
  value
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");

const getTagContent = (xmlBlock: string, tag: string) => {
  const regex = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'i');
  const match = xmlBlock.match(regex);
  return match?.[1] ? decodeXmlEntities(match[1]).trim() : '';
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

const fetchText = async (url: string): Promise<string> => {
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

    return response.text();
  } finally {
    clearTimeout(timer);
  }
};

const dedupeAndTrim = (items: ImpactNewsItem[], limit: number) => {
  const unique = new Set<string>();
  const result: ImpactNewsItem[] = [];

  for (const item of items) {
    const key = `${item.title.toLowerCase()}::${item.url}`;
    if (unique.has(key)) {
      continue;
    }
    unique.add(key);
    result.push(item);
    if (result.length >= limit) {
      break;
    }
  }

  return result;
};

const fetchGdeltNews = async (query: string, maxRecords = 6): Promise<ImpactNewsItem[]> => {
  const url = `https://api.gdeltproject.org/api/v2/doc/doc?query=${encodeURIComponent(
    query
  )}&mode=ArtList&format=json&sort=datedesc&maxrecords=${maxRecords}`;

  const payload = await fetchJson<{
    articles?: Array<{
      title?: string;
      url?: string;
      domain?: string;
      sourcecountry?: string;
      seendate?: string;
    }>;
  }>(url);

  const result: ImpactNewsItem[] = [];
  for (const article of payload.articles || []) {
    if (!article.title || !article.url) {
      continue;
    }

    result.push({
      title: article.title.trim(),
      url: article.url,
      source: article.domain || article.sourcecountry || 'unknown',
      publishedAt: parseDate(article.seendate),
      impact: detectImpact(article.title)
    });
  }

  return dedupeAndTrim(result, maxRecords);
};

const sourceFromUrl = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return 'unknown';
  }
};

const fetchGoogleNewsRss = async (query: string, maxRecords = 8): Promise<ImpactNewsItem[]> => {
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(query)}&hl=en-US&gl=US&ceid=US:en`;
  const xml = await fetchText(url);

  const items = xml.match(/<item[\s\S]*?<\/item>/gi) || [];
  const result: ImpactNewsItem[] = [];

  for (const item of items) {
    const title = getTagContent(item, 'title');
    const link = getTagContent(item, 'link');
    const pubDate = getTagContent(item, 'pubDate');
    if (!title || !link) {
      continue;
    }

    result.push({
      title,
      url: link,
      source: sourceFromUrl(link),
      publishedAt: parseDate(pubDate),
      impact: detectImpact(title)
    });
  }

  return dedupeAndTrim(result, maxRecords);
};

const sortByDateDesc = (items: ImpactNewsItem[]) =>
  [...items].sort(
    (left, right) => new Date(right.publishedAt).getTime() - new Date(left.publishedAt).getTime()
  );

const detectCategory = (title: string): PublicNewsItem['category'] => {
  const normalized = normalizeText(title);

  const geopoliticalKeywords = [
    'war',
    'sanction',
    'conflict',
    'military',
    'invasion',
    'missile',
    'geopolitic',
    'attack',
    'middle east',
    'taiwan'
  ];

  if (geopoliticalKeywords.some((keyword) => normalized.includes(keyword))) {
    return 'geopolitics';
  }

  const macroKeywords = [
    'inflation',
    'interest rate',
    'central bank',
    'recession',
    'gdp',
    'bond',
    'yield',
    'treasury',
    'unemployment',
    'federal reserve'
  ];

  if (macroKeywords.some((keyword) => normalized.includes(keyword))) {
    return 'macro';
  }

  return 'market';
};

const getMacroNews = async (ticker: string) => {
  const [gdeltMain, gdeltTicker, rssMain, rssTicker] = await Promise.all([
    fetchGdeltNews(
      `"global economy" OR inflation OR "central bank" OR recession OR "interest rate" OR gdp OR unemployment`,
      6
    ).catch(() => []),
    fetchGdeltNews(`${ticker} AND (stocks OR earnings OR forecast OR guidance)`, 4).catch(() => []),
    fetchGoogleNewsRss(`global economy inflation central bank recession`, 8).catch(() => []),
    fetchGoogleNewsRss(`${ticker} stock outlook earnings`, 6).catch(() => [])
  ]);

  return dedupeAndTrim(sortByDateDesc([...gdeltMain, ...gdeltTicker, ...rssMain, ...rssTicker]), 6);
};

const getGeopoliticsNews = async () => {
  const [gdeltMain, gdeltRisk, rssMain, rssRisk] = await Promise.all([
    fetchGdeltNews(`war OR "military conflict" OR sanctions OR missile OR invasion`, 6).catch(() => []),
    fetchGdeltNews(`geopolitics AND (oil OR shipping OR red sea OR taiwan OR middle east)`, 4).catch(() => []),
    fetchGoogleNewsRss(`war sanctions geopolitics conflict`, 8).catch(() => []),
    fetchGoogleNewsRss(`oil supply conflict shipping risk`, 6).catch(() => [])
  ]);

  return dedupeAndTrim(sortByDateDesc([...gdeltMain, ...gdeltRisk, ...rssMain, ...rssRisk]), 6);
};

export const getImpactNews = async (ticker: string) => {
  const [macro, geopolitics] = await Promise.all([getMacroNews(ticker), getGeopoliticsNews()]);
  return { macro, geopolitics };
};

export const getCompanyImpactNews = async (industry: string, companyName: string) => {
  const industryNormalized = industry.trim();
  const companyNormalized = companyName.trim();

  const [macro, geopolitics] = await Promise.all([
    (async () => {
      const [gdeltIndustry, gdeltCompany, rssIndustry, rssCompany] = await Promise.all([
        fetchGdeltNews(
          `"${industryNormalized}" AND (market OR demand OR inflation OR recession OR "interest rate" OR "central bank")`,
          6
        ).catch(() => []),
        fetchGdeltNews(
          `"${companyNormalized}" AND ("funding" OR investment OR valuation OR expansion OR risks OR regulation)`,
          4
        ).catch(() => []),
        fetchGoogleNewsRss(`${industryNormalized} market outlook inflation rates recession`, 8).catch(() => []),
        fetchGoogleNewsRss(`${companyNormalized} funding investment valuation`, 6).catch(() => [])
      ]);

      return dedupeAndTrim(sortByDateDesc([...gdeltIndustry, ...gdeltCompany, ...rssIndustry, ...rssCompany]), 6);
    })(),
    (async () => {
      const [gdeltIndustryRisk, gdeltCompanyRisk, rssIndustryRisk, rssCompanyRisk, genericRisk] = await Promise.all([
        fetchGdeltNews(
          `"${industryNormalized}" AND (war OR sanctions OR conflict OR geopolitical OR oil OR shipping)`,
          5
        ).catch(() => []),
        fetchGdeltNews(
          `"${companyNormalized}" AND (war OR sanctions OR conflict OR geopolitical OR supply chain)`,
          4
        ).catch(() => []),
        fetchGoogleNewsRss(`${industryNormalized} war sanctions geopolitics`, 6).catch(() => []),
        fetchGoogleNewsRss(`${companyNormalized} supply chain risk sanctions`, 6).catch(() => []),
        getGeopoliticsNews()
      ]);

      return dedupeAndTrim(
        sortByDateDesc([...gdeltIndustryRisk, ...gdeltCompanyRisk, ...rssIndustryRisk, ...rssCompanyRisk, ...genericRisk]),
        6
      );
    })()
  ]);

  return { macro, geopolitics };
};

export const getWorldFinanceNews = async (limit = 20): Promise<PublicNewsItem[]> => {
  const safeLimit = Number.isFinite(limit) ? Math.min(40, Math.max(6, Math.round(limit))) : 20;
  const [macro, markets, geopolitics] = await Promise.all([
    (async () => {
      const [gdelt, rss] = await Promise.all([
        fetchGdeltNews(
          `"global economy" OR inflation OR "interest rate" OR recession OR "central bank" OR treasury OR bond yield`,
          12
        ).catch(() => []),
        fetchGoogleNewsRss(`global economy inflation interest rates central bank markets`, 14).catch(() => [])
      ]);
      return [...gdelt, ...rss];
    })(),
    (async () => {
      const [gdelt, rss] = await Promise.all([
        fetchGdeltNews(`stock market OR "earnings" OR "guidance" OR "risk-on" OR "risk-off" OR "wall street"`, 12).catch(
          () => []
        ),
        fetchGoogleNewsRss(`stock market rally selloff earnings guidance wall street`, 14).catch(() => [])
      ]);
      return [...gdelt, ...rss];
    })(),
    (async () => {
      const [gdelt, rss] = await Promise.all([
        fetchGdeltNews(`geopolitics OR war OR sanctions OR conflict OR oil supply OR shipping risk`, 10).catch(() => []),
        fetchGoogleNewsRss(`geopolitics sanctions war conflict oil supply risk markets`, 12).catch(() => [])
      ]);
      return [...gdelt, ...rss];
    })()
  ]);

  const merged = dedupeAndTrim(sortByDateDesc([...macro, ...markets, ...geopolitics]), safeLimit);
  return merged.map((item) => ({
    ...item,
    category: detectCategory(item.title)
  }));
};

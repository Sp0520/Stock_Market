// AI Trade Suite Services:
// 1. AI Portfolio Copilot (Gemini API with deterministic rule-based fallback)
// 2. Natural-Language Strategy Parser (maps plain English -> backtestEngine.js)
// 3. Cached News Sentiment Digest

const { runBacktest, generateDeterministicCandles } = require('./backtestEngine');

const DISCLAIMER =
  'Educational simulation only — not SEBI-registered investment advice. Do not rely on AI output for real-money trading decisions.';

const DIGEST_CACHE = new Map();
const DIGEST_TTL_MS = 15 * 60 * 1000;

const POSITIVE_WORDS = [
  'surge', 'surges', 'rally', 'gain', 'gains', 'record', 'growth', 'profit', 'beats',
  'bullish', 'upgrade', 'expansion', 'inflow', 'inflows', 'strong', 'boost', 'jump', 'win', 'wins', 'soar'
];
const NEGATIVE_WORDS = [
  'fall', 'falls', 'drop', 'drops', 'slump', 'loss', 'decline', 'miss', 'bearish',
  'downgrade', 'outflow', 'outflows', 'weak', 'cut', 'probe', 'penalty', 'crash', 'slide', 'warning', 'risk'
];

function buildFallbackCopilotReply(question, portfolioSummary = {}, language = 'en') {
  const q = String(question || '').toLowerCase();
  const holdingsCount = Number(portfolioSummary.holdingsCount || 0);
  const score = portfolioSummary.healthScore ?? 50;
  const div = portfolioSummary.diversificationScore || '0.0 / 10';
  const topSector = portfolioSummary.topSector || 'None';
  const topSectorPct = portfolioSummary.topSectorPct ?? 0;
  const cash = Number(portfolioSummary.availableBalance || 0);

  if (language === 'hi') {
    if (q.includes('tax') || q.includes('टैक्स') || q.includes('stcg') || q.includes('ltcg')) {
      return `भारत में इक्विटी पर 12 महीने से कम होल्डिंग पर STCG और 12 महीने से अधिक पर LTCG लागू होता है। यह केवल शैक्षणिक जानकारी है — वास्तविक टैक्स फाइलिंग के लिए अपने CA या पोर्टफोलियो टैक्स रिपोर्ट से जांचें।`;
    }
    if (holdingsCount === 0) {
      return `आपके सैंडबॉक्स पोर्टफोलियो में अभी कोई स्टॉक होल्डिंग नहीं है (उपलब्ध वर्चुअल बैलेंस: ₹${cash.toLocaleString('en-IN')})। शुरुआत के लिए 4–5 अलग-अलग सेक्टर में छोटे पेपर ट्रेड करके विविधीकरण (diversification) सीखें।`;
    }
    return `आपके पोर्टफोलियो में ${holdingsCount} होल्डिंग्स हैं। हेल्थ स्कोर: ${score}/100, विविधीकरण स्कोर: ${div}, सबसे बड़ा सेक्टर: ${topSector} (${topSectorPct}%) और वर्चुअल कैश: ₹${cash.toLocaleString('en-IN')}। जोखिम संतुलित रखने के लिए किसी एक सेक्टर में 35% से कम एक्सपोजर रखने की कोशिश करें।`;
  }

  if (language === 'gu') {
    if (q.includes('tax') || q.includes('ટેક્સ') || q.includes('stcg') || q.includes('ltcg')) {
      return `ભારતમાં ઇક્વિટી પર 12 મહિનાથી ઓછા હોલ્ડિંગ પર STCG અને 12 મહિનાથી વધુ પર LTCG લાગુ પડે છે. આ ફક્ત શૈક્ષણિક માહિતી છે — સાચી ટેક્સ સલાહ માટે CA નો સંપર્ક કરો.`;
    }
    if (holdingsCount === 0) {
      return `તમારા સેન્ડબોક્સ પોર્ટફોલિયોમાં હાલમાં કોઈ સ્ટોક હોલ્ડિંગ નથી (વર્ચ્યુઅલ બેલેન્સ: ₹${cash.toLocaleString('en-IN')}). શીખવાની શરૂઆત માટે 4–5 અલગ સેક્ટરમાં નાના પેપર ટ્રેડ કરીને ડાયવર્સિફિકેશન અજમાવો.`;
    }
    return `તમારા પોર્ટફોલિયોમાં ${holdingsCount} હોલ્ડિંગ્સ છે. હેલ્થ સ્કોર: ${score}/100, ડાયવર્સિફિકેશન: ${div}, મુખ્ય સેક્ટર: ${topSector} (${topSectorPct}%) અને વર્ચ્યુઅલ કેશ: ₹${cash.toLocaleString('en-IN')}। જોખમ સંતુલિત રાખવા કોઈ એક સેક્ટરમાં 35% થી ઓછું એક્સપોઝર રાખવું સારું ગણાય.`;
  }

  if (q.includes('tax') || q.includes('stcg') || q.includes('ltcg')) {
    return `In India, equity gains held under 12 months are classified as Short-Term Capital Gains (STCG), while gains held 12 months or longer are Long-Term Capital Gains (LTCG). Open Portfolio → Tax Report for an estimated breakdown on your paper trades.`;
  }
  if (q.includes('backtest') || q.includes('strategy') || q.includes('rsi') || q.includes('sma')) {
    return `You can test rules like RSI mean reversion, SMA/EMA crossovers, and MACD crossovers using the NL Strategy tab or Strategy Backtester. Focus on win rate, max drawdown, and comparison versus Buy & Hold — never chase past returns blindly.`;
  }
  if (holdingsCount === 0) {
    return `Your paper-trading portfolio currently has 0 stock holdings and ₹${cash.toLocaleString('en-IN')} in virtual cash. A practical learning exercise is building a diversified basket across 4–5 sectors (such as Banking, IT, Energy, FMCG, and Healthcare) and checking each trade with the Pre-Trade Risk Coach.`;
  }
  return `Your portfolio currently tracks ${holdingsCount} holding(s) with a Health Score of ${score}/100 and Diversification Score of ${div}. Your largest sector is ${topSector} (${topSectorPct}%), with ₹${cash.toLocaleString('en-IN')} available in virtual cash. Keeping any single sector under 35% and single stock under 20% generally reduces concentration risk.`;
}

async function generateCopilotReply({
  question,
  language = 'en',
  portfolioSummary = {},
  fetchImpl = globalThis.fetch
} = {}) {
  const cleanQuestion = String(question || '').trim().slice(0, 800);
  if (!cleanQuestion) {
    throw new Error('Please enter a question for the AI Copilot.');
  }
  const lang = ['en', 'hi', 'gu'].includes(language) ? language : 'en';
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();

  if (apiKey && typeof fetchImpl === 'function') {
    try {
      const langLabel = lang === 'hi' ? 'Hindi' : lang === 'gu' ? 'Gujarati' : 'English';
      const systemPrompt = [
        `You are FinNexa Copilot, an educational Indian stock market assistant inside a paper-trading sandbox.`,
        `Respond clearly and concisely in ${langLabel} (max 140 words).`,
        `Never give guaranteed returns, price targets, or SEBI-regulated buy/sell investment advice.`,
        `Ground your answer in this user's sandbox portfolio snapshot: ${JSON.stringify(portfolioSummary)}`
      ].join(' ');

      const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`;
      const res = await fetchImpl(url, {
        method: 'POST',
        signal: AbortSignal.timeout(9000),
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            { role: 'user', parts: [{ text: `${systemPrompt}\n\nUser question: ${cleanQuestion}` }] }
          ],
          generationConfig: { temperature: 0.4, maxOutputTokens: 320 }
        })
      });

      if (res.ok) {
        const json = await res.json();
        const text = json?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
        if (text) {
          return {
            reply: text,
            mode: 'GEMINI_LIVE',
            language: lang,
            disclaimer: DISCLAIMER
          };
        }
      }
    } catch {
      // Fall back cleanly to deterministic portfolio-grounded reply
    }
  }

  return {
    reply: buildFallbackCopilotReply(cleanQuestion, portfolioSummary, lang),
    mode: 'RULE_BASED_SANDBOX',
    language: lang,
    disclaimer: DISCLAIMER
  };
}

function parseStrategyPrompt(prompt = '', stocksDatabase = []) {
  const raw = String(prompt || '').trim();
  if (!raw) {
    throw new Error('Enter a strategy description, e.g. "Test buying RELIANCE when RSI is below 30".');
  }
  const upper = raw.toUpperCase();

  // Match symbol from known database first
  let symbol = 'RELIANCE';
  for (const s of stocksDatabase) {
    const sym = String(s.symbol || '').toUpperCase().replace(/\.NS$|\.BO$/i, '');
    if (sym.length >= 2 && new RegExp(`\\b${sym}\\b`).test(upper)) {
      symbol = sym;
      break;
    }
  }
  if (symbol === 'RELIANCE') {
    const tickerHint = upper.match(/\b(TCS|INFY|HDFCBANK|ICICIBANK|SBIN|RELIANCE|TATAMOTORS|ITC|WIPRO|LT|HAL|ZOMATO|BAJFINANCE|SUNPHARMA|AXISBANK|MARUTI)\b/);
    if (tickerHint) symbol = tickerHint[1];
  }

  // Match strategy
  let strategy = 'SMA_CROSS';
  if (/\bRSI\b|OVERSOLD|OVERBOUGHT|MEAN\s*REVERSION/.test(upper)) {
    strategy = 'RSI_MEAN_REVERSION';
  } else if (/\bMACD\b/.test(upper)) {
    strategy = 'MACD_SIGNAL';
  } else if (/\bEMA\b|EXPONENTIAL/.test(upper)) {
    strategy = 'EMA_CROSS';
  } else if (/\bSMA\b|MOVING\s*AVERAGE|CROSSOVER/.test(upper)) {
    strategy = 'SMA_CROSS';
  }

  // Match duration in days
  let days = 180;
  const dayMatch = upper.match(/(\d{2,3})\s*(?:D|DAY|DAYS)\b/);
  const monthMatch = upper.match(/(\d{1,2})\s*(?:M|MO|MONTH|MONTHS)\b/);
  const yearMatch = upper.match(/(\d)\s*(?:Y|YR|YEAR|YEARS)\b/);
  if (dayMatch) days = Number(dayMatch[1]);
  else if (monthMatch) days = Number(monthMatch[1]) * 30;
  else if (yearMatch) days = Number(yearMatch[1]) * 365;
  days = Math.min(365, Math.max(45, days));

  // Match initial capital
  let initialCapital = 100000;
  const lakhMatch = upper.match(/(\d+(?:\.\d+)?)\s*(?:LAKH|LAC|L)\b/);
  const amtMatch = upper.match(/(?:RS\.?|INR|₹)\s*([\d,]+)/);
  if (lakhMatch) {
    initialCapital = Math.round(Number(lakhMatch[1]) * 100000);
  } else if (amtMatch) {
    const parsedNum = Number(amtMatch[1].replace(/,/g, ''));
    if (Number.isFinite(parsedNum) && parsedNum >= 1000) initialCapital = parsedNum;
  }
  initialCapital = Math.min(10_000_000, Math.max(10_000, initialCapital));

  return { symbol, strategy, days, initialCapital };
}

function runNaturalLanguageStrategy({ prompt, stocksDatabase = [] } = {}) {
  const parsed = parseStrategyPrompt(prompt, stocksDatabase);
  const stock = stocksDatabase.find(
    (s) => String(s.symbol || '').toUpperCase().replace(/\.NS$|\.BO$/i, '') === parsed.symbol
  );
  const basePrice = Number(stock?.price || 1250);
  const candles = generateDeterministicCandles(basePrice, parsed.days);
  const result = runBacktest({
    candles,
    strategy: parsed.strategy,
    initialCapital: parsed.initialCapital
  });

  const explanation = `Parsed "${parsed.symbol}" using ${parsed.strategy.replace('_', ' ')} over ${parsed.days} days with ₹${parsed.initialCapital.toLocaleString('en-IN')} capital.`;

  return {
    parsed,
    explanation,
    result,
    disclaimer: DISCLAIMER
  };
}

function scoreHeadlineSentiment(text = '') {
  const lower = String(text).toLowerCase();
  let score = 0;
  for (const w of POSITIVE_WORDS) {
    if (lower.includes(w)) score += 1;
  }
  for (const w of NEGATIVE_WORDS) {
    if (lower.includes(w)) score -= 1;
  }
  const sentiment = score > 0 ? 'POSITIVE' : score < 0 ? 'NEGATIVE' : 'NEUTRAL';
  return { sentiment, score };
}

function buildNewsDigest({ symbol = 'NIFTY', newsItems = [], forceRefresh = false } = {}) {
  const cleanSymbol = String(symbol || 'NIFTY').toUpperCase().replace(/\.NS$|\.BO$/i, '').trim() || 'NIFTY';
  const cacheKey = `${cleanSymbol}:${newsItems.length}`;
  const cachedEntry = DIGEST_CACHE.get(cacheKey);
  if (!forceRefresh && cachedEntry && Date.now() - cachedEntry.timestamp < DIGEST_TTL_MS) {
    return { ...cachedEntry.data, cached: true };
  }

  const matched = newsItems.filter((item) => {
    const hay = `${item.title || ''} ${item.summary || ''} ${item.category || ''} ${item.tag || ''}`.toUpperCase();
    return cleanSymbol === 'NIFTY' || cleanSymbol === 'ALL' || hay.includes(cleanSymbol);
  });
  const sourceList = (matched.length > 0 ? matched : newsItems).slice(0, 8);

  let pos = 0;
  let neg = 0;
  const items = sourceList.map((n) => {
    const { sentiment, score } = scoreHeadlineSentiment(`${n.title || ''} ${n.summary || ''}`);
    if (sentiment === 'POSITIVE') pos += 1;
    if (sentiment === 'NEGATIVE') neg += 1;
    return {
      title: n.title || 'Market Update',
      source: n.source || 'Market Wire',
      time: n.time || n.publishedAt || 'Recent',
      sentiment,
      score
    };
  });

  const total = items.length || 1;
  const normalizedScore = Math.max(0, Math.min(100, Math.round(50 + ((pos - neg) / total) * 45)));
  const overallSentiment =
    normalizedScore >= 60 ? 'POSITIVE' : normalizedScore <= 40 ? 'NEGATIVE' : 'NEUTRAL';

  const summary =
    items.length === 0
      ? `No recent headlines available for ${cleanSymbol}.`
      : matched.length > 0
        ? `Analyzed ${items.length} headline(s) mentioning ${cleanSymbol}: ${pos} positive, ${neg} negative, and ${items.length - pos - neg} neutral.`
        : `No direct headlines for ${cleanSymbol}; showing broader Indian market sentiment from ${items.length} recent update(s): ${pos} positive, ${neg} negative.`;

  const data = {
    symbol: cleanSymbol,
    matchedDirectly: matched.length > 0,
    overallSentiment,
    sentimentScore: normalizedScore,
    summary,
    counts: { positive: pos, negative: neg, neutral: items.length - pos - neg },
    items,
    disclaimer: DISCLAIMER,
    cached: false
  };

  DIGEST_CACHE.set(cacheKey, { timestamp: Date.now(), data });
  return data;
}

async function generateNewsDigestWithAi({
  symbol = 'NIFTY',
  newsItems = [],
  forceRefresh = false,
  fetchImpl = globalThis.fetch
} = {}) {
  const digest = buildNewsDigest({ symbol, newsItems, forceRefresh });
  const apiKey = (process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey || digest.items.length === 0 || digest.cached || typeof fetchImpl !== 'function') {
    return { ...digest, summaryMode: 'RULE_BASED' };
  }
  try {
    const headlines = digest.items.map((i, idx) => `${idx + 1}. ${i.title} (${i.sentiment})`).join('\n');
    const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetchImpl(url, {
      method: 'POST',
      signal: AbortSignal.timeout(8000),
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [
          {
            role: 'user',
            parts: [{
              text: `Summarize the overall Indian stock market takeaway for ${digest.symbol} in 2 concise, neutral sentences based only on these headlines. Do not give buy/sell advice.\n\n${headlines}`
            }]
          }
        ],
        generationConfig: { temperature: 0.3, maxOutputTokens: 160 }
      })
    });
    if (res.ok) {
      const json = await res.json();
      const text = json?.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
      if (text) {
        return { ...digest, summary: text, summaryMode: 'GEMINI_LIVE' };
      }
    }
  } catch {
    // Fall back cleanly to deterministic summary
  }
  return { ...digest, summaryMode: 'RULE_BASED' };
}

module.exports = {
  buildFallbackCopilotReply,
  generateCopilotReply,
  parseStrategyPrompt,
  runNaturalLanguageStrategy,
  buildNewsDigest,
  generateNewsDigestWithAi,
  scoreHeadlineSentiment
};

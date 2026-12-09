// Public order-book research only. This module never submits an order.
export const MARKET_PAIRS = Object.freeze([
  {symbol: 'BTC/CAD', apiPair: 'XBTCAD'},
  {symbol: 'ETH/CAD', apiPair: 'ETHCAD'},
  {symbol: 'SOL/CAD', apiPair: 'SOLCAD'},
  {symbol: 'XRP/CAD', apiPair: 'XRPCAD'},
]);

export const PAPER_ASSUMPTIONS = Object.freeze({
  quoteCad: 100,
  feeBpsPerFill: 10,
  hedgeBpsRoundTrip: 5,
  riskBufferBps: 5,
  quoteImprovement: 0.2,
  minimumDepthCad: 500,
});

const round = (value, digits = 4) => Number(value.toFixed(digits));
const levels = rows => Array.isArray(rows) ? rows.slice(0, 10).map(row => ({
  price: Number(row?.[0]), size: Number(row?.[1]),
})).filter(row => Number.isFinite(row.price) && row.price > 0 && Number.isFinite(row.size) && row.size > 0) : [];

export function analyzeBook(symbol, raw, sampledAt, assumptions = PAPER_ASSUMPTIONS) {
  const bids = levels(raw?.bids).sort((a, b) => b.price - a.price);
  const asks = levels(raw?.asks).sort((a, b) => a.price - b.price);
  if (!bids.length || !asks.length || bids[0].price >= asks[0].price) throw new Error('Invalid order book');
  const bestBid = bids[0].price, bestAsk = asks[0].price;
  const mid = (bestBid + bestAsk) / 2;
  const spread = bestAsk - bestBid;
  const paperBid = bestBid + spread * assumptions.quoteImprovement;
  const paperAsk = bestAsk - spread * assumptions.quoteImprovement;
  const bidDepthCad = bids.slice(0, 5).reduce((sum, level) => sum + level.price * level.size, 0);
  const askDepthCad = asks.slice(0, 5).reduce((sum, level) => sum + level.price * level.size, 0);
  const quotedSpreadBps = (paperAsk - paperBid) / mid * 10000;
  const estimatedEdgeBps = quotedSpreadBps - 2 * assumptions.feeBpsPerFill
    - assumptions.hedgeBpsRoundTrip - assumptions.riskBufferBps;
  const depth = Math.min(bidDepthCad, askDepthCad);
  const status = depth < assumptions.minimumDepthCad ? 'thin' : estimatedEdgeBps > 0 ? 'candidate' : 'watch';
  return {
    symbol, sampledAt, source: 'Kraken public L2',
    bestBid: round(bestBid, 8), bestAsk: round(bestAsk, 8), mid: round(mid, 8),
    spreadBps: round(spread / mid * 10000, 2),
    bidDepthCad: round(bidDepthCad, 0), askDepthCad: round(askDepthCad, 0),
    imbalance: round((bidDepthCad - askDepthCad) / (bidDepthCad + askDepthCad), 3),
    paperBid: round(paperBid, 8), paperAsk: round(paperAsk, 8),
    quotedSpreadBps: round(quotedSpreadBps, 2), estimatedEdgeBps: round(estimatedEdgeBps, 2),
    status,
    bids: bids.slice(0, 5), asks: asks.slice(0, 5),
  };
}

async function fetchBook(pair, fetcher, sampledAt) {
  const url = `https://api.kraken.com/0/public/Depth?pair=${encodeURIComponent(pair.apiPair)}&count=10`;
  const response = await fetcher(url, {headers: {Accept: 'application/json'}, signal: AbortSignal.timeout(6500)});
  if (!response.ok) throw new Error(`Market data HTTP ${response.status}`);
  const data = await response.json();
  if (!Array.isArray(data?.error) || data.error.length || !data.result) throw new Error('Market data rejected');
  const book = Object.values(data.result)[0];
  return analyzeBook(pair.symbol, book, sampledAt);
}

let cached = null;
let fetchedAt = 0;
let pending = null;

export async function marketSnapshot(fetcher = fetch, clock = Date.now, useCache = true) {
  const current = clock();
  if (useCache && cached && current - fetchedAt < 12_000) return cached;
  if (useCache && pending) return pending;
  const work = (async () => {
    const results = await Promise.allSettled(MARKET_PAIRS.map(pair => fetchBook(pair, fetcher, current)));
    const books = results.filter(item => item.status === 'fulfilled').map(item => item.value);
    if (!books.length) {
      if (cached && current - fetchedAt < 60_000) return {...cached, stale: true};
      throw new Error('Public order books are temporarily unavailable.');
    }
    const errors = MARKET_PAIRS.filter((_, index) => results[index].status === 'rejected').map(pair => pair.symbol);
    const snapshot = {sampledAt: current, stale: false, source: 'Kraken public L2',
      assumptions: PAPER_ASSUMPTIONS, books, unavailable: errors};
    if (useCache) { cached = snapshot; fetchedAt = current; }
    return snapshot;
  })();
  if (useCache) pending = work;
  try { return await work; } finally { if (useCache) pending = null; }
}

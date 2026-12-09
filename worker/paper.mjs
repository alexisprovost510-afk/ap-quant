import {marketSnapshot, MARKET_PAIRS, PAPER_ASSUMPTIONS} from './market.mjs';
import {newPaperSession, advancePaper, paperMetrics, withFeeScenario} from '../web/paper-maker.js';

export const FEE_SCENARIOS = Object.freeze([2, 10, 25]);
const HISTORY_DAYS = 30;
const FORWARD_QUOTE_TTL_MS = 90_000; // One-minute observations; not second-level execution.

function modeledBook(book, assumptions, feeBps) {
  return withFeeScenario({assumptions, books:[book]}, feeBps).books[0];
}

function forwardAssumptions(base, feeBps) {
  return {...base, feeBpsPerFill:feeBps, quoteTtlMs:FORWARD_QUOTE_TTL_MS};
}

export async function runPaperTick(env, fetcher = fetch, clock = Date.now) {
  const snapshot = await marketSnapshot(fetcher, clock, false);
  if (snapshot.stale || !snapshot.books.length) throw new Error('Market data is stale.');
  const minute = Math.floor(snapshot.sampledAt / 60_000);
  const existing = await env.DB.prepare('SELECT symbol FROM market_history WHERE minute=?').bind(minute).all();
  const existingSymbols = new Set((existing.results || []).map(row => row.symbol));
  const statements = [];
  let added = 0;
  for (const book of snapshot.books) {
    if (existingSymbols.has(book.symbol)) continue;
    statements.push(env.DB.prepare(`INSERT INTO market_history(minute,symbol,sampled_at,book_json)
      VALUES (?,?,?,?)`).bind(minute, book.symbol, book.sampledAt, JSON.stringify(book)));
    for (const feeBps of FEE_SCENARIOS) {
      const row = await env.DB.prepare('SELECT state_json FROM paper_forward_state WHERE symbol=? AND fee_bps=?')
        .bind(book.symbol, feeBps).first();
      const assumptions = forwardAssumptions(snapshot.assumptions, feeBps);
      const scenarioBook = modeledBook(book, snapshot.assumptions, feeBps);
      const state = row ? JSON.parse(row.state_json) : newPaperSession(scenarioBook);
      if (!row) state.startedAt = book.sampledAt;
      state.running = true;
      const next = advancePaper(state, scenarioBook, assumptions, book.sampledAt);
      statements.push(env.DB.prepare(`INSERT INTO paper_forward_state
        (symbol,fee_bps,state_json,last_mid,last_sampled_at) VALUES (?,?,?,?,?)
        ON CONFLICT(symbol,fee_bps) DO UPDATE SET state_json=excluded.state_json,
        last_mid=excluded.last_mid,last_sampled_at=excluded.last_sampled_at`)
        .bind(book.symbol, feeBps, JSON.stringify(next), book.mid, book.sampledAt));
    }
    added++;
  }
  if (statements.length) await env.DB.batch(statements);
  const date = new Date(snapshot.sampledAt);
  if (date.getUTCHours() === 0 && date.getUTCMinutes() === 0) {
    await env.DB.prepare('DELETE FROM market_history WHERE sampled_at<?')
      .bind(snapshot.sampledAt - HISTORY_DAYS * 86_400_000).run();
  }
  return {sampledAt:snapshot.sampledAt, marketsAdded:added, unavailable:snapshot.unavailable};
}

export function replayPaperBooks(books, assumptions, feeBps) {
  const ordered = [...books].sort((a,b) => a.sampledAt - b.sampledAt);
  if (!ordered.length) return null;
  const first = modeledBook(ordered[0], assumptions, feeBps);
  let state = newPaperSession(first);
  state.startedAt = first.sampledAt;
  state.running = true;
  const scenario = forwardAssumptions(assumptions, feeBps);
  const curve = [];
  for (const book of ordered) {
    const current = modeledBook(book, assumptions, feeBps);
    state = advancePaper(state, current, scenario, book.sampledAt);
    const metrics = paperMetrics(state,current);
    curve.push({sampledAt:book.sampledAt, versusHoldCad:Number(metrics.versusHoldCad.toFixed(4))});
  }
  const last = ordered.at(-1);
  const metrics = paperMetrics(state,last);
  const stride = Math.max(1,Math.ceil(curve.length / 120));
  return {symbol:last.symbol, feeBps, snapshots:ordered.length, from:ordered[0].sampledAt,
    through:last.sampledAt, ...metrics, curve:curve.filter((_,i)=>i%stride===0 || i===curve.length-1),
    recentFills:state.fills.slice(0,10)};
}

export async function paperStudy(env, symbol, feeBps, hours = 24, clock = Date.now) {
  if (!MARKET_PAIRS.some(pair => pair.symbol === symbol)) throw new Error('Unsupported market.');
  if (!FEE_SCENARIOS.includes(feeBps)) throw new Error('Unsupported fee scenario.');
  if (![24, 168].includes(hours)) throw new Error('Unsupported replay window.');
  const [stateRow, historyRows] = await Promise.all([
    env.DB.prepare('SELECT state_json,last_mid,last_sampled_at FROM paper_forward_state WHERE symbol=? AND fee_bps=?')
      .bind(symbol, feeBps).first(),
    env.DB.prepare(`SELECT book_json FROM market_history WHERE symbol=? AND sampled_at>=?
      ORDER BY sampled_at ASC LIMIT 10080`).bind(symbol, clock()-hours*3_600_000).all(),
  ]);
  const forwardState = stateRow ? JSON.parse(stateRow.state_json) : null;
  const forward = forwardState ? {
    startedAt:forwardState.startedAt, lastSampledAt:stateRow.last_sampled_at,
    ...paperMetrics(forwardState,{mid:stateRow.last_mid}),
    recentFills:forwardState.fills.slice(0,10),
  } : null;
  const books = (historyRows.results || []).map(row => JSON.parse(row.book_json));
  return {symbol, feeBps, hours, forward,
    replay:replayPaperBooks(books,PAPER_ASSUMPTIONS,feeBps),
    observations:books.length, expectedObservations:hours*60,
    note:'One-minute sampled-book model; crossings are hypothetical, not exchange fills.'};
}

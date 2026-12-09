import test from 'node:test';
import assert from 'node:assert/strict';
import {analyzeBook, marketSnapshot, PAPER_ASSUMPTIONS} from '../worker/market.mjs';
import {newPaperSession, advancePaper, paperMetrics, withFeeScenario} from '../web/paper-maker.js';

const at = 1_800_000_000_000;
const book = (bid = 100, ask = 101) => ({
  bids: [[String(bid), '20', 1], [String(bid-0.1), '20', 1]],
  asks: [[String(ask), '20', 1], [String(ask+0.1), '20', 1]],
});

test('radar uses real book levels and subtracts paper costs', () => {
  const result = analyzeBook('TEST/CAD', book(), at);
  assert.equal(result.bestBid, 100);
  assert.equal(result.bestAsk, 101);
  assert.equal(result.paperBid, 100.2);
  assert.equal(result.paperAsk, 100.8);
  assert.equal(result.status, 'candidate');
  assert.ok(result.estimatedEdgeBps < result.quotedSpreadBps);
  assert.throws(() => analyzeBook('TEST/CAD', book(101,100),at), /Invalid order book/);
});

test('partial market failures are visible and no market data is invented', async () => {
  const fetcher = async url => url.includes('ETHCAD') ? Response.json({error:['bad pair'],result:{}})
    : Response.json({error:[],result:{TEST:book()}});
  const result = await marketSnapshot(fetcher, () => at, false);
  assert.equal(result.books.length, 3);
  assert.deepEqual(result.unavailable, ['ETH/CAD']);
  await assert.rejects(marketSnapshot(async () => {throw new Error('offline');},()=>at,false),
    /temporarily unavailable/);
});

test('fee scenarios change eligibility without changing sourced prices', () => {
  const sourced = analyzeBook('TEST/CAD',book(100,100.5),at);
  const snapshot = {assumptions:PAPER_ASSUMPTIONS,books:[sourced]};
  const low = withFeeScenario(snapshot,2).books[0];
  const high = withFeeScenario(snapshot,25).books[0];
  assert.equal(low.bestBid,high.bestBid);
  assert.equal(low.bestAsk,high.bestAsk);
  assert.ok(low.estimatedEdgeBps > high.estimatedEdgeBps);
  assert.equal(high.status,'watch');
  assert.throws(()=>withFeeScenario(snapshot,-1),/Unsupported/);
});

test('paper fills require a later crossing, deduct costs, and never route an order', () => {
  const first = analyzeBook('TEST/CAD',book(),at);
  let session = newPaperSession(first);
  session.running = true;
  session = advancePaper(session,first,PAPER_ASSUMPTIONS,at);
  assert.equal(session.fills.length,0);
  assert.ok(session.quote?.bid);
  session = advancePaper(session,first,PAPER_ASSUMPTIONS,at+1000);
  assert.equal(session.fills.length,0);
  const later = analyzeBook('TEST/CAD',book(99,100.1),at+20_000);
  session = advancePaper(session,later,PAPER_ASSUMPTIONS,at+20_000);
  assert.equal(session.fills.length,1);
  assert.equal(session.fills[0].side,'BUY');
  assert.ok(session.estimatedCostsCad > 0);
  assert.ok(paperMetrics(session,later).navCad < 10_000);
  const stale = analyzeBook('TEST/CAD',book(),at+40_000);
  session = advancePaper(session,stale,PAPER_ASSUMPTIONS,at+100_000);
  assert.equal(session.quote,null);
});

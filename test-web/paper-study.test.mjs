import test from 'node:test';
import assert from 'node:assert/strict';
import {runPaperTick, paperStudy, replayPaperBooks} from '../worker/paper.mjs';
import {analyzeBook, PAPER_ASSUMPTIONS} from '../worker/market.mjs';

const start = 1_800_000_000_000;
const rawBook = (bid, ask) => ({
  bids:[[String(bid),'20'],[String(bid-0.1),'20']],
  asks:[[String(ask),'20'],[String(ask+0.1),'20']],
});

function fakeDb() {
  const history = new Map(), states = new Map();
  function prepare(sql) {
    return {bind(...args) {
      return {
        sql, args,
        async all() {
          if (sql.includes('SELECT symbol FROM market_history'))
            return {results:[...history.values()].filter(row=>row.minute===args[0]).map(row=>({symbol:row.symbol}))};
          if (sql.includes('SELECT book_json FROM market_history'))
            return {results:[...history.values()].filter(row=>row.symbol===args[0] && row.sampled_at>=args[1])
              .sort((a,b)=>a.sampled_at-b.sampled_at).map(row=>({book_json:row.book_json}))};
          throw new Error(`Unexpected query: ${sql}`);
        },
        async first() {
          if (sql.includes('FROM paper_forward_state')) return states.get(`${args[0]}:${args[1]}`) || null;
          throw new Error(`Unexpected query: ${sql}`);
        },
        async run() {
          if (sql.startsWith('DELETE FROM market_history')) {
            for (const [key,row] of history) if (row.sampled_at<args[0]) history.delete(key);
            return;
          }
          throw new Error(`Unexpected update: ${sql}`);
        },
      };
    }};
  }
  return {history,states,prepare,async batch(statements) {
    for (const statement of statements) {
      const a = statement.args;
      if (statement.sql.includes('INSERT INTO market_history'))
        history.set(`${a[0]}:${a[1]}`,{minute:a[0],symbol:a[1],sampled_at:a[2],book_json:a[3]});
      else if (statement.sql.includes('INSERT INTO paper_forward_state'))
        states.set(`${a[0]}:${a[1]}`,{state_json:a[2],last_mid:a[3],last_sampled_at:a[4]});
      else throw new Error(`Unexpected batch statement: ${statement.sql}`);
    }
  }};
}

test('server tick saves one observation per pair and minute, then replays saved books', async () => {
  const db = fakeDb(), env = {DB:db};
  const fetcher = async () => Response.json({error:[],result:{TEST:rawBook(100,101)}});
  assert.equal((await runPaperTick(env,fetcher,()=>start)).marketsAdded,4);
  assert.equal(db.history.size,4);
  assert.equal(db.states.size,12); // Four markets, three fee scenarios.
  assert.equal((await runPaperTick(env,fetcher,()=>start+10_000)).marketsAdded,0);
  assert.equal(db.history.size,4);
  const later = async () => Response.json({error:[],result:{TEST:rawBook(99,100.1)}});
  assert.equal((await runPaperTick(env,later,()=>start+60_000)).marketsAdded,4);
  const study = await paperStudy(env,'BTC/CAD',10,24,()=>start+60_000);
  assert.equal(study.observations,2);
  assert.equal(study.replay.snapshots,2);
  assert.equal(study.forward.fills,1);
  assert.equal(study.replay.fills,1);
  assert.ok(study.forward.estimatedCostsCad>0);
  assert.match(study.note,/hypothetical/);
  await assert.rejects(paperStudy(env,'UNKNOWN',10),/Unsupported market/);
});

test('replay cannot fabricate a crossing from a single snapshot', () => {
  const first = analyzeBook('BTC/CAD',rawBook(100,101),start);
  const replay = replayPaperBooks([first],PAPER_ASSUMPTIONS,10);
  assert.equal(replay.fills,0);
  assert.equal(replay.snapshots,1);
  assert.equal(replay.versusHoldCad,0);
});

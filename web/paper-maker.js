// A local paper model. Crossed quotes are hypothetical fills; queue priority is unknown.
export function withFeeScenario(snapshot, feeBpsPerFill) {
  if (!snapshot || ![2, 10, 25].includes(feeBpsPerFill)) throw new Error('Unsupported fee scenario');
  const assumptions = {...snapshot.assumptions, feeBpsPerFill};
  return {...snapshot, assumptions, books: snapshot.books.map(book => {
    const breakEvenFeeBps = (book.quotedSpreadBps - assumptions.hedgeBpsRoundTrip - assumptions.riskBufferBps) / 2;
    const estimatedEdgeBps = Number((book.quotedSpreadBps - 2 * feeBpsPerFill
      - assumptions.hedgeBpsRoundTrip - assumptions.riskBufferBps).toFixed(2));
    const status = Math.min(book.bidDepthCad, book.askDepthCad) < assumptions.minimumDepthCad
      ? 'thin' : estimatedEdgeBps > 0 ? 'candidate' : 'watch';
    return {...book, estimatedEdgeBps, breakEvenFeeBps: Number(breakEvenFeeBps.toFixed(2)), status};
  })};
}

export function newPaperSession(book) {
  return {
    symbol: book.symbol, startedAt: Date.now(), initialMid: book.mid,
    cashCad: 5000, assetQty: 5000 / book.mid, initialAssetQty: 5000 / book.mid,
    running: false, quote: null, fills: [], fillCount: 0, estimatedCostsCad: 0,
    lastSampledAt: 0,
  };
}

export function paperMetrics(session, book) {
  if (!session || !book) return null;
  const navCad = session.cashCad + session.assetQty * book.mid;
  const holdCad = 5000 + session.initialAssetQty * book.mid;
  return {
    navCad, versusHoldCad: navCad - holdCad,
    inventoryPct: navCad > 0 ? session.assetQty * book.mid / navCad : 0,
    fills: session.fillCount ?? session.fills.length, estimatedCostsCad: session.estimatedCostsCad,
  };
}

export function advancePaper(session, book, assumptions, now = Date.now()) {
  if (!session || !book || session.symbol !== book.symbol) return session;
  const next = {...session, fills: [...session.fills]};
  const fresh = now - book.sampledAt <= 45_000 && now >= book.sampledAt;
  const newSample = book.sampledAt > next.lastSampledAt;
  if (next.running && fresh && newSample && next.quote && book.sampledAt > next.quote.sampledAt
      && book.sampledAt <= next.quote.expiresAt) {
    const buyCross = book.bestAsk <= next.quote.bid;
    const sellCross = book.bestBid >= next.quote.ask;
    const side = buyCross ? 'BUY' : sellCross ? 'SELL' : null;
    if (side) {
      const price = side === 'BUY' ? next.quote.bid : next.quote.ask;
      const qty = assumptions.quoteCad / price;
      const notional = qty * price;
      const estimatedCost = notional * (assumptions.feeBpsPerFill
        + assumptions.hedgeBpsRoundTrip / 2) / 10000;
      if ((side === 'BUY' && next.cashCad >= notional + estimatedCost)
          || (side === 'SELL' && next.assetQty >= qty)) {
        next.cashCad += side === 'BUY' ? -(notional + estimatedCost) : notional - estimatedCost;
        next.assetQty += side === 'BUY' ? qty : -qty;
        next.estimatedCostsCad += estimatedCost;
        next.fillCount = (next.fillCount ?? next.fills.length) + 1;
        next.fills.unshift({sampledAt: book.sampledAt, side, price, qty, notionalCad: notional, estimatedCostCad: estimatedCost});
        next.fills = next.fills.slice(0, 50);
      }
    }
  }
  if (newSample) next.lastSampledAt = book.sampledAt;
  if (newSample || !next.running || !fresh) next.quote = null;
  if (!next.quote && next.running && fresh && book.status === 'candidate') {
    const inventoryPct = paperMetrics(next, book).inventoryPct;
    next.quote = {
      bid: inventoryPct < 0.75 ? book.paperBid : null,
      ask: inventoryPct > 0.25 ? book.paperAsk : null,
      sampledAt: book.sampledAt, expiresAt: book.sampledAt + (assumptions.quoteTtlMs ?? 30_000),
    };
  }
  return next;
}

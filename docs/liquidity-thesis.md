# AP Quant liquidity thesis

## Hypothesis

Some crypto spot markets have periods when the public bid–ask spread and available depth leave room for a small, inventory-aware liquidity provider. AP Quant should locate those periods from live order books, show why the pair qualifies or fails, and test two-sided quotes against later market observations. The product value is a visible, evidence-backed market-making desk, not a promise of profitable trades.

The current radar covers BTC/CAD, ETH/CAD, SOL/CAD and XRP/CAD from Kraken's public Level 2 REST order books. The connected TradeLocker demo remains read-only and is unrelated to these quotes.

## Paper quote model

For each snapshot, the model observes the best bid, best ask and five-level depth on each side. It improves each best price by 20% of the observed spread. A pair qualifies as a quote candidate only when both sides have at least C$500 of displayed depth and the modeled two-sided spread exceeds costs and a risk buffer:

`estimated edge (bps) = quoted spread − 2 × fee per fill − round-trip hedge allowance − risk buffer`

Current base assumptions: C$100 quote size, 10 bps fee per fill, 5 bps round-trip hedge allowance and 5 bps risk buffer. The desk can compare 2, 10 and 25 bps maker fee scenarios, and shows the maximum fee per fill that would leave a positive modeled edge. These are scenario inputs, **not an actual fee schedule or expected profit**. The public book may not reflect executable quantity by the time an order arrives.

The local paper session begins with C$5,000 cash and C$5,000 of the selected asset. A hypothetical fill is recorded only if a later sampled book crosses the still-valid paper bid or ask. The session deducts the modeled fee and half the hedge allowance on each crossing. The display compares marked-to-market paper NAV against passively holding the same starting inventory. It is not realized trading performance: snapshots cannot establish queue priority, actual executions, intervening market moves, or hedging fills. The session stays in the browser and is not an audited track record.

A separate Cloudflare scheduled job runs this paper model about once per minute, even when nobody has the page open. It saves each available pair's public book, then advances three fee scenarios (2, 10 and 25 bps per fill). It keeps one snapshot per pair per minute and retains up to 30 days. The forward result is cumulative from the first observation. A 24-hour or 7-day replay starts fresh at the first saved book within that window and applies the same quote and cost rules. Forward and replay can therefore differ. The server model allows a quote to remain valid for up to 90 seconds so the next minute's snapshot can test it. This does not imply that the quote would have remained in the exchange book or received a fill between samples.

The replay only covers data captured after the scheduled job starts. One-minute snapshots miss trades, cancellations and queue changes between observations. Both the forward run and replay are exploratory paper evidence, not exchange performance or independently verified backtesting.

If data is stale or unavailable, quotes disappear. No exchange or broker order is submitted.

## Validation before any real trading

1. Collect a longer stream of timestamped order-book updates and trades from a licensed data source, with permission for the intended product use.
2. Replay candidate quotes against high-frequency events with queue, latency, adverse-selection, fees, hedge slippage and inventory limits modeled. Publish both positive and negative results.
3. Test a small paper maker on one venue using its actual fee tier. Measure quote uptime, fill rate, realized spread after costs, inventory drift and maximum loss.
4. Resolve the Canadian legal, registration, custody and AML model, and the role of any execution partner, before customer-facing live quotes or funds.

The initial success condition is persistent positive **realized** spread after all costs and risk controls, with sufficient fill volume and a user interface that accurately explains each opportunity. A wide displayed spread by itself does not satisfy the thesis.

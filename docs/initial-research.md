# Initial ETF rotation study — 2026-12-09

**Status:** local, reproducible historical simulation. The market-data source and adjusted prices have not been independently audited. This is neither a live result nor a claim of investable performance.

## Hypothesis and economic rationale

Medium-term momentum, broad-market trend and relative strength may identify persistent ETF leadership. Volatility and cash controls may reduce some losses during adverse regimes. These choices can also leave the portfolio underinvested in strong equity markets, which is what the first study shows.

The default model ranks 14 US ETFs (SPY, QQQ, eleven sector funds and IEF/SHY). Factor weights were set before the first data run. No parameter sweep was used to maximize the result. The score is a weighted sum of daily cross-sectional percentile ranks of 3/6/12-month price momentum, 6-month strength versus SPY, 20/50/200-day trend, RSI, inverse 63-day volatility, 20-day average volume and 6-month momentum divided by volatility. See `config/default.json` for the exact weights.

## Data and method

- Source: Yahoo Finance chart JSON, `adjclose` and daily volume, via the **unofficial** public chart endpoint. Data retrieval date: 2026-12-09. Raw daily prices are ignored by Git.
- CSV SHA-256: `753e7ad728d13dd857f5f64648ccde13af4ac6a96a4602866cf00dde234acf71`.
- Raw coverage: 2015-12-01 to 2026-12-08, 2,771 shared daily observations for all 14 funds.
- Evaluated period: 2016-12-01 to 2026-12-08, 2,518 observations after the 252-day indicator warm-up.
- Initial capital: $100,000 USD. Monthly selection of up to four ETFs. The signal uses the completed close of day *t*, fills at the close of *t+1*, and affects returns beginning *t+2*. Weights drift with prices between rebalances.
- Simulated execution cost: 2 basis points commission plus 3 basis points slippage per traded dollar. Adjusted closes approximate total-return economics but are **not executable prices**.
- Risk rules: 30% maximum position, 35% maximum sector, 14% target volatility, 5% minimum cash, 25% maximum drawdown kill switch, and a 25% equity cap when the SPY regime is off. Leverage is disabled.
- Benchmarks: adjusted-close buy-and-hold SPY, QQQ, and static equal-weight buy-and-hold of the full ETF universe. Benchmarks omit trading costs, so the comparison is conservative for the strategy only in that respect.

## Observed simulation

| Series | Total return | CAGR | Annual volatility | Maximum drawdown | Sharpe, 0% risk-free |
| --- | ---: | ---: | ---: | ---: | ---: |
| AP Quant strategy | 59.0% | 4.75% | 11.89% | −18.01% | 0.45 |
| SPY buy-and-hold | 286.3% | 14.49% | 18.15% | −33.72% | 0.84 |
| QQQ buy-and-hold | 502.1% | 19.69% | 22.99% | −35.12% | 0.90 |
| Equal-weight universe | 216.8% | 12.24% | 15.73% | −30.42% | 0.81 |

The strategy **underperformed every listed benchmark**, despite its lower volatility and drawdown. It made 120 rebalance decisions and 628 symbol-level simulated trade events. Estimated transaction costs totaled $5,077.83 over the full run. The cumulative sum of absolute weight changes was 73.70; that is a gross trading measure, not an annualized turnover rate.

The last 30% chronological segment (2023-12-04 to 2026-12-08) had a 4.24% strategy CAGR versus 18.06% for SPY. This is a diagnostic segment; no formal parameter-fitting protocol or independent pre-registration makes it a clean out-of-sample test. The annualized arithmetic mean daily return difference versus SPY had an exploratory 95% moving-block bootstrap interval of **−16.11 to −2.77 percentage points**, using 20-day blocks, 1,000 resamples and seed 42. The interval does not account for nonstationarity or model selection.

## Interpretation and limitations

The low equity cap in risk-off periods, volatility target and mandatory cash all constrain upside. The current design may avoid some drawdown while sacrificing too much long-run return. This result is a reason to study the tradeoff, not permission to retune weights until the backtest beats SPY.

Adjusted prices do not model actual bid/ask spreads, taxes, intraday fills, liquidity shocks or changing ETF availability. Fixed ETF membership reduces index-constituent look-ahead but can still create selection and survivorship bias. Yahoo chart data can be revised or removed and should not be redistributed without checking rights. The backtest does not model benchmark costs or interest on cash. No live or demo orders were submitted. Formal walk-forward validation, independent source cross-checks and parameter sensitivity remain future work.

Reproduce with the CLI commands in the README and compare the data checksum before comparing numbers. A changed source file or changed code version may change every reported metric.

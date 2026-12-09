# AP Quant

**Systematic Intelligence. Disciplined Execution.**

AP Quant is a reproducible ETF rotation research platform and a separate sign-in web app. It ranks liquid US market, sector, and Treasury ETFs; simulates delayed execution with costs; applies explicit portfolio risk rules; and can connect to a **TradeLocker demo** account for read-only account inspection. Live-money trading is out of scope and disabled in code.

The project is under active development. Historical numbers below are labeled as research simulations, never live or guaranteed results. Backtests require downloaded or user-supplied historical data. Demo-broker P&L, if connected, is simulated, not realized investor performance.

## Architecture

```mermaid
flowchart LR
  Data[Historical ETF data] --> Factors[Point-in-time factors]
  Factors --> Portfolio[Portfolio construction]
  Portfolio --> Risk[Independent risk engine]
  Risk --> Backtest[Delayed-execution backtest]
  Backtest --> Report[Research report + dashboard]
  User[Signed-in user] --> Web[AP Quant web app]
  Web --> Demo[TradeLocker demo read-only connection]
  Web --> Report
```

The Python research engine is in `src/ap_quant`. The Cloudflare Worker web app is in `worker/` and `web/`, with D1 for account-owned records. `dashboard/` contains an optional Streamlit research viewer. Broker credentials and tokens never belong in Git or research artifacts.

The signed-in web app uses a financial research desk layout with the equity curve, benchmark gap, risk controls, factor ranking and simulated trade ledger visible together. Its visual references and data-labeling choices are documented in [docs/interface.md](docs/interface.md).

## Strategy and assumptions

The initial hypothesis is that medium-term relative strength and trend persistence across broad-market and sector ETFs may carry useful information after costs, while regime and volatility controls may limit some drawdowns. This is a hypothesis, not a performance claim. The factor weights and risk parameters are in `config/default.json`. Signals use information through a completed daily bar; a rebalance decision executes no earlier than the next session close and begins affecting returns the following day. Adjusted closes approximate total-return economics. They are not executable prices, so the result is a research simulation, not a fill-level broker reconstruction.

Fixed ETF membership avoids historical index-constituent look-ahead in the initial universe, but it does not eliminate ETF selection or survivorship bias. Yahoo data may be missing, revised, or licensed for personal research only. Validate source permissions before redistributing data or offering commercial research.

## Local setup

1. Install Python 3.11+ and Node 24+.
2. `python -m venv .venv` and activate it.
3. `python -m pip install -e '.[data,dashboard,test]'`.
4. `python -m ap_quant.cli fetch --config config/default.json --output data/raw/etfs.csv`. If `yfinance` cannot run locally, use `--provider yahoo-chart` for the unofficial chart JSON endpoint.
5. `python -m ap_quant.cli backtest --config config/default.json --data data/raw/etfs.csv --output reports/runs/latest`.
6. `streamlit run dashboard/app.py` for the optional local research view.
7. `node --test test-web/*.test.mjs` for the web API tests.

The [hosted AP Quant app](https://ap-quant.apclipstudio.workers.dev) runs on a separate Cloudflare Worker and D1 database. Account signup, sign-in, and research report import were checked on the deployed app. See `docs/deployment.md`. A real TradeLocker demo login and independent audit of the ten-year simulation are still pending.

## Initial research result

The first cost-adjusted simulation used Yahoo adjusted daily bars for all 14 ETFs. The evaluated period was **2016-12-01 to 2026-12-08** after indicator warm-up. Strategy CAGR was **4.75%** versus **14.49%** for SPY buy-and-hold; maximum drawdown was **−18.01%** versus **−33.72%**. These are locally generated research results, not independently audited returns. The strategy underperformed every listed benchmark. See [the full study](docs/initial-research.md) for the exact data checksum, assumptions, holdout diagnostic, uncertainty interval and limitations.

## Research status

The CLI creates a data manifest, backtest series, trades, benchmark comparisons, and a report only from actual supplied data. Each new signed-in web workspace shows an empty state until its owner uploads a report. Synthetic test fixtures are used exclusively to verify mechanics and must never be described as performance results.

## Roadmap

- [x] Repository and configuration
- [x] Market data ingestion and provenance
- [x] Factor, portfolio, risk, and backtest engine
- [ ] Statistical validation and experiment archive
- [x] Sign-in web app deployed with a separate D1 database
- [x] TradeLocker demo account-list connector implemented and locally tested (real demo login pending)
- [x] Public GitHub release
- [ ] External data validation and independent strategy audit

**Author:** Alexis Provost. **Research and paper trading only.** This software is educational research, not investment advice. Backtests and paper trading may differ substantially from live trading and can lose money.


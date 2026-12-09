# Research desk interface

The AP Quant web app is a compact financial research terminal. It follows the information hierarchy of professional trading dashboards while keeping the product's actual capabilities clear.

## References and decisions

- [FTMO Account MetriX](https://ftmo.com/en/blog/account-metrix-a-tool-for-analysing-and-improving-your-trading/) places account equity, drawdown, account parameters, open trades and a journal close together. AP Quant uses the same *information priority*: performance chart, risk monitor, factor ranking and a simulated trade ledger.
- [TopstepX documentation](https://help.topstep.com/en/articles/14434175-topstepx) shows how account context, risk and performance tracking sit in a trading platform. AP Quant keeps a persistent research-mode status and an explicit zero-order count so users cannot confuse a historical model with a connected execution account.

The visual system uses charcoal surfaces, thin dividers, monospaced figures, restrained green/red movement cues and dense tables. Numbers come from the uploaded CLI report. Empty workspaces show no invented P&L, holdings or chart. The TradeLocker panel is restricted to demo account inspection.

The plotted series normalize the strategy, SPY and QQQ to 100 at the evaluated start date. Data points are sampled at each actual final trading date of the month. This chart is a view of the same report used for the metrics and audit trail, never a separately generated illustration.

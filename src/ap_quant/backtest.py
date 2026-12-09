"""Delayed daily-bar simulation. Signals at t, fills at t+1 close, returns from t+2."""

from __future__ import annotations

import json

import pandas as pd

from .factors import build_factors, market_regime, score_assets
from .risk import assess_targets, rebalance_dates


def simulate(close: pd.DataFrame, volume: pd.DataFrame, cfg: dict) -> dict:
    min_days = cfg["backtest"]["min_history_days"]
    if len(close) < min_days + 3:
        raise ValueError(f"Need at least {min_days + 3} daily observations")
    if not close.index.equals(volume.index) or not close.columns.equals(volume.columns):
        raise ValueError("Price and volume tables are misaligned")
    symbols = list(cfg["universe"])
    if set(symbols) - set(close.columns):
        raise ValueError("Missing configured universe symbols")
    factors = build_factors(close, volume, cfg)
    scores = score_assets(factors, cfg["strategy"]["factor_weights"])
    regime = market_regime(close, cfg)
    dates = rebalance_dates(close.index, cfg["rebalance"])
    current = pd.Series(0.0, index=close.columns)
    pending = None
    nav = float(cfg["initial_capital"])
    peak = nav
    rows, trades, decisions = [], [], []
    daily_returns = close.pct_change(fill_method=None)
    cost_rate = (cfg["backtest"]["commission_bps"] + cfg["backtest"]["slippage_bps"]) / 10000
    for i, date in enumerate(close.index):
        if i:
            day = daily_returns.loc[date].fillna(0)
            portfolio_return = float((current * day).sum())
            nav *= 1 + portfolio_return
            # Positions drift with prices between scheduled rebalances.
            # Holding weights fixed would silently rebalance every day for free.
            current = current.mul(1 + day).div(1 + portfolio_return)
            peak = max(peak, nav)
        cost = 0.0
        # A target computed after the prior close is filled at today's close.
        # It cannot earn today's close-to-close return.
        if pending is not None:
            signal_date, target, assessment = pending
            delta = target - current
            turnover = float(delta.abs().sum())
            pre_cost_nav = nav
            cost = pre_cost_nav * turnover * cost_rate
            nav -= cost
            for symbol, change in delta.items():
                if abs(change) > 1e-9:
                    trades.append({"signal_date": str(signal_date.date()), "fill_date": str(date.date()),
                                   "symbol": symbol, "weight_change": float(change),
                                   "estimated_cost": float(pre_cost_nav * abs(change) * cost_rate)})
            current = target
            pending = None
        rows.append({"date": date, "nav": nav, "cash_weight": float(1 - current.sum()),
                     "cost": cost, "gross_exposure": float(current.sum())})
        if date in dates and i >= min_days and i + 1 < len(close):
            available = scores.loc[date, symbols].dropna().sort_values(ascending=False)
            eligible = available[available > 0]
            target = pd.Series(0.0, index=close.columns)
            chosen = eligible.head(cfg["strategy"]["top_n"])
            if len(chosen):
                target[chosen.index] = 1 / len(chosen)
            target, assessment = assess_targets(target, close.iloc[:i + 1], cfg,
                                                 bool(regime.loc[date]) if pd.notna(regime.loc[date]) else False,
                                                 nav / peak - 1)
            pending = (date, target, assessment)
            decisions.append({"signal_date": str(date.date()), "fill_date": str(close.index[i + 1].date()),
                              "selected": chosen.index.tolist(), "risk": assessment,
                              "target_weights": {k: float(v) for k, v in target.items() if v > 0}})
    curve = pd.DataFrame(rows).set_index("date")
    return {"curve": curve, "trades": trades, "decisions": decisions, "scores": scores,
            "regime": regime, "factors": factors}


def write_run(result: dict, output: str, report: dict) -> None:
    from pathlib import Path
    dest = Path(output)
    dest.mkdir(parents=True, exist_ok=True)
    result["curve"].to_csv(dest / "equity.csv")
    result["scores"].to_csv(dest / "scores.csv")
    (dest / "trades.json").write_text(json.dumps(result["trades"], indent=2), encoding="utf-8")
    (dest / "decisions.json").write_text(json.dumps(result["decisions"], indent=2), encoding="utf-8")
    (dest / "report.json").write_text(json.dumps(report, indent=2, allow_nan=False), encoding="utf-8")

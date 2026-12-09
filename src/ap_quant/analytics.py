"""Transparent performance statistics and simple, non-optimized benchmarks."""

from __future__ import annotations

import math

import numpy as np
import pandas as pd


def metrics(nav: pd.Series, benchmark: pd.Series | None = None) -> dict:
    nav = nav.dropna().astype(float)
    if len(nav) < 2 or (nav <= 0).any():
        raise ValueError("NAV must contain at least two positive observations")
    returns = nav.pct_change().dropna()
    years = len(returns) / 252
    total = nav.iloc[-1] / nav.iloc[0] - 1
    cagr = (nav.iloc[-1] / nav.iloc[0]) ** (1 / years) - 1
    vol = float(returns.std(ddof=1) * math.sqrt(252)) if len(returns) > 1 else 0.0
    downside = returns.clip(upper=0)
    downvol = float(math.sqrt((downside.pow(2)).mean()) * math.sqrt(252))
    drawdown = nav / nav.cummax() - 1
    max_dd = float(drawdown.min())
    gain = float(returns[returns > 0].sum())
    loss = float(-returns[returns < 0].sum())
    result = {
        "total_return": float(total), "annualized_return": float(returns.mean() * 252),
        "cagr": float(cagr), "annualized_volatility": vol,
        "sharpe_zero_rf": float(returns.mean() * 252 / vol) if vol else None,
        "sortino_zero_rf": float(returns.mean() * 252 / downvol) if downvol else None,
        "calmar": float(cagr / abs(max_dd)) if max_dd else None,
        "max_drawdown": max_dd, "daily_win_rate": float((returns > 0).mean()),
        "daily_profit_factor": gain / loss if loss else None,
    }
    if benchmark is not None:
        aligned = pd.concat([returns.rename("strategy"), benchmark.pct_change().rename("benchmark")], axis=1, sort=False).dropna()
        if len(aligned) > 2 and aligned["benchmark"].var() > 0:
            beta = aligned["strategy"].cov(aligned["benchmark"]) / aligned["benchmark"].var()
            result["beta"] = float(beta)
            result["alpha_zero_rf"] = float((aligned["strategy"].mean() - beta * aligned["benchmark"].mean()) * 252)
        else:
            result["beta"] = result["alpha_zero_rf"] = None
    return result


def compare(curve: pd.DataFrame, close: pd.DataFrame, cfg: dict) -> dict:
    start = curve.index[cfg["backtest"]["min_history_days"]]
    strategy = curve.loc[start:, "nav"]
    base = float(strategy.iloc[0])
    reference = close.loc[start:]
    # Static share weights at the comparison start; no future constituent selection.
    simple = {
        "SPY_buy_hold": reference["SPY"] / reference["SPY"].iloc[0] * base,
        "QQQ_buy_hold": reference["QQQ"] / reference["QQQ"].iloc[0] * base,
        "universe_equal_weight_buy_hold": (reference / reference.iloc[0]).mean(axis=1) * base,
    }
    combined = pd.DataFrame({"strategy": strategy, **simple}).dropna()
    outcomes = {name: metrics(combined[name], combined["SPY_buy_hold"] if name == "strategy" else None)
                for name in combined.columns}
    monthly = combined.resample("ME").last().pct_change().dropna(how="all")
    annual = combined.resample("YE").last().pct_change().dropna(how="all")
    rolling = combined.pct_change().rolling(63, min_periods=63).mean() * 252
    under = (combined["strategy"].pct_change(63) < combined["SPY_buy_hold"].pct_change(63)).sum()
    holdout_start = combined.index[int(len(combined) * 0.7)]
    holdout = combined.loc[holdout_start:]
    excess = (combined["strategy"].pct_change() - combined["SPY_buy_hold"].pct_change()).dropna().to_numpy()
    # Moving-block bootstrap retains some short-range dependence. It is an
    # exploratory interval, not a guarantee or a formal significance test.
    rng = np.random.default_rng(42)
    block = 20
    samples = []
    if len(excess) >= block * 5:
        starts = np.arange(len(excess) - block + 1)
        for _ in range(1000):
            picks = rng.choice(starts, size=int(np.ceil(len(excess) / block)), replace=True)
            sample = np.concatenate([excess[start:start + block] for start in picks])[:len(excess)]
            samples.append(float(sample.mean() * 252))
    interval = np.quantile(samples, [0.025, 0.975]).tolist() if samples else [None, None]
    return {
        "period": {"start": str(combined.index[0].date()), "end": str(combined.index[-1].date()),
                   "observations": int(len(combined)),
                   "ten_years_available": bool((combined.index[-1] - combined.index[0]).days >= 3652)},
        "metrics": outcomes,
        "chronological_last_30_percent": {
            "start": str(holdout_start.date()), "end": str(holdout.index[-1].date()),
            "note": "Diagnostic only; parameters were not fitted here, but no formal pre-registration or walk-forward optimization was performed.",
            "strategy": metrics(holdout["strategy"]),
            "SPY_buy_hold": metrics(holdout["SPY_buy_hold"]),
        },
        "excess_return_uncertainty": {
            "measure": "annualized arithmetic mean daily strategy return minus SPY return",
            "moving_block_days": block, "resamples": len(samples), "seed": 42,
            "bootstrap_95_percent_interval": interval,
            "assumption": "20-day blocks approximate short-range dependence; nonstationarity and model selection are not accounted for.",
        },
        "underperforming_63_day_windows": int(under),
        "monthly_returns": {str(k.date()): {n: _safe(v) for n, v in row.items()}
                            for k, row in monthly.iterrows()},
        "annual_returns": {str(k.date()): {n: _safe(v) for n, v in row.items()}
                           for k, row in annual.iterrows()},
        "rolling_63_day_annualized_return_latest": {n: _safe(v) for n, v in rolling.iloc[-1].items()},
        "limitations": [
            "Adjusted closes proxy total returns but are not executable trade prices.",
            "No borrow, taxes, spread history, market impact or intraday order book is simulated.",
            "ETF universe and factor settings were chosen by the researcher and may carry selection bias.",
            "Formal walk-forward parameter selection and independent out-of-sample validation are not yet implemented.",
        ],
    }


def _safe(value: float) -> float | None:
    return float(value) if np.isfinite(value) else None

"""Independent, long-only portfolio risk gate for research and paper mode."""

from __future__ import annotations

import numpy as np
import pandas as pd


def assess_targets(
    proposed: pd.Series, close_history: pd.DataFrame, cfg: dict, regime_on: bool,
    drawdown: float, data_age_days: int = 0,
) -> tuple[pd.Series, dict]:
    risk = cfg["risk"]
    weights = proposed.fillna(0).clip(lower=0).copy()
    reasons = []
    if not risk.get("leverage_allowed", False) and weights.sum() > 1:
        weights /= weights.sum()
        reasons.append("gross exposure capped at 100%")
    if data_age_days > risk["max_data_age_days"]:
        weights[:] = 0
        reasons.append("stale data: cash only")
    if drawdown <= -risk["max_drawdown"]:
        weights[:] = 0
        reasons.append("drawdown kill switch: cash only")
    weights = weights.clip(upper=risk["max_position"])
    if (weights < proposed.fillna(0)).any():
        reasons.append("position cap applied")
    for sector in set(cfg["universe"].values()):
        names = [symbol for symbol in weights.index if cfg["universe"].get(symbol) == sector]
        if not names:
            continue
        total = weights[names].sum()
        if total > risk["max_sector"]:
            weights[names] *= risk["max_sector"] / total
            reasons.append(f"{sector} sector cap applied")
    if not regime_on:
        equity = [symbol for symbol in weights.index if symbol not in cfg["defensive"]]
        total = weights[equity].sum()
        cap = cfg["strategy"]["risk_off_equity_cap"]
        if total > cap:
            weights[equity] *= cap / total
            reasons.append("risk-off equity cap applied")
    history_returns = close_history.pct_change(fill_method=None).tail(63)
    active = weights[weights > 0].index.tolist()
    if len(history_returns) >= 40 and active:
        covariance = history_returns[active].cov().fillna(0).to_numpy() * 252
        vector = weights[active].to_numpy()
        portfolio_vol = float(np.sqrt(max(0, vector @ covariance @ vector)))
        if portfolio_vol > risk["target_volatility"]:
            weights *= risk["target_volatility"] / portfolio_vol
            reasons.append("volatility target applied")
        if len(active) > 1:
            corr = history_returns[active].corr().abs().to_numpy(copy=True)
            np.fill_diagonal(corr, 0)
            if np.nanmax(corr) > risk["max_correlation"]:
                reasons.append("high pairwise correlation observed")
    else:
        portfolio_vol = None
    if weights.sum() > 1 - risk["min_cash"]:
        weights *= (1 - risk["min_cash"]) / weights.sum()
        reasons.append("minimum cash allocation applied")
    return weights, {
        "cash_weight": float(1 - weights.sum()),
        "estimated_volatility_before_target": portfolio_vol,
        "regime_on": bool(regime_on),
        "drawdown": float(drawdown),
        "reasons": reasons,
    }


def rebalance_dates(index: pd.DatetimeIndex, frequency: str) -> set[pd.Timestamp]:
    if frequency == "daily":
        return set(index)
    if frequency not in {"weekly", "monthly"}:
        raise ValueError("rebalance must be daily, weekly or monthly")
    period = index.to_period("W" if frequency == "weekly" else "M")
    return set(index[~period.duplicated(keep="last")])

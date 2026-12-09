"""Point-in-time indicators and cross-sectional factor ranking."""

from __future__ import annotations

import numpy as np
import pandas as pd


def _percentile(frame: pd.DataFrame) -> pd.DataFrame:
    return frame.rank(axis=1, pct=True, na_option="keep")


def build_factors(close: pd.DataFrame, volume: pd.DataFrame, cfg: dict) -> dict[str, pd.DataFrame]:
    params = cfg["strategy"]
    look = params["lookbacks"]
    returns = close.pct_change(fill_method=None)
    mom = {f"momentum_{name}": close.div(close.shift(days)).sub(1)
           for name, days in (("3m", look["short"]), ("6m", look["medium"]), ("12m", look["long"]))}
    vol = returns.rolling(look["volatility"], min_periods=look["volatility"]).std() * np.sqrt(252)
    delta = close.diff()
    gain = delta.clip(lower=0).ewm(alpha=1 / look["rsi"], adjust=False, min_periods=look["rsi"]).mean()
    loss = (-delta.clip(upper=0)).ewm(alpha=1 / look["rsi"], adjust=False, min_periods=look["rsi"]).mean()
    rsi = 100 - 100 / (1 + gain / loss.replace(0, np.nan))
    rsi = rsi.mask((loss == 0) & (gain > 0), 100).mask((gain == 0) & (loss > 0), 0)
    rsi = rsi.mask((gain == 0) & (loss == 0), 50)
    trend = sum((close > close.rolling(n, min_periods=n).mean()).astype(float).where(close.rolling(n, min_periods=n).count() == n)
                for n in params["moving_averages"]) / len(params["moving_averages"])
    benchmark = close[cfg["benchmark"]].pct_change(look["medium"])
    relative = mom["momentum_6m"].sub(benchmark, axis=0)
    avg_volume = volume.rolling(20, min_periods=20).mean()
    factors = {
        **mom,
        "relative_strength": relative,
        "trend": trend,
        "rsi": 1 - (rsi - 55).abs() / 55,
        "low_volatility": -vol,
        "volume": np.log1p(avg_volume),
        "risk_adjusted_momentum": mom["momentum_6m"].div(vol.replace(0, np.nan)),
    }
    return factors


def score_assets(factors: dict[str, pd.DataFrame], weights: dict[str, float]) -> pd.DataFrame:
    if set(factors) != set(weights):
        raise ValueError("Factor keys and configured weights differ")
    if not np.isclose(sum(weights.values()), 1) or any(v < 0 for v in weights.values()):
        raise ValueError("Factor weights must be nonnegative and sum to one")
    ranks = {name: _percentile(frame) for name, frame in factors.items()}
    valid = pd.concat([frame.notna() for frame in factors.values()], axis=0).groupby(level=0).all()
    score = sum(ranks[name] * weight for name, weight in weights.items())
    return score.where(valid)


def market_regime(close: pd.DataFrame, cfg: dict) -> pd.Series:
    bench = close[cfg["benchmark"]]
    trend = bench > bench.rolling(200, min_periods=200).mean()
    vol = bench.pct_change(fill_method=None).rolling(63, min_periods=63).std() * np.sqrt(252)
    return (trend & (vol <= cfg["strategy"]["regime_volatility_ceiling"])).where(vol.notna())

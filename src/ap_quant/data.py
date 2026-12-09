"""Daily adjusted market data with explicit provenance and availability checks."""

from __future__ import annotations

import hashlib
import json
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen

import pandas as pd


REQUIRED = {"date", "symbol", "adj_close", "volume"}


def load_prices(path: str | Path, symbols: list[str] | None = None) -> tuple[pd.DataFrame, pd.DataFrame]:
    source = Path(path)
    raw = pd.read_csv(source, parse_dates=["date"])
    missing = REQUIRED - set(raw.columns)
    if missing:
        raise ValueError(f"Missing columns: {sorted(missing)}")
    if raw.duplicated(["date", "symbol"]).any():
        raise ValueError("Duplicate date/symbol bars")
    if raw["date"].isna().any() or raw["adj_close"].isna().any():
        raise ValueError("Missing date or adjusted close")
    if (raw["adj_close"] <= 0).any() or (raw["volume"] < 0).any():
        raise ValueError("Invalid adjusted close or volume")
    if raw["volume"].isna().any():
        raise ValueError("Missing volume")
    raw["date"] = pd.to_datetime(raw["date"]).dt.tz_localize(None)
    raw["symbol"] = raw["symbol"].astype(str).str.upper()
    if symbols:
        absent = set(symbols) - set(raw["symbol"])
        if absent:
            raise ValueError(f"Missing symbols: {sorted(absent)}")
        raw = raw[raw["symbol"].isin(symbols)]
    close = raw.pivot(index="date", columns="symbol", values="adj_close").sort_index()
    volume = raw.pivot(index="date", columns="symbol", values="volume").reindex_like(close)
    if close.index.has_duplicates or len(close) < 2:
        raise ValueError("Insufficient daily bars")
    if close.isna().any().any() or volume.isna().any().any():
        raise ValueError("Missing bars for one or more symbols; inspect source coverage")
    return close, volume


def manifest(path: str | Path, close: pd.DataFrame, provider: str) -> dict:
    source = Path(path)
    return {
        "provider": provider,
        "file": str(source),
        "sha256": hashlib.sha256(source.read_bytes()).hexdigest(),
        "first_date": str(close.index.min().date()),
        "last_date": str(close.index.max().date()),
        "symbols": list(close.columns),
        "rows": int(len(close)),
        "price_type": "dividend/split adjusted close; research proxy, not executable fill",
    }


def fetch_yahoo(symbols: list[str], start: str, output: str | Path) -> dict:
    """Fetch unmodified adjusted daily closes; fail if coverage is incomplete."""
    try:
        import yfinance as yf
    except ImportError as exc:
        raise RuntimeError("Install the data extra: pip install -e '.[data]'") from exc
    frames = []
    for symbol in symbols:
        frame = yf.download(symbol, start=start, auto_adjust=True, progress=False, actions=False)
        if frame.empty:
            raise ValueError(f"No data returned for {symbol}")
        if isinstance(frame.columns, pd.MultiIndex):
            frame.columns = frame.columns.get_level_values(0)
        if not {"Close", "Volume"}.issubset(frame.columns):
            raise ValueError(f"Incomplete data for {symbol}")
        rows = frame[["Close", "Volume"]].reset_index()
        rows.columns = ["date", "adj_close", "volume"]
        rows["symbol"] = symbol
        frames.append(rows)
    output = Path(output)
    output.parent.mkdir(parents=True, exist_ok=True)
    pd.concat(frames, ignore_index=True).to_csv(output, index=False)
    close, _ = load_prices(output, symbols)
    info = manifest(output, close, "Yahoo Finance via yfinance, auto_adjust=True")
    output.with_suffix(".manifest.json").write_text(json.dumps(info, indent=2), encoding="utf-8")
    return info


def fetch_yahoo_chart(symbols: list[str], start: str, output: str | Path) -> dict:
    """Fetch Yahoo chart JSON directly when yfinance is unavailable.

    This public endpoint is unofficial and may change without notice. Fail closed
    on any missing symbol/bar instead of silently forward-filling prices.
    """
    begin = int(datetime.fromisoformat(start).replace(tzinfo=timezone.utc).timestamp())
    end = int((datetime.now(timezone.utc) + timedelta(days=1)).timestamp())
    frames = []
    for symbol in symbols:
        query = urlencode({"period1": begin, "period2": end, "interval": "1d",
                           "events": "history", "includeAdjustedClose": "true"})
        request = Request(f"https://query1.finance.yahoo.com/v8/finance/chart/{symbol}?{query}",
                          headers={"User-Agent": "APQuantResearch/0.1 (historical-data validation)", "Accept": "application/json"})
        with urlopen(request, timeout=30) as response:
            payload = json.load(response)
        items = payload.get("chart", {}).get("result") or []
        if not items or payload["chart"].get("error"):
            raise ValueError(f"Yahoo chart did not provide {symbol}")
        item = items[0]
        stamps = item.get("timestamp") or []
        adjusted = item["indicators"].get("adjclose") or []
        quotes = item["indicators"].get("quote") or []
        if not stamps or not adjusted or not quotes:
            raise ValueError(f"Yahoo chart missing adjusted prices or volume for {symbol}")
        exchange_tz = item["meta"].get("exchangeTimezoneName", "America/New_York")
        dates = pd.to_datetime(stamps, unit="s", utc=True).tz_convert(exchange_tz).date
        frame = pd.DataFrame({"date": dates, "symbol": symbol,
                              "adj_close": adjusted[0]["adjclose"], "volume": quotes[0]["volume"]})
        frames.append(frame)
    output = Path(output)
    output.parent.mkdir(parents=True, exist_ok=True)
    pd.concat(frames, ignore_index=True).to_csv(output, index=False)
    close, _ = load_prices(output, symbols)
    info = manifest(output, close, "Yahoo Finance chart JSON, adjusted close; unofficial endpoint")
    output.with_suffix(".manifest.json").write_text(json.dumps(info, indent=2), encoding="utf-8")
    return info

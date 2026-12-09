"""Command line data and research workflow."""

from __future__ import annotations

import argparse
import json
from pathlib import Path

from .analytics import compare
from .backtest import simulate, write_run
from .data import fetch_yahoo, fetch_yahoo_chart, load_prices, manifest


def read_config(path: str) -> dict:
    cfg = json.loads(Path(path).read_text(encoding="utf-8"))
    if cfg["initial_capital"] <= 0 or cfg["strategy"]["top_n"] < 1:
        raise ValueError("Invalid capital or top_n")
    if cfg["benchmark"] not in cfg["universe"]:
        raise ValueError("Benchmark must be in the universe")
    if cfg["risk"]["leverage_allowed"]:
        raise ValueError("This release does not support leverage")
    return cfg


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="AP Quant reproducible ETF research")
    commands = parser.add_subparsers(dest="command", required=True)
    for command in ("fetch", "backtest"):
        part = commands.add_parser(command)
        part.add_argument("--config", default="config/default.json")
        if command == "fetch":
            part.add_argument("--output", required=True)
            part.add_argument("--provider", choices=["yfinance", "yahoo-chart"], default="yfinance")
        else:
            part.add_argument("--data", required=True)
            part.add_argument("--output", required=True)
    args = parser.parse_args(argv)
    cfg = read_config(args.config)
    if args.command == "fetch":
        fetcher = fetch_yahoo if args.provider == "yfinance" else fetch_yahoo_chart
        info = fetcher(list(cfg["universe"]), cfg["start_date"], args.output)
        print(json.dumps(info, indent=2))
        return 0
    close, volume = load_prices(args.data, list(cfg["universe"]))
    result = simulate(close, volume, cfg)
    report = compare(result["curve"], close, cfg)
    report["data"] = manifest(args.data, close, "supplied CSV; original provider unverified")
    source_manifest = Path(args.data).with_suffix(".manifest.json")
    if source_manifest.exists():
        upstream = json.loads(source_manifest.read_text(encoding="utf-8"))
        if upstream.get("sha256") != report["data"]["sha256"]:
            raise ValueError("Data manifest checksum does not match the supplied CSV")
        report["data"]["provider"] = upstream["provider"]
    report["execution"] = {
        "rebalance_decisions": len(result["decisions"]),
        "symbol_trade_events": len(result["trades"]),
        "cumulative_gross_weight_traded": sum(abs(item["weight_change"]) for item in result["trades"]),
        "total_estimated_cost_usd": float(result["curve"]["cost"].sum()),
        "orders_submitted": 0,
    }
    report["config"] = cfg
    report["simulation_only"] = True
    write_run(result, args.output, report)
    print(json.dumps({"output": args.output, "period": report["period"], "simulation_only": True}))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

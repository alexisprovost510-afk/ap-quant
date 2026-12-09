import json
import sys
import tempfile
import unittest
from pathlib import Path

import numpy as np
import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from ap_quant.backtest import simulate
from ap_quant.cli import main
from ap_quant.risk import assess_targets


CONFIG = json.loads((Path(__file__).resolve().parents[1] / "config/default.json").read_text())


def fixture(days=320):
    index = pd.bdate_range("2020-01-01", periods=days)
    symbols = list(CONFIG["universe"])
    values = np.arange(days, dtype=float)[:, None]
    close = pd.DataFrame(100 + values * np.linspace(0.02, 0.11, len(symbols))[None, :],
                         index=index, columns=symbols)
    volume = pd.DataFrame(1_000_000.0, index=index, columns=symbols)
    return close, volume


class EngineTest(unittest.TestCase):
    def test_signal_fills_following_session(self):
        close, volume = fixture()
        config = json.loads(json.dumps(CONFIG))
        config["rebalance"] = "daily"
        result = simulate(close, volume, config)
        self.assertTrue(result["decisions"])
        first = result["decisions"][0]
        signal = pd.Timestamp(first["signal_date"])
        fill = pd.Timestamp(first["fill_date"])
        self.assertEqual(fill, close.index[close.index.get_loc(signal) + 1])
        self.assertEqual(result["curve"].loc[signal, "gross_exposure"], 0)
        self.assertLess(result["curve"].loc[fill, "nav"], config["initial_capital"])

    def test_costs_reduce_nav(self):
        close, volume = fixture()
        costly = json.loads(json.dumps(CONFIG))
        free = json.loads(json.dumps(CONFIG))
        free["backtest"]["commission_bps"] = 0
        free["backtest"]["slippage_bps"] = 0
        self.assertLess(simulate(close, volume, costly)["curve"].nav.iloc[-1],
                        simulate(close, volume, free)["curve"].nav.iloc[-1])

    def test_weights_drift_between_monthly_rebalances(self):
        close, volume = fixture()
        result = simulate(close, volume, CONFIG)
        first_fill = pd.Timestamp(result["decisions"][0]["fill_date"])
        next_day = close.index[close.index.get_loc(first_fill) + 1]
        self.assertNotEqual(result["curve"].loc[first_fill, "gross_exposure"],
                            result["curve"].loc[next_day, "gross_exposure"])

    def test_risk_gate_caps_and_kill_switch(self):
        close, _ = fixture()
        proposed = pd.Series(1.0, index=close.columns)
        allowed, report = assess_targets(proposed, close, CONFIG, True, -0.01)
        self.assertLessEqual(allowed.max(), CONFIG["risk"]["max_position"])
        self.assertLessEqual(allowed.sum(), 1 - CONFIG["risk"]["min_cash"] + 1e-9)
        stopped, stopped_report = assess_targets(proposed, close, CONFIG, True, -0.30)
        self.assertEqual(stopped.sum(), 0)
        self.assertTrue(any("kill switch" in item for item in stopped_report["reasons"]))

    def test_future_prices_do_not_change_prior_decisions(self):
        close, volume = fixture()
        config = json.loads(json.dumps(CONFIG))
        config["rebalance"] = "daily"
        before = simulate(close, volume, config)
        modified = close.copy()
        modified.iloc[-1] *= 8
        after = simulate(modified, volume, config)
        self.assertEqual(before["decisions"], after["decisions"])

    def test_cli_creates_reproducible_labeled_artifacts(self):
        close, volume = fixture()
        with tempfile.TemporaryDirectory() as folder:
            source = Path(folder) / "prices.csv"
            output = Path(folder) / "run"
            pd.DataFrame({"date": close.stack().index.get_level_values(0),
                          "symbol": close.stack().index.get_level_values(1),
                          "adj_close": close.stack().values,
                          "volume": volume.stack().values}).to_csv(source, index=False)
            self.assertEqual(main(["backtest", "--config", str(Path(__file__).resolve().parents[1] / "config/default.json"),
                                   "--data", str(source), "--output", str(output)]), 0)
            report = json.loads((output / "report.json").read_text())
            self.assertTrue(report["simulation_only"])
            self.assertEqual(len(report["data"]["sha256"]), 64)
            self.assertIn("SPY_buy_hold", report["metrics"])
            self.assertGreater(len(report["equity_chart"]), 2)
            self.assertEqual(report["equity_chart"][-1]["date"], str(close.index[-1].date()))
            self.assertEqual(report["snapshot"]["as_of"], str(close.index[-1].date()))
            self.assertTrue(report["snapshot"]["rankings"])
            self.assertTrue((output / "decisions.json").exists())


if __name__ == "__main__":
    unittest.main()

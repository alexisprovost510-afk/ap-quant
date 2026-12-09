"""Optional local viewer for reports produced by the research CLI."""

from pathlib import Path
import json

import pandas as pd
import plotly.express as px
import streamlit as st

st.set_page_config(page_title="AP Quant Research", page_icon="📊", layout="wide")
st.markdown("# AP Quant · Research Terminal")
st.caption("Systematic Intelligence. Disciplined Execution. Research simulations only; live trading disabled.")

folder = Path(st.sidebar.text_input("Run folder", "reports/runs/latest"))
report_file = folder / "report.json"
curve_file = folder / "equity.csv"
if not report_file.exists() or not curve_file.exists():
    st.info("No research run found. Use the CLI to fetch historical data and create a backtest first.")
    st.code("python -m ap_quant.cli backtest --config config/default.json --data data/raw/etfs.csv --output reports/runs/latest")
    st.stop()

report = json.loads(report_file.read_text(encoding="utf-8"))
curve = pd.read_csv(curve_file, parse_dates=["date"]).set_index("date")
st.warning("User-run simulation. Source data and model assumptions have not been independently verified.")
st.write("**Period:**", report["period"]["start"], "to", report["period"]["end"])
st.write("**Data checksum (SHA-256):**", report["data"]["sha256"])
metrics = report["metrics"]["strategy"]
columns = st.columns(4)
for column, (label, key) in zip(columns, [("Total return", "total_return"), ("CAGR", "cagr"),
                                         ("Max drawdown", "max_drawdown"), ("Annual volatility", "annualized_volatility")]):
    column.metric(label, f"{metrics[key]:.2%}")
st.plotly_chart(px.line(curve.reset_index(), x="date", y="nav", title="Cost-adjusted simulated equity"), use_container_width=True)
drawdown = curve["nav"] / curve["nav"].cummax() - 1
st.plotly_chart(px.area(x=curve.index, y=drawdown, title="Simulated drawdown"), use_container_width=True)
st.subheader("Benchmark comparison")
st.dataframe(pd.DataFrame(report["metrics"]).T, use_container_width=True)
st.subheader("Research limitations")
for note in report["limitations"]:
    st.write("•", note)

import pandas as pd

BENCHMARK_INDICES = [
    "Nifty 50",
    "Nifty 100",
    "Nifty 200",
    "Nifty 500",
    "Nifty Midcap 50",
    "Nifty Midcap 100",
    "Nifty Midcap 150",
    "Nifty Smallcap 50",
    "Nifty Smallcap 100",
    "Nifty Smallcap 250",
    "Nifty Smallcap 500",
    "Nifty Auto",
    "Nifty Bank",
    "Nifty Cement",
    "Nifty Capital Goods",
    "Nifty Chemicals",
    "Nifty Commercial & Transport Services",
    "Nifty Construction",
    "Nifty Consumer Durables",
    "Nifty Consumer Services",
    "Nifty Financial Services",
    "Nifty Financial Services 25/50",
    "Nifty Financial Services Ex-Bank",
    "Nifty FMCG",
    "Nifty Healthcare",
    "Nifty Hospitals",
    "Nifty Housing Finance",
    "Nifty Insurance",
    "Nifty IT",
    "Nifty Media",
    "Nifty Metal",
    "Nifty NBFC",
    "Nifty Oil & Gas",
    "Nifty Pharma",
    "Nifty Power",
    "Nifty Private Bank",
    "Nifty PSU Bank",
    "Nifty Realty",
    "Nifty REITs & Realty",
    "Nifty Retail",
    "Nifty Telecommunications",
    "Nifty500 Healthcare",
    "Nifty MidSmall Financial Services",
    "Nifty MidSmall Healthcare",
    "Nifty MidSmall IT & Telecom",
    "Nifty AI Catalysts",
    "Nifty Capital Markets",
    "Nifty Commodities",
    "Nifty Conglomerate 50",
    "Nifty Core Housing",
    "Nifty CPSE",
    "Nifty EV & New Age Automotive",
    "Nifty Energy",
    "Nifty Housing",
    "Nifty India Consumption",
    "Nifty India Defence",
    "Nifty India Defence Equal Weight",
    "Nifty India Digital",
    "Nifty India Infrastructure & Logistics",
    "Nifty India Internet",
    "Nifty India Manufacturing",
    "Nifty India New Age Consumption",
    "Nifty India Railways PSU",
    "Nifty India Tourism",
    "Nifty Infrastructure",
    "Nifty IPO",
    "Nifty Midcap Liquid 15",
    "Nifty MidSmall India Consumption",
    "Nifty MNC",
    "Nifty Mobility",
    "Nifty PSE",
    "Nifty REITs & InvITs",
    "Nifty REITs & InvITs 90:10",
    "Nifty Rural",
    "Nifty Non-Cyclical Consumer",
    "Nifty Services Sector",
    "Nifty Shariah 25",
    "Nifty Small Finance Banks & Microfinance Institutions",
    "Nifty Sugar & Ethanol",
    "Nifty100 Liquid 15",
    "Nifty50 Shariah",
    "Nifty500 Shariah",
    "Nifty500 Multicap India Manufacturing 50:30:20",
    "Nifty500 Multicap Infrastructure 50:30:20",
    "Nifty500 Ahimsa",
    "Nifty SME Emerge",
    "Nifty Transportation & Logistics",
    "Nifty Waves",
    "Nifty100 ESG",
    "Nifty100 Enhanced ESG",
    "Nifty100 ESG Sector Leaders",
]

INDICATOR_META = {
    "name": "Mansfield Relative Strength",
    "default_enabled": True,
    "overlay": False,
    "requires_benchmark": True,
    "default_style": {
        "color": "#00BCD4",
        "opacity": 100,
        "lineWidth": 2,
        "lineStyle": 0,  # 0 = Solid, 2 = Dashed, 1 = Dotted
    },
    "params": {
        "benchmark": {
            "type": "select",
            "label": "Benchmark Index",
            "default": "Nifty 500",
            "options": [{"value": idx, "label": idx} for idx in BENCHMARK_INDICES],
        },
        "length": {
            "type": "int",
            "label": "MA Length",
            "default": 52,
            "min": 2,
            "max": 500,
        },
        "show_zero_line": {
            "type": "bool",
            "label": "Show Zero Line",
            "default": True,
        },
    },
}


def calculate(
    df: pd.DataFrame,
    benchmark: str = "Nifty 500",
    length: int = 52,
    show_zero_line: bool = True,
    benchmark_df: pd.DataFrame = None,
):
    zero_flag = bool(show_zero_line)

    if benchmark_df is None or benchmark_df.empty or df.empty:
        return [
            {
                "id": "mansfield_rs",
                "type": "Line",
                "name": f"Mansfield RS ({benchmark}, {length})",
                "overlay": False,
                "showZeroLine": zero_flag,
                "data": [],
            }
        ]

    n = max(2, int(length))
    aligned = pd.DataFrame(index=df.index)
    aligned["stock_close"] = pd.to_numeric(df["Close"], errors="coerce")
    aligned["bench_close"] = pd.to_numeric(
        benchmark_df["Close"].reindex(df.index), errors="coerce"
    )
    aligned = aligned.dropna()
    aligned = aligned[aligned["bench_close"] > 0]

    if aligned.empty:
        return [
            {
                "id": "mansfield_rs",
                "type": "Line",
                "name": f"Mansfield RS ({benchmark}, {n})",
                "overlay": False,
                "showZeroLine": zero_flag,
                "data": [],
            }
        ]

    rs = aligned["stock_close"] / aligned["bench_close"]
    rs_ma = rs.rolling(window=n, min_periods=n).mean()
    mrs = ((rs / rs_ma) - 1.0) * 100.0

    series_data = [
        {"time": idx.strftime("%Y-%m-%d"), "value": round(float(val), 2)}
        for idx, val in mrs.dropna().items()
    ]

    return [
        {
            "id": "mansfield_rs",
            "type": "Line",
            "name": f"Mansfield RS ({benchmark}, {n})",
            "overlay": False,
            "showZeroLine": zero_flag,
            "data": series_data,
        }
    ]

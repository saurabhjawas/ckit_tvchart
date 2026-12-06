**Please note:** 
1) this utility is to perform analysis of NSE stocks only on daily, weekly or monthly charts
2) the index.html is referring the "trading view light weight charts" library at this url : https://unpkg.com/lightweight-charts/dist/lightweight-charts.standalone.production.js     . The back of this javascript file is stored as this file "./static/backup_of_light_weight_charts_library.js"

**Please perform these steps to use this utility**

1) create virtual environment: python -m venv .venv
2) Activate the Environment
 Windows (Command Prompt): .venv\Scripts\activate
 Windows (PowerShell): .venv\Scripts\Activate.ps1
3) Install python dependencies : pip install -r requirements.txt
4) Command to start the utility: uvicorn main:app --reload
5) Open this url in browser: http://127.0.0.1:8000/


**The default settings** of this utility can se set by modifying the *config.json* file. Below is the content that can be used in case you mess up the *config.json* file. 

```json
{
  "chart": {
    "default_symbol": "RELIANCE",
    "timeframe": "D",
    "history_months": 250,
    "closed_sessions": true,
    "log_scale": true,
    "price_indicator_labels": false,
    "gridlines": true,
    "light_theme": false,
    "stock_name_visible": true,
    "crosshair_values": true
  },
  "panels": {
    "watchlist_visible": true,
    "indicators_visible": false
  },
  "volume": {
    "visible": true,
    "type": "histogram",
    "opacity": 30,
    "ma_enabled": true,
    "ma_length": 9,
    "ma_color": "#ff9800"
  },
  "indicators": {
    "ma": {
      "enabled": true,
      "params": {
        "ma1_enabled": true,
        "ma1_type": "ema",
        "ma1_length": 10,
        "ma2_enabled": false,
        "ma2_type": "sma",
        "ma2_length": 50,
        "ma3_enabled": false,
        "ma3_type": "sma",
        "ma3_length": 100,
        "ma4_enabled": false,
        "ma4_type": "sma",
        "ma4_length": 200,
        "ma5_enabled": false,
        "ma5_type": "ema",
        "ma5_length": 14
      },
      "series_style": {
        "ma1": {
          "color": "#EE4B2B",
          "opacity": 100,
          "lineWidth": 1,
          "lineStyle": 0
        },
        "ma2": {
          "color": "#FF9800",
          "opacity": 100,
          "lineWidth": 1,
          "lineStyle": 0
        },
        "ma3": {
          "color": "#26A69A",
          "opacity": 100,
          "lineWidth": 1,
          "lineStyle": 0
        },
        "ma4": {
          "color": "#E91E63",
          "opacity": 100,
          "lineWidth": 1,
          "lineStyle": 0
        },
        "ma5": {
          "color": "#AB47BC",
          "opacity": 100,
          "lineWidth": 1,
          "lineStyle": 0
        }
      }
    },
    "rsi": {
      "enabled": true,
      "params": {
        "length": 14,
        "level_30": true,
        "level_40": true,
        "level_50": true,
        "level_60": true,
        "level_70": true
      },
      "style": {
        "color": "#9C27B0",
        "opacity": 100,
        "lineWidth": 2,
        "lineStyle": 0
      }
    },
    "darvas_box": {
      "enabled": true,
      "params": {
        "length": 5
      },
      "series_style": {
        "top": {
          "color": "#26a69a",
          "opacity": 30,
          "lineWidth": 4,
          "lineStyle": 0
        },
        "bottom": {
          "color": "#ef5350",
          "opacity": 30,
          "lineWidth": 4,
          "lineStyle": 0
        }
      }
    },
    "mansfield_rs": {
      "enabled": false,
      "params": {
        "benchmark": "Nifty 500",
        "length": 52,
        "show_zero_line": true
      },
      "style": {
        "color": "#00BCD4",
        "opacity": 100,
        "lineWidth": 1,
        "lineStyle": 0
      }
    },
    "pocket_pivot": {
      "enabled": false,
      "params": {
        "lookback": 10,
        "day_basis": "candle"
      },
      "style": {
        "color": "#00E676",
        "opacity": 100,
        "lineWidth": 2,
        "lineStyle": 0
      }
    }
  },
  "drawings": {
    "default_color": "#E75480",
    "tools": {
      "hline": {
        "color": "#E75480",
        "opacity": 100,
        "lineWidth": 2,
        "lineStyle": 2,
        "fontSize": 11
      },
      "trendline": {
        "color": "#E75480",
        "opacity": 100,
        "lineWidth": 2,
        "lineStyle": 0,
        "extendLeft": false,
        "extendRight": false
      },
      "ray": {
        "color": "#E75480",
        "opacity": 100,
        "lineWidth": 2,
        "lineStyle": 0,
        "extendLeft": false,
        "extendRight": true
      },
      "segment": {
        "color": "#E75480",
        "opacity": 100,
        "lineWidth": 2,
        "lineStyle": 0
      },
      "rect": {
        "color": "#E75480",
        "opacity": 100,
        "lineWidth": 2,
        "lineStyle": 0,
        "fillOpacity": 18
      },
      "fib": {
        "color": "#E75480",
        "opacity": 100,
        "lineWidth": 2,
        "lineStyle": 0
      },
      "channel": {
        "color": "#E75480",
        "opacity": 100,
        "lineWidth": 2,
        "lineStyle": 0,
        "fillOpacity": 18
      },
      "measure": {
        "color": "#E75480",
        "opacity": 100,
        "lineWidth": 2,
        "lineStyle": 0,
        "fillOpacity": 18
      },
      "pricerange": {
        "color": "#E75480",
        "opacity": 100,
        "lineWidth": 2,
        "lineStyle": 0,
        "fillOpacity": 18
      },
      "brush": {
        "color": "#E75480",
        "opacity": 100,
        "lineWidth": 2,
        "lineStyle": 0
      },
      "text": {
        "color": "#E75480",
        "opacity": 100,
        "lineWidth": 2,
        "lineStyle": 0,
        "fontSize": 12
      }
    }
  }
}
```
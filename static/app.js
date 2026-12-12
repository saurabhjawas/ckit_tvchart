function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const state = {
  appConfig: {},
  currentSymbol: "RELIANCE",
  currentStockName: "RELIANCE",
  isStockNameVisible: true,
  currentTF: "D",
  closedSessions: true,
  isLogScale: true,
  showCrosshairValues: true,
  showPriceIndicatorLabels: false,
  showGridlines: true,
  isLightTheme: false,
  latestCandles: [],
  candleIndexByTime: {},
  latestVolumes: [],
  volumeByTime: {},
  currentVolType: null,
  indicatorMeta: {},
  activeIndicators: {},
  renderedSeriesMap: {},
  paneBadges: [],
  watchlistState: { active_id: "wl_1", watchlists: [] },
  symbolNameCache: {},
  lastCrosshairParam: null,
  latestBarSnapshot: null,
  // Drawing state
  drawings: [],
  selectedDrawingId: null,
  activeTool: "select",
  draftDrawing: null,
  dragState: null,
  hoverDrawingId: null,
};

let seriesMarkersPlugin = null;

let chartLoadRequestId = 0;

// --- Top-Left Stock Full Name & Eye Toggle ---
const stockFullNameEl = document.getElementById("stock-full-name");
const toggleStockNameBtn = document.getElementById("toggle-stock-name-btn");
const eyeIconOpen = document.getElementById("eye-icon-open");
const eyeIconClosed = document.getElementById("eye-icon-closed");
const mainCrosshairLegendEl = document.getElementById("main-crosshair-legend");

function renderStockNameOverlay() {
  stockFullNameEl.textContent = state.currentStockName || state.currentSymbol;
  stockFullNameEl.classList.toggle("hidden-name", !state.isStockNameVisible);
  eyeIconOpen.style.display = state.isStockNameVisible ? "block" : "none";
  eyeIconClosed.style.display = state.isStockNameVisible ? "none" : "block";
}

toggleStockNameBtn.addEventListener("click", () => {
  state.isStockNameVisible = !state.isStockNameVisible;
  renderStockNameOverlay();
});

async function resolveStockFullName(symbol, fallbackName = null) {
  const sym = (symbol || "").toUpperCase();
  if (!sym) return;
  if (fallbackName) {
    state.symbolNameCache[sym] = fallbackName;
    state.currentStockName = fallbackName;
    renderStockNameOverlay();
    return;
  }
  if (state.symbolNameCache[sym]) {
    state.currentStockName = state.symbolNameCache[sym];
    renderStockNameOverlay();
    return;
  }
  state.currentStockName = sym;
  renderStockNameOverlay();
  try {
    const res = await fetch(`/api/symbols?q=${encodeURIComponent(sym)}`);
    if (res.ok) {
      const items = await res.json();
      const exact = items.find(i => (i.symbol || "").toUpperCase() === sym);
      const resolved = (exact && exact.name) || sym;
      state.symbolNameCache[sym] = resolved;
      if (state.currentSymbol.toUpperCase() === sym) {
        state.currentStockName = resolved;
        renderStockNameOverlay();
      }
    }
  } catch (_) {
    // Keep fallback symbol on network error
  }
}

// --- Header Panel & Chart Scale Controls ---
const drawingToolbar = document.getElementById("drawing-toolbar");
const watchlistPanel = document.getElementById("watchlist-panel");
const indicatorsPanel = document.getElementById("indicators-panel");
const toggleDrawingsBtn = document.getElementById("toggle-drawings-btn");
const toggleWatchlistBtn = document.getElementById("toggle-watchlist-btn");
const toggleIndicatorsBtn = document.getElementById("toggle-indicators-btn");
const toggleClosedSessionsBtn = document.getElementById("toggle-closed-sessions-btn");
const toggleLogBtn = document.getElementById("toggle-log-btn");
const resetChartBtn = document.getElementById("reset-chart-btn");
const toggleCrosshairValuesBtn = document.getElementById("toggle-crosshair-values-btn");
const togglePriceIndLabelsBtn = document.getElementById("toggle-price-ind-labels-btn");
const toggleGridBtn = document.getElementById("toggle-grid-btn");
const toggleThemeBtn = document.getElementById("toggle-theme-btn");

function resizeMainChart() {
  mainChart.resize(mainContainer.clientWidth, mainContainer.clientHeight);
  resizeDrawingCanvas();
  positionPaneBadges();
}

toggleDrawingsBtn.addEventListener("click", () => {
  const isHidden = drawingToolbar.classList.toggle("hidden");
  toggleDrawingsBtn.classList.toggle("active", !isHidden);
  if (isHidden) {
    setActiveTool("select");
  }
  resizeMainChart();
});

toggleWatchlistBtn.addEventListener("click", () => {
  const isHidden = watchlistPanel.classList.toggle("hidden");
  toggleWatchlistBtn.classList.toggle("active", !isHidden);
  resizeMainChart();
});

toggleIndicatorsBtn.addEventListener("click", () => {
  const isHidden = indicatorsPanel.classList.toggle("hidden");
  toggleIndicatorsBtn.classList.toggle("active", !isHidden);
  resizeMainChart();
});

toggleClosedSessionsBtn.addEventListener("click", () => {
  state.closedSessions = !state.closedSessions;
  toggleClosedSessionsBtn.classList.toggle("active", state.closedSessions);
  loadChart();
});

// --- Config File Loader & Application ---
async function loadAppConfig() {
  try {
    const res = await fetch("/api/config");
    if (res.ok) {
      const cfg = await res.json();
      state.appConfig = cfg && typeof cfg === "object" ? cfg : {};
    }
  } catch (_) {
    state.appConfig = {};
  }
}

function applyPreIndicatorConfig() {
  const cfg = state.appConfig || {};
  const chartCfg = cfg.chart || {};
  const panelsCfg = cfg.panels || {};
  const volCfg = cfg.volume || {};

  if (typeof chartCfg.default_symbol === "string" && chartCfg.default_symbol.trim()) {
    state.currentSymbol = chartCfg.default_symbol.trim().toUpperCase();
    state.currentStockName = state.currentSymbol;
    document.getElementById("active-symbol").textContent = state.currentSymbol;
  }

  if (["D", "W", "M"].includes(chartCfg.timeframe)) {
    state.currentTF = chartCfg.timeframe;
    document.querySelectorAll("#tf-buttons button").forEach(btn => {
      btn.classList.toggle("active", btn.dataset.tf === state.currentTF);
    });
  }

  if (typeof chartCfg.closed_sessions === "boolean") {
    state.closedSessions = chartCfg.closed_sessions;
  }
  toggleClosedSessionsBtn.classList.toggle("active", state.closedSessions);

  if (typeof chartCfg.log_scale === "boolean") {
    state.isLogScale = chartCfg.log_scale;
  }
  toggleLogBtn.classList.toggle("active", state.isLogScale);

  if (typeof chartCfg.crosshair_values === "boolean") {
    state.showCrosshairValues = chartCfg.crosshair_values;
  } else {
    state.showCrosshairValues = true;
  }
  toggleCrosshairValuesBtn.classList.toggle("active", state.showCrosshairValues);

  if (typeof chartCfg.price_indicator_labels === "boolean") {
    state.showPriceIndicatorLabels = chartCfg.price_indicator_labels;
  }
  togglePriceIndLabelsBtn.classList.toggle("active", state.showPriceIndicatorLabels);

  if (typeof chartCfg.gridlines === "boolean") {
    state.showGridlines = chartCfg.gridlines;
  }
  toggleGridBtn.classList.toggle("active", state.showGridlines);

  if (typeof chartCfg.light_theme === "boolean") {
    state.isLightTheme = chartCfg.light_theme;
  }
  document.body.classList.toggle("light-theme", state.isLightTheme);
  toggleThemeBtn.classList.toggle("active", state.isLightTheme);
  toggleThemeBtn.textContent = state.isLightTheme ? "Dark Theme" : "Light Theme";

  if (typeof chartCfg.stock_name_visible === "boolean") {
    state.isStockNameVisible = chartCfg.stock_name_visible;
  }

  const drawingsCfg = cfg.drawings || {};
  if (typeof drawingsCfg.default_color === "string" && drawingsCfg.default_color.trim()) {
    drawColorPicker.value = drawingsCfg.default_color.trim().toLowerCase();
  }

  if (typeof panelsCfg.drawings_visible === "boolean") {
    drawingToolbar.classList.toggle("hidden", !panelsCfg.drawings_visible);
    toggleDrawingsBtn.classList.toggle("active", panelsCfg.drawings_visible);
  }

  if (typeof panelsCfg.watchlist_visible === "boolean") {
    watchlistPanel.classList.toggle("hidden", !panelsCfg.watchlist_visible);
    toggleWatchlistBtn.classList.toggle("active", panelsCfg.watchlist_visible);
  }

  if (typeof panelsCfg.indicators_visible === "boolean") {
    indicatorsPanel.classList.toggle("hidden", !panelsCfg.indicators_visible);
    toggleIndicatorsBtn.classList.toggle("active", panelsCfg.indicators_visible);
  }

  if (typeof volCfg.visible === "boolean") {
    document.getElementById("vol-visible").checked = volCfg.visible;
  }
  if (volCfg.type === "histogram" || volCfg.type === "columns") {
    document.getElementById("vol-type").value = volCfg.type;
  }
  if (volCfg.opacity !== undefined) {
    const op = Math.max(5, Math.min(100, Number(volCfg.opacity) || 40));
    document.getElementById("vol-opacity").value = String(op);
    document.getElementById("vol-opacity-val").textContent = `${op}%`;
  }
  if (typeof volCfg.ma_enabled === "boolean") {
    document.getElementById("vol-ma-enabled").checked = volCfg.ma_enabled;
  }
  if (volCfg.ma_length !== undefined) {
    document.getElementById("vol-ma-length").value = String(Number(volCfg.ma_length) || 9);
  }
  if (typeof volCfg.ma_color === "string" && volCfg.ma_color) {
    document.getElementById("vol-ma-color").value = volCfg.ma_color;
  }

  applyGridAndThemeToChart();
  applyPriceIndicatorLabelVisibility();
  applyPriceScaleMode();
  resizeMainChart();
}

// --- Watchlist Logic ---
function getActiveWatchlist() {
  return (
    state.watchlistState.watchlists.find(w => w.id === state.watchlistState.active_id) ||
    state.watchlistState.watchlists[0] ||
    null
  );
}

function renderWatchlistsUI() {
  const sel = document.getElementById("wl-select");
  const countEl = document.getElementById("wl-count");
  const newBtn = document.getElementById("wl-new-btn");
  const listEl = document.getElementById("wl-stocks-list");
  const flagFilter = document.getElementById("wl-flag-filter").value;

  countEl.textContent = `${state.watchlistState.watchlists.length} / 10`;
  newBtn.disabled = state.watchlistState.watchlists.length >= 10;

  sel.innerHTML = state.watchlistState.watchlists
    .map(w => {
      const safeId = escapeHtml(w.id);
      const safeName = escapeHtml(w.name);
      const selectedAttr = w.id === state.watchlistState.active_id ? "selected" : "";
      return `<option value="${safeId}" ${selectedAttr}>${safeName}</option>`;
    })
    .join("");

  const activeWl = getActiveWatchlist();
  if (!activeWl) {
    listEl.innerHTML = "";
    return;
  }

  const filtered = (activeWl.stocks || []).filter(item => {
    const f = (item.flag || "").toUpperCase();
    if (flagFilter === "ALL") return true;
    if (flagFilter === "NONE") return f === "";
    return f === flagFilter;
  });

  if (!filtered.length) {
    listEl.innerHTML = `<div style="font-size:12px; color:var(--text-muted); padding:8px;">No stocks matching filter.</div>`;
    return;
  }

  listEl.innerHTML = filtered
    .map(item => {
      const sym = String(item.symbol || "").toUpperCase();
      const safeSym = escapeHtml(sym);
      const flg = (item.flag || "").toUpperCase();
      const isSel = sym === state.currentSymbol.toUpperCase() ? "selected" : "";
      return `
        <div class="wl-row ${isSel}">
          <span class="wl-sym" data-sym="${safeSym}">${safeSym}</span>
          <select class="wl-flag-select" data-sym="${safeSym}" title="Stock flag">
            <option value="" ${flg === "" ? "selected" : ""}>-</option>
            <option value="A" ${flg === "A" ? "selected" : ""}>A</option>
            <option value="B" ${flg === "B" ? "selected" : ""}>B</option>
            <option value="C" ${flg === "C" ? "selected" : ""}>C</option>
            <option value="D" ${flg === "D" ? "selected" : ""}>D</option>
            <option value="E" ${flg === "E" ? "selected" : ""}>E</option>
          </select>
          <button class="wl-remove-btn" data-sym="${safeSym}" title="Remove from watchlist">&#10005;</button>
        </div>`;
    })
    .join("");
}

async function loadWatchlists() {
  const res = await fetch("/api/watchlists");
  state.watchlistState = await res.json();
  renderWatchlistsUI();
}

document.getElementById("wl-select").addEventListener("change", async (e) => {
  const wlId = e.target.value;
  document.getElementById("wl-csv-status").textContent = "";
  const res = await fetch(`/api/watchlists/${encodeURIComponent(wlId)}/select`, { method: "POST" });
  if (res.ok) {
    state.watchlistState = await res.json();
    renderWatchlistsUI();
  }
});

document.getElementById("wl-new-btn").addEventListener("click", async () => {
  const nextIdx = state.watchlistState.watchlists.length + 1;
  const name = prompt("Enter watchlist name:", `Watchlist ${nextIdx}`);
  if (name === null) return;
  const res = await fetch("/api/watchlists", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: name.trim() || `Watchlist ${nextIdx}` }),
  });
  if (res.ok) {
    state.watchlistState = await res.json();
    renderWatchlistsUI();
  } else {
    const err = await res.json();
    alert(err.detail || "Could not create watchlist");
  }
});

document.getElementById("wl-rename-btn").addEventListener("click", async () => {
  const activeWl = getActiveWatchlist();
  if (!activeWl) return;
  const name = prompt("Rename watchlist:", activeWl.name);
  if (name === null || !name.trim()) return;
  const res = await fetch(`/api/watchlists/${encodeURIComponent(activeWl.id)}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: name.trim() }),
  });
  if (res.ok) {
    state.watchlistState = await res.json();
    renderWatchlistsUI();
  }
});

async function addStockToActiveWatchlist(symbolOverride = null) {
  const activeWl = getActiveWatchlist();
  if (!activeWl) return;
  const inputEl = document.getElementById("wl-add-input");
  const flagEl = document.getElementById("wl-add-flag");
  const sym = (symbolOverride || inputEl.value).trim().toUpperCase();
  if (!sym) return;

  const res = await fetch(`/api/watchlists/${encodeURIComponent(activeWl.id)}/stocks`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ symbol: sym, flag: flagEl.value }),
  });
  if (res.ok) {
    state.watchlistState = await res.json();
    inputEl.value = "";
    document.getElementById("wl-search-results").style.display = "none";
    renderWatchlistsUI();
  }
}

document.getElementById("wl-add-btn").addEventListener("click", () => addStockToActiveWatchlist());
document.getElementById("wl-add-input").addEventListener("keydown", (e) => {
  if (e.key === "Enter") addStockToActiveWatchlist();
});

// CSV Import Handler
const csvFileInput = document.getElementById("wl-csv-file");
document.getElementById("wl-import-csv-btn").addEventListener("click", () => {
  csvFileInput.value = "";
  csvFileInput.click();
});

csvFileInput.addEventListener("change", async (e) => {
  const file = e.target.files && e.target.files[0];
  if (!file) return;
  const activeWl = getActiveWatchlist();
  if (!activeWl) return;

  const selectedFlag = document.getElementById("wl-add-flag").value;
  const statusEl = document.getElementById("wl-csv-status");
  statusEl.textContent = "Importing CSV...";

  const formData = new FormData();
  formData.append("file", file);
  formData.append("flag", selectedFlag);

  const res = await fetch(`/api/watchlists/${encodeURIComponent(activeWl.id)}/import-csv`, {
    method: "POST",
    body: formData,
  });

  if (res.ok) {
    const payload = await res.json();
    state.watchlistState = payload.watchlists;
    renderWatchlistsUI();
    statusEl.textContent = `Added ${payload.added}, ignored ${payload.ignored} invalid.`;
  } else {
    const err = await res.json();
    statusEl.textContent = err.detail || "CSV import failed.";
  }
});

// Autocomplete for adding stock into watchlist
const wlAddInput = document.getElementById("wl-add-input");
const wlResultsBox = document.getElementById("wl-search-results");

let wlDebounce;
let wlSearchRequestId = 0;

wlAddInput.addEventListener("input", () => {
  clearTimeout(wlDebounce);

  const q = wlAddInput.value.trim();
  const requestId = ++wlSearchRequestId;

  if (!q) {
    wlResultsBox.style.display = "none";
    wlResultsBox.innerHTML = "";
    return;
  }

  wlDebounce = setTimeout(async () => {
    try {
      const res = await fetch(`/api/symbols?q=${encodeURIComponent(q)}`);

      if (!res.ok) return;

      const items = await res.json();

      if (requestId !== wlSearchRequestId) return;

      items.forEach(i => {
        if (i.symbol && i.name) {
          state.symbolNameCache[i.symbol.toUpperCase()] = i.name;
        }
      });

      wlResultsBox.innerHTML = items
        .map(item => {
          const safeSym = escapeHtml(item.symbol);
          const safeName = escapeHtml(item.name);
          return `<div class="search-item" data-sym="${safeSym}">
            <strong>${safeSym}</strong> &mdash; <span style="color:var(--text-muted)">${safeName}</span>
          </div>`;
        })
        .join("");

      wlResultsBox.style.display = items.length ? "block" : "none";
    } catch (err) {
      if (requestId === wlSearchRequestId) {
        wlResultsBox.style.display = "none";
      }
      console.error("Watchlist symbol search failed:", err);
    }
  }, 200);
});

wlResultsBox.addEventListener("click", (e) => {
  const row = e.target.closest(".search-item");
  if (row) {
    addStockToActiveWatchlist(row.dataset.sym);
  }
});

document.getElementById("wl-flag-filter").addEventListener("change", renderWatchlistsUI);

document.getElementById("wl-stocks-list").addEventListener("click", async (e) => {
  const activeWl = getActiveWatchlist();
  if (!activeWl) return;

  const symSpan = e.target.closest(".wl-sym");
  if (symSpan) {
    state.currentSymbol = symSpan.dataset.sym;
    renderWatchlistsUI();
    loadChart();
    return;
  }

  const remBtn = e.target.closest(".wl-remove-btn");
  if (remBtn) {
    const sym = remBtn.dataset.sym;
    const res = await fetch(
      `/api/watchlists/${encodeURIComponent(activeWl.id)}/stocks/${encodeURIComponent(sym)}`,
      { method: "DELETE" }
    );
    if (res.ok) {
      state.watchlistState = await res.json();
      renderWatchlistsUI();
    }
  }
});

document.getElementById("wl-stocks-list").addEventListener("change", async (e) => {
  const flagSel = e.target.closest(".wl-flag-select");
  if (!flagSel) return;
  const activeWl = getActiveWatchlist();
  if (!activeWl) return;

  const sym = flagSel.dataset.sym;
  const res = await fetch(`/api/watchlists/${encodeURIComponent(activeWl.id)}/stocks`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ symbol: sym, flag: flagSel.value }),
  });
  if (res.ok) {
    state.watchlistState = await res.json();
    renderWatchlistsUI();
  }
});

// --- Styling & Chart Logic ---
function hexToRgba(hex, opacityPct) {
  const clean = (hex || "#2962FF").replace("#", "");
  const r = parseInt(clean.substring(0, 2), 16) || 41;
  const g = parseInt(clean.substring(2, 4), 16) || 98;
  const b = parseInt(clean.substring(4, 6), 16) || 255;
  const a = Math.max(0, Math.min(1, Number(opacityPct) / 100));
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

function getSolidColorFor(indId, subId = "default", fallback = "#2962FF") {
  const scope = subId && subId !== "default"
    ? `[data-ind="${indId}"][data-sub="${subId}"]`
    : `[data-ind="${indId}"][data-sub="default"]`;
  const colorEl = document.querySelector(`.ind-style${scope}[data-prop="color"]`);
  return (colorEl && colorEl.value) ? colorEl.value : fallback;
}

function getStyleOptionsFor(indId, subId = "default") {
  const scope = subId && subId !== "default"
    ? `[data-ind="${indId}"][data-sub="${subId}"]`
    : `[data-ind="${indId}"][data-sub="default"]`;

  const colorEl = document.querySelector(`.ind-style${scope}[data-prop="color"]`);
  const opacityEl = document.querySelector(`.ind-style${scope}[data-prop="opacity"]`);
  const widthEl = document.querySelector(`.ind-style${scope}[data-prop="lineWidth"]`);
  const styleEl = document.querySelector(`.ind-style${scope}[data-prop="lineStyle"]`);

  if (!colorEl) return {};

  return {
    color: hexToRgba(colorEl.value, opacityEl.value),
    lineWidth: Number(widthEl.value),
    lineStyle: Number(styleEl.value),
  };
}

function applyLiveStyle(indId, subId = null) {
  Object.values(state.renderedSeriesMap).forEach(entry => {
    if (entry.indId === indId && (!subId || entry.subId === subId)) {
      entry.series.applyOptions(getStyleOptionsFor(indId, entry.subId));
      entry.color = getSolidColorFor(indId, entry.subId, entry.color);
    }
  });
  refreshLatestSnapshotColors();
  renderCrosshairReadout(state.lastCrosshairParam);
}

function setCandleMarkers(markers) {
  const safeMarkers = Array.isArray(markers) ? markers : [];
  if (typeof LightweightCharts.createSeriesMarkers === "function") {
    if (!seriesMarkersPlugin) {
      seriesMarkersPlugin = LightweightCharts.createSeriesMarkers(candleSeries, safeMarkers);
    } else {
      seriesMarkersPlugin.setMarkers(safeMarkers);
    }
  } else if (typeof candleSeries.setMarkers === "function") {
    candleSeries.setMarkers(safeMarkers);
  }
}

const mainContainer = document.getElementById("main-chart");
const paneLabelsLayer = document.getElementById("pane-labels-layer");

function getChartThemeOptions() {
  if (state.isLightTheme) {
    return {
      layout: {
        background: { color: "#ffffff" },
        textColor: "#131722",
        panes: {
          separatorColor: "#d8dce6",
          separatorHoverColor: "#2962ff",
          enableResize: true,
        },
      },
      grid: {
        vertLines: { color: "#e6e9ef", visible: state.showGridlines },
        horzLines: { color: "#e6e9ef", visible: state.showGridlines },
      },
      timeScale: { timeVisible: true, borderColor: "#d8dce6" },
      rightPriceScale: { borderColor: "#d8dce6" },
    };
  }
  return {
    layout: {
      background: { color: "#131722" },
      textColor: "#d1d4dc",
      panes: {
        separatorColor: "#2a2e39",
        separatorHoverColor: "#2962ff",
        enableResize: true,
      },
    },
    grid: {
      vertLines: { color: "#1e222d", visible: state.showGridlines },
      horzLines: { color: "#1e222d", visible: state.showGridlines },
    },
    timeScale: { timeVisible: true, borderColor: "#2a2e39" },
    rightPriceScale: { borderColor: "#2a2e39" },
  };
}

const mainChart = LightweightCharts.createChart(mainContainer, {
  ...getChartThemeOptions(),
  rightPriceScale: {
    ...(getChartThemeOptions().rightPriceScale),
    mode: state.isLogScale ? 1 : 0,
    autoScale: true,
  },
});

function applyGridAndThemeToChart() {
  const themeOpts = getChartThemeOptions();
  mainChart.applyOptions({
    layout: themeOpts.layout,
    grid: themeOpts.grid,
    timeScale: themeOpts.timeScale,
    rightPriceScale: themeOpts.rightPriceScale,
  });
  if (typeof mainChart.panes === "function") {
    mainChart.panes().forEach((pane, idx) => {
      if (idx > 0 && pane && typeof pane.applyOptions === "function") {
        pane.applyOptions({
          grid: themeOpts.grid,
        });
      }
    });
  }
  renderDrawingsCanvas();
}

toggleGridBtn.addEventListener("click", () => {
  state.showGridlines = !state.showGridlines;
  toggleGridBtn.classList.toggle("active", state.showGridlines);
  applyGridAndThemeToChart();
});

toggleThemeBtn.addEventListener("click", () => {
  state.isLightTheme = !state.isLightTheme;
  document.body.classList.toggle("light-theme", state.isLightTheme);
  toggleThemeBtn.classList.toggle("active", state.isLightTheme);
  toggleThemeBtn.textContent = state.isLightTheme ? "Dark Theme" : "Light Theme";
  applyGridAndThemeToChart();
});

function applyPriceIndicatorLabelVisibility() {
  const opts = {
    lastValueVisible: state.showPriceIndicatorLabels,
    priceLineVisible: state.showPriceIndicatorLabels,
  };
  candleSeries.applyOptions(opts);
  Object.values(state.renderedSeriesMap).forEach(entry => {
    entry.series.applyOptions(opts);
  });
}

togglePriceIndLabelsBtn.addEventListener("click", () => {
  state.showPriceIndicatorLabels = !state.showPriceIndicatorLabels;
  togglePriceIndLabelsBtn.classList.toggle("active", state.showPriceIndicatorLabels);
  applyPriceIndicatorLabelVisibility();
});

function clearCrosshairReadout() {
  mainCrosshairLegendEl.innerHTML = "";
  mainCrosshairLegendEl.classList.add("hidden");
  document.querySelectorAll(".pane-crosshair-values").forEach(el => {
    el.innerHTML = "";
    el.classList.add("hidden");
  });
}

toggleCrosshairValuesBtn.addEventListener("click", () => {
  state.showCrosshairValues = !state.showCrosshairValues;
  toggleCrosshairValuesBtn.classList.toggle("active", state.showCrosshairValues);
  renderCrosshairReadout(state.lastCrosshairParam);
});

function applyPriceScaleMode() {
  const mode = state.isLogScale ? 1 : 0;
  mainChart.priceScale("right", 0).applyOptions({ mode, autoScale: true });
  if (typeof mainChart.panes === "function") {
    mainChart.panes().forEach((pane, idx) => {
      if (idx > 0 && pane && typeof pane.getRightPriceScale === "function") {
        pane.getRightPriceScale().applyOptions({ mode: 0, autoScale: true });
      }
    });
  }
}

function resetChartView() {
  mainChart.timeScale().resetTimeScale();
  mainChart.priceScale("right", 0).applyOptions({ autoScale: true });
  if (typeof mainChart.panes === "function") {
    mainChart.panes().forEach(pane => {
      if (pane && typeof pane.getRightPriceScale === "function") {
        pane.getRightPriceScale().applyOptions({ autoScale: true });
      }
    });
  }
  requestAnimationFrame(() => {
    positionPaneBadges();
    renderDrawingsCanvas();
  });
}

toggleLogBtn.addEventListener("click", () => {
  state.isLogScale = !state.isLogScale;
  toggleLogBtn.classList.toggle("active", state.isLogScale);
  applyPriceScaleMode();
  resetChartView();
});

resetChartBtn.addEventListener("click", resetChartView);

document.addEventListener("keydown", (e) => {
  if (e.altKey && !e.ctrlKey && !e.metaKey && e.key.toLowerCase() === "r") {
    e.preventDefault();
    resetChartView();
  }
});

function formatImportantConfig(indId, indObj) {
  const params = state.activeIndicators[indId] || {};
  const metaParams = (state.indicatorMeta[indId] && state.indicatorMeta[indId].params) || {};

  if (indId === "mansfield_rs") {
    const bench = params.benchmark ?? metaParams.benchmark?.default ?? "Nifty 500";
    const length = params.length ?? metaParams.length?.default ?? 52;
    return `(${bench}, ${length})`;
  }

  const parts = [];
  for (const [k, cfg] of Object.entries(metaParams)) {
    if (cfg.type === "bool") continue;
    const val = params[k] !== undefined ? params[k] : cfg.default;
    if (val !== undefined && val !== "") {
      parts.push(String(val));
    }
  }
  if (parts.length) {
    return `(${parts.join(", ")})`;
  }

  const match = (indObj.name || "").match(/\(([^)]+)\)/);
  return match ? `(${match[1]})` : "";
}

function rebuildPaneBadges(indicatorsList, activeIds) {
  state.paneBadges = [];
  let nextSubPaneIndex = 1;

  indicatorsList.forEach((ind, idx) => {
    const indId = ind.id || activeIds[idx];
    const isOverlay = ind.overlay ?? true;
    if (isOverlay) return;

    const paneIndex = nextSubPaneIndex++;
    const metaName = (state.indicatorMeta[indId] && state.indicatorMeta[indId].name) || ind.name || indId;
    const baseName = metaName.replace(/\s*\([^)]*\)\s*$/, "").trim();
    const cfgText = formatImportantConfig(indId, ind);

    state.paneBadges.push({
      paneIndex,
      indId,
      title: baseName,
      cfg: cfgText,
    });
  });

  renderPaneBadgeElements();
  positionPaneBadges();
}

function renderPaneBadgeElements() {
  paneLabelsLayer.innerHTML = state.paneBadges
    .map(
      (b, i) => `
        <div class="pane-header-badge" id="pane-badge-${i}" data-pane-index="${b.paneIndex}">
          <span>${escapeHtml(b.title)}${b.cfg ? `<span class="pane-cfg">${escapeHtml(b.cfg)}</span>` : ""}</span>
          <span class="pane-crosshair-values hidden" id="pane-ch-val-${b.paneIndex}"></span>
        </div>
      `
    )
    .join("");
}

function applySubPaneHeights() {
  const panes = typeof mainChart.panes === "function" ? mainChart.panes() : [];
  const subPaneCount = Math.max(0, panes.length - 1);
  if (subPaneCount === 0) {
    positionPaneBadges();
    return;
  }

  const subStretch = 0.12;
  const mainStretch = Math.max(0.20, 1.0 - subStretch * subPaneCount);

  if (panes[0] && typeof panes[0].setStretchFactor === "function") {
    panes[0].setStretchFactor(mainStretch);
  }

  for (let i = 1; i < panes.length; i++) {
    const pane = panes[i];
    if (pane && typeof pane.setStretchFactor === "function") {
      pane.setStretchFactor(subStretch);
    }
  }

  positionPaneBadges();
}

function positionPaneBadges() {
  if (!state.paneBadges.length) return;
  const panes = typeof mainChart.panes === "function" ? mainChart.panes() : [];
  const wrapperRect = document.getElementById("charts-wrapper").getBoundingClientRect();

  let cumulativeTop = 0;
  const paneTops = panes.map((p, idx) => {
    const top = cumulativeTop;
    let h = 0;
    if (p && typeof p.getHeight === "function") {
      h = p.getHeight();
    } else if (p && typeof p.getElement === "function") {
      const el = p.getElement();
      if (el) h = el.getBoundingClientRect().height;
    }
    if (!h && idx > 0) h = 160;
    cumulativeTop += h + 1;
    return top;
  });

  state.paneBadges.forEach((b, i) => {
    const el = document.getElementById(`pane-badge-${i}`);
    if (!el) return;

    let topPx = null;
    const paneApi = panes[b.paneIndex];
    if (paneApi && typeof paneApi.getElement === "function") {
      const pEl = paneApi.getElement();
      if (pEl) {
        topPx = pEl.getBoundingClientRect().top - wrapperRect.top + 8;
      }
    }
    if (topPx === null || Number.isNaN(topPx)) {
      topPx = (paneTops[b.paneIndex] ?? (b.paneIndex * 161)) + 8;
    }

    el.style.top = `${Math.max(4, Math.round(topPx))}px`;
  });
}

const candleSeries = mainChart.addSeries(
  LightweightCharts.CandlestickSeries,
  {
    upColor: "#26a69a",
    downColor: "#ef5350",
    borderVisible: false,
    wickUpColor: "#26a69a",
    wickDownColor: "#ef5350",
    lastValueVisible: state.showPriceIndicatorLabels,
    priceLineVisible: state.showPriceIndicatorLabels,
  },
  0
);

const VOLUME_SCALE_ID = "volume-overlay";
let volumeSeries = null;
let volumeMaSeries = null;

function createVolumeSeries(volType) {
  if (volumeSeries) {
    mainChart.removeSeries(volumeSeries);
    volumeSeries = null;
  }
  if (volType === "columns") {
    volumeSeries = mainChart.addSeries(
      LightweightCharts.BarSeries,
      {
        priceFormat: { type: "volume" },
        priceScaleId: VOLUME_SCALE_ID,
        thinBars: false,
      },
      0
    );
  } else {
    volumeSeries = mainChart.addSeries(
      LightweightCharts.HistogramSeries,
      {
        priceFormat: { type: "volume" },
        priceScaleId: VOLUME_SCALE_ID,
      },
      0
    );
  }
  mainChart.priceScale(VOLUME_SCALE_ID, 0).applyOptions({
    scaleMargins: { top: 0.80, bottom: 0 },
  });
  state.currentVolType = volType;
}

function ensureVolumeMaSeries() {
  if (!volumeMaSeries) {
    volumeMaSeries = mainChart.addSeries(
      LightweightCharts.LineSeries,
      {
        priceScaleId: VOLUME_SCALE_ID,
        lineWidth: 2,
        priceLineVisible: false,
        lastValueVisible: false,
      },
      0
    );
  }
}

function computeVolumeMA(volItems, period) {
  const len = Math.max(1, Number(period) || 9);
  const out = [];
  let sum = 0;
  for (let i = 0; i < volItems.length; i++) {
    sum += Number(volItems[i].value || 0);
    if (i >= len) {
      sum -= Number(volItems[i - len].value || 0);
    }
    if (i >= len - 1) {
      out.push({
        time: volItems[i].time,
        value: Number((sum / len).toFixed(2)),
      });
    }
  }
  return out;
}

function refreshLatestSnapshotColors() {
  if (!state.latestBarSnapshot) return;
  const maColor = document.getElementById("vol-ma-color").value || "#ff9800";
  const maLen = Number(document.getElementById("vol-ma-length").value) || 9;
  if (state.latestBarSnapshot.volMa) {
    state.latestBarSnapshot.volMa.color = maColor;
    state.latestBarSnapshot.volMa.length = maLen;
  }
  if (Array.isArray(state.latestBarSnapshot.seriesValues)) {
    state.latestBarSnapshot.seriesValues.forEach(sv => {
      const rendered = state.renderedSeriesMap[sv.key];
      if (rendered) {
        sv.color = rendered.color;
        sv.label = rendered.label;
        sv.paneIndex = rendered.paneIndex;
      }
    });
  }
}

function syncLatestSnapshotVolume() {
  if (!state.latestBarSnapshot) return;
  const dt = state.latestBarSnapshot.time;
  const volVisible = document.getElementById("vol-visible").checked;
  const volMaEnabled = document.getElementById("vol-ma-enabled").checked;
  const maLen = Number(document.getElementById("vol-ma-length").value) || 9;
  const maColor = document.getElementById("vol-ma-color").value || "#ff9800";

  if (!volVisible) {
    state.latestBarSnapshot.volume = null;
    state.latestBarSnapshot.volMa = null;
    return;
  }

  const volVal = dt && Object.prototype.hasOwnProperty.call(state.volumeByTime, dt)
    ? state.volumeByTime[dt]
    : null;
  state.latestBarSnapshot.volume = volVal;

  if (volMaEnabled) {
    const maSeriesData = computeVolumeMA(state.latestVolumes, maLen);
    const lastMa = maSeriesData.length ? maSeriesData[maSeriesData.length - 1] : null;
    if (lastMa && lastMa.time === dt) {
      state.latestBarSnapshot.volMa = {
        value: lastMa.value,
        length: maLen,
        color: maColor,
      };
    } else {
      state.latestBarSnapshot.volMa = null;
    }
  } else {
    state.latestBarSnapshot.volMa = null;
  }
}

function renderVolumeAndMA() {
  const visible = document.getElementById("vol-visible").checked;
  const volType = document.getElementById("vol-type").value;
  const opacityPct = Number(document.getElementById("vol-opacity").value);
  document.getElementById("vol-opacity-val").textContent = `${opacityPct}%`;

  const maEnabled = document.getElementById("vol-ma-enabled").checked;
  const maLength = Number(document.getElementById("vol-ma-length").value) || 9;
  const maColor = document.getElementById("vol-ma-color").value;

  if (!volumeSeries || state.currentVolType !== volType) {
    createVolumeSeries(volType);
  }

  if (!visible) {
    volumeSeries.setData([]);
    if (volumeMaSeries) volumeMaSeries.setData([]);
    syncLatestSnapshotVolume();
    renderCrosshairReadout(state.lastCrosshairParam);
    return;
  }

  const alpha = Math.max(0.05, Math.min(1, opacityPct / 100));
  const upColor = `rgba(38, 166, 154, ${alpha})`;
  const downColor = `rgba(239, 83, 80, ${alpha})`;

  if (volType === "columns") {
    const barData = state.latestVolumes.map(item => ({
      time: item.time,
      open: 0,
      high: item.value,
      low: 0,
      close: item.value,
      color: item.isUp ? upColor : downColor,
    }));
    volumeSeries.setData(barData);
  } else {
    const histData = state.latestVolumes.map(item => ({
      time: item.time,
      value: item.value,
      color: item.isUp ? upColor : downColor,
    }));
    volumeSeries.setData(histData);
  }

  ensureVolumeMaSeries();
  volumeMaSeries.applyOptions({ color: maColor });
  if (maEnabled) {
    volumeMaSeries.setData(computeVolumeMA(state.latestVolumes, maLength));
  } else {
    volumeMaSeries.setData([]);
  }

  syncLatestSnapshotVolume();
  renderCrosshairReadout(state.lastCrosshairParam);
}

// --- Crosshair Hover Readout Formatting & Rendering ---
function formatCrosshairTime(timeVal) {
  if (!timeVal) return "";
  if (typeof timeVal === "string") return timeVal;
  if (typeof timeVal === "object" && timeVal.year !== undefined) {
    const y = String(timeVal.year);
    const m = String(timeVal.month).padStart(2, "0");
    const d = String(timeVal.day).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }
  return String(timeVal);
}

function formatPriceNumber(val) {
  const n = Number(val);
  if (!Number.isFinite(n)) return "-";
  return n.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatVolumeNumber(val) {
  const n = Number(val);
  if (!Number.isFinite(n)) return "-";
  const abs = Math.abs(n);
  if (abs >= 1e7) return `${(n / 1e7).toFixed(2)} Cr`;
  if (abs >= 1e5) return `${(n / 1e5).toFixed(2)} L`;
  if (abs >= 1e3) return `${(n / 1e3).toFixed(2)} K`;
  return Math.round(n).toLocaleString("en-IN");
}

function extractPointNumericValue(pointData) {
  if (!pointData || typeof pointData !== "object") return null;
  if (typeof pointData.value === "number" && Number.isFinite(pointData.value)) {
    return pointData.value;
  }
  if (typeof pointData.close === "number" && Number.isFinite(pointData.close)) {
    return pointData.close;
  }
  return null;
}

function buildLegendHtmlFromPayload(payload) {
  if (!payload) return { overlayHtml: "", subPaneItemsMap: {} };

  const overlayParts = [];
  const subPaneItemsMap = {};

  if (payload.dateStr) {
    overlayParts.push(`<span class="ch-item"><span class="ch-val">${escapeHtml(payload.dateStr)}</span></span>`);
  }

  const c = payload.candle;
  if (c && typeof c.open === "number") {
    const isUp = c.close >= c.open;
    const toneClass = isUp ? "ch-up" : "ch-down";
    const chg = c.close - c.open;
    const chgPct = c.open !== 0 ? (chg / c.open) * 100 : 0;
    const sign = chg >= 0 ? "+" : "";

    overlayParts.push(
      `<span class="ch-item"><span class="ch-lbl">O</span><span class="ch-val ${toneClass}">${formatPriceNumber(c.open)}</span></span>`,
      `<span class="ch-item"><span class="ch-lbl">H</span><span class="ch-val ${toneClass}">${formatPriceNumber(c.high)}</span></span>`,
      `<span class="ch-item"><span class="ch-lbl">L</span><span class="ch-val ${toneClass}">${formatPriceNumber(c.low)}</span></span>`,
      `<span class="ch-item"><span class="ch-lbl">C</span><span class="ch-val ${toneClass}">${formatPriceNumber(c.close)} (${sign}${chgPct.toFixed(2)}%)</span></span>`
    );
  }

  if (payload.volume !== null && payload.volume !== undefined) {
    const volTone = c && typeof c.open === "number"
      ? (c.close >= c.open ? "ch-up" : "ch-down")
      : "";
    overlayParts.push(
      `<span class="ch-item"><span class="ch-lbl">Vol</span><span class="ch-val ${volTone}">${formatVolumeNumber(payload.volume)}</span></span>`
    );
  }

  if (payload.volMa && payload.volMa.value !== null && payload.volMa.value !== undefined) {
    const maLen = payload.volMa.length || 9;
    const maColor = payload.volMa.color || "#ff9800";
    overlayParts.push(
      `<span class="ch-item"><span class="ch-dot" style="background:${escapeHtml(maColor)}"></span><span class="ch-lbl">Vol MA(${maLen})</span><span class="ch-val" style="color:${escapeHtml(maColor)}">${formatVolumeNumber(payload.volMa.value)}</span></span>`
    );
  }

  (payload.seriesValues || []).forEach(sv => {
    if (sv.value === null || sv.value === undefined || !Number.isFinite(Number(sv.value))) return;
    const label = sv.label || sv.indId;
    const color = sv.color || "#2962FF";
    const formattedVal = formatPriceNumber(sv.value);

    if (sv.paneIndex === 0) {
      overlayParts.push(
        `<span class="ch-item"><span class="ch-dot" style="background:${escapeHtml(color)}"></span><span class="ch-lbl">${escapeHtml(label)}</span><span class="ch-val" style="color:${escapeHtml(color)}">${formattedVal}</span></span>`
      );
    } else {
      if (!subPaneItemsMap[sv.paneIndex]) {
        subPaneItemsMap[sv.paneIndex] = [];
      }
      subPaneItemsMap[sv.paneIndex].push(
        `<span class="ch-item"><span class="ch-dot" style="background:${escapeHtml(color)}"></span><span class="ch-val" style="color:${escapeHtml(color)}">${formattedVal}</span></span>`
      );
    }
  });

  return {
    overlayHtml: overlayParts.join(""),
    subPaneItemsMap,
  };
}

function applyLegendHtmlToDom(overlayHtml, subPaneItemsMap) {
  if (overlayHtml) {
    mainCrosshairLegendEl.innerHTML = overlayHtml;
    mainCrosshairLegendEl.classList.remove("hidden");
  } else {
    mainCrosshairLegendEl.innerHTML = "";
    mainCrosshairLegendEl.classList.add("hidden");
  }

  state.paneBadges.forEach(b => {
    const valContainer = document.getElementById(`pane-ch-val-${b.paneIndex}`);
    if (!valContainer) return;
    const items = subPaneItemsMap[b.paneIndex];
    if (items && items.length > 0) {
      valContainer.innerHTML = `<span class="ch-sep">|</span>${items.join("")}`;
      valContainer.classList.remove("hidden");
    } else {
      valContainer.innerHTML = "";
      valContainer.classList.add("hidden");
    }
  });
}

function renderCrosshairReadout(param) {
  state.lastCrosshairParam = param || null;

  if (!state.showCrosshairValues) {
    clearCrosshairReadout();
    return;
  }

  const hasHoveredDate = Boolean(param && param.point && param.time && param.seriesData);

  if (!hasHoveredDate) {
    if (state.latestBarSnapshot) {
      const { overlayHtml, subPaneItemsMap } = buildLegendHtmlFromPayload(state.latestBarSnapshot);
      applyLegendHtmlToDom(overlayHtml, subPaneItemsMap);
    } else {
      clearCrosshairReadout();
    }
    return;
  }

  const dateStr = formatCrosshairTime(param.time);
  const candlePoint = param.seriesData.get(candleSeries);
  const candle = (candlePoint && typeof candlePoint.open === "number")
    ? {
        open: candlePoint.open,
        high: candlePoint.high,
        low: candlePoint.low,
        close: candlePoint.close,
      }
    : null;

  const volVisible = document.getElementById("vol-visible").checked;
  let volume = null;
  let volMa = null;

  if (volVisible) {
    const volPt = volumeSeries ? param.seriesData.get(volumeSeries) : null;
    let volVal = extractPointNumericValue(volPt);
    if (volVal === null && dateStr && Object.prototype.hasOwnProperty.call(state.volumeByTime, dateStr)) {
      volVal = state.volumeByTime[dateStr];
    }
    if (volVal !== null) {
      volume = volVal;
    }

    const volMaEnabled = document.getElementById("vol-ma-enabled").checked;
    if (volMaEnabled && volumeMaSeries) {
      const volMaPt = param.seriesData.get(volumeMaSeries);
      const volMaVal = extractPointNumericValue(volMaPt);
      if (volMaVal !== null) {
        volMa = {
          value: volMaVal,
          length: Number(document.getElementById("vol-ma-length").value) || 9,
          color: document.getElementById("vol-ma-color").value || "#ff9800",
        };
      }
    }
  }

  const seriesValues = [];
  Object.entries(state.renderedSeriesMap).forEach(([key, entry]) => {
    const pt = param.seriesData.get(entry.series);
    const val = extractPointNumericValue(pt);
    if (val !== null) {
      seriesValues.push({
        key,
        indId: entry.indId,
        paneIndex: entry.paneIndex,
        label: entry.label || entry.indId,
        color: entry.color || "#2962FF",
        value: val,
      });
    }
  });

  const { overlayHtml, subPaneItemsMap } = buildLegendHtmlFromPayload({
    dateStr,
    candle,
    volume,
    volMa,
    seriesValues,
  });
  applyLegendHtmlToDom(overlayHtml, subPaneItemsMap);
}

// --- Left-Side Drawing Toolbar, Canvas Engine, Popover & Backend Persistence ---
const chartsWrapperEl = document.getElementById("charts-wrapper");
const drawingCanvas = document.getElementById("drawing-canvas");
const drawingCtx = drawingCanvas.getContext("2d");
const drawColorPicker = document.getElementById("draw-color-picker");
const drawDeleteSelectedBtn = document.getElementById("draw-delete-selected-btn");
const drawClearAllBtn = document.getElementById("draw-clear-all-btn");

const propsPopover = document.getElementById("drawing-props-popover");
const propsTitleEl = document.getElementById("props-title");
const propsCloseBtn = document.getElementById("props-close-btn");
const propsLineSection = document.getElementById("props-line-section");
const propsFillSection = document.getElementById("props-fill-section");
const propsTextSection = document.getElementById("props-text-section");
const propColorEl = document.getElementById("prop-color");
const propWidthEl = document.getElementById("prop-width");
const propLineOpacityEl = document.getElementById("prop-line-opacity");
const propLineOpacityValEl = document.getElementById("prop-line-opacity-val");
const propStyleEl = document.getElementById("prop-style");
const propFillOpacityEl = document.getElementById("prop-fill-opacity");
const propFillOpacityValEl = document.getElementById("prop-fill-opacity-val");
const propTextEl = document.getElementById("prop-text");
const propTextColorEl = document.getElementById("prop-text-color");
const propTextOpacityEl = document.getElementById("prop-text-opacity");
const propTextOpacityValEl = document.getElementById("prop-text-opacity-val");
const propFontSizeEl = document.getElementById("prop-font-size");
const propsDeleteBtn = document.getElementById("props-delete-btn");

const FIB_LEVELS = [
  { ratio: 0.0, label: "0.0%" },
  { ratio: 0.236, label: "23.6%" },
  { ratio: 0.382, label: "38.2%" },
  { ratio: 0.5, label: "50.0%" },
  { ratio: 0.618, label: "61.8%" },
  { ratio: 0.786, label: "78.6%" },
  { ratio: 1.0, label: "100.0%" },
];

const TOOL_LABELS = {
  hline: "Horizontal Line",
  trendline: "Trendline",
  ray: "Ray",
  segment: "Segment",
  rect: "Rectangle Box",
  fib: "Fibonacci Retracement",
  channel: "Parallel Channel",
  measure: "Measure",
  pricerange: "Price Range",
  brush: "Brush",
  text: "Text Note",
};

let isSyncingPopover = false;

function getSelectedDrawing() {
  if (!state.selectedDrawingId) return null;
  return state.drawings.find(d => d.id === state.selectedDrawingId) || null;
}

function drawingHasShadedArea(drwType) {
  return drwType === "rect" || drwType === "channel" || drwType === "measure" || drwType === "pricerange";
}

function drawingSupportsText(drwType) {
  return drwType === "text";
}

function syncDrawingPopover() {
  const drw = getSelectedDrawing();
  if (!drw) {
    propsPopover.classList.add("hidden");
    return;
  }
  isSyncingPopover = true;
  const st = drw.style || {};
  const baseHex = (st.color || "#2962ff").toLowerCase();
  const lineOp = Number(st.opacity ?? 100);
  const fillOp = Number(st.fillOpacity ?? 18);
  const textHex = (st.textColor || st.color || "#2962ff").toLowerCase();
  const textOp = Number(st.textOpacity ?? 100);
  const fontSize = Number(st.fontSize || (drw.type === "text" ? 12 : 11));

  propsTitleEl.textContent = TOOL_LABELS[drw.type] || drw.type.toUpperCase();
  propsLineSection.classList.remove("hidden");
  propColorEl.value = baseHex;
  propWidthEl.value = String(st.lineWidth || 2);
  propLineOpacityEl.value = String(lineOp);
  propLineOpacityValEl.textContent = `${lineOp}%`;
  propStyleEl.value = String(st.lineStyle ?? 0);

  if (drawingHasShadedArea(drw.type)) {
    propsFillSection.classList.remove("hidden");
  } else {
    propsFillSection.classList.add("hidden");
  }
  propFillOpacityEl.value = String(fillOp);
  propFillOpacityValEl.textContent = `${fillOp}%`;

  if (drawingSupportsText(drw.type)) {
    propsTextSection.classList.remove("hidden");
  } else {
    propsTextSection.classList.add("hidden");
  }
  propTextEl.value = drw.text || "";
  propTextColorEl.value = textHex;
  propTextOpacityEl.value = String(textOp);
  propTextOpacityValEl.textContent = `${textOp}%`;
  propFontSizeEl.value = String(fontSize);

  propsPopover.classList.remove("hidden");
  isSyncingPopover = false;
}

function selectDrawingById(drawingId) {
  state.selectedDrawingId = drawingId || null;
  syncDrawingPopover();
  updateChartInteractionLock();
  renderDrawingsCanvas();
}

function resizeDrawingCanvas() {
  const rect = chartsWrapperEl.getBoundingClientRect();
  const w = Math.max(1, Math.round(rect.width));
  const h = Math.max(1, Math.round(rect.height));
  const dpr = window.devicePixelRatio || 1;
  drawingCanvas.width = Math.round(w * dpr);
  drawingCanvas.height = Math.round(h * dpr);
  drawingCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  renderDrawingsCanvas();
}

// Keep chart pan/scroll/zoom completely free unless actively creating a drawing or dragging an existing drawing
function updateChartInteractionLock() {
  const isCreatingDrawing = state.activeTool !== "select";
  const isDraggingDrawing = Boolean(state.dragState);
  const lockChartForDrawing = isCreatingDrawing || isDraggingDrawing;

  mainChart.applyOptions({
    handleScroll: !lockChartForDrawing,
    handleScale: !lockChartForDrawing,
  });

  drawingCanvas.classList.remove("drawing-active", "select-hover", "dragging-active");
  if (isDraggingDrawing) {
    drawingCanvas.classList.add("dragging-active");
  } else if (isCreatingDrawing) {
    drawingCanvas.classList.add("drawing-active");
  } else if (state.hoverDrawingId) {
    drawingCanvas.classList.add("select-hover");
  }
}

function setActiveTool(toolName) {
  state.activeTool = toolName || "select";
  state.draftDrawing = null;
  document.querySelectorAll(".draw-tool-btn").forEach(btn => {
    btn.classList.toggle("active", btn.dataset.tool === state.activeTool);
  });
  updateChartInteractionLock();
  renderDrawingsCanvas();
}

document.querySelectorAll(".draw-tool-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    setActiveTool(btn.dataset.tool || "select");
  });
});

function snapTimeToBar(rawTime) {
  if (!state.latestCandles.length) return rawTime || null;
  if (rawTime && Object.prototype.hasOwnProperty.call(state.candleIndexByTime, rawTime)) {
    return rawTime;
  }
  return state.latestCandles[state.latestCandles.length - 1].time;
}

function pixelToAnchor(px, py) {
  const timeScale = mainChart.timeScale();
  let timeStr = null;

  if (typeof timeScale.coordinateToTime === "function") {
    const tVal = timeScale.coordinateToTime(px);
    timeStr = formatCrosshairTime(tVal);
  }
  if (!timeStr && state.latestCandles.length) {
    const bars = state.latestCandles;
    let bestIdx = bars.length - 1;
    let bestDist = Infinity;
    for (let i = 0; i < bars.length; i++) {
      const cx = timeScale.timeToCoordinate(bars[i].time);
      if (cx !== null && cx !== undefined) {
        const dist = Math.abs(cx - px);
        if (dist < bestDist) {
          bestDist = dist;
          bestIdx = i;
        }
      }
    }
    timeStr = bars[bestIdx].time;
  }

  let rawPrice = null;
  if (typeof candleSeries.coordinateToPrice === "function") {
    rawPrice = candleSeries.coordinateToPrice(py);
  }
  if (rawPrice === null || rawPrice === undefined || !Number.isFinite(Number(rawPrice))) {
    const fallbackClose = state.latestCandles.length
      ? state.latestCandles[state.latestCandles.length - 1].close
      : 100;
    rawPrice = fallbackClose;
  }

  return {
    time: snapTimeToBar(timeStr),
    price: Number(Number(rawPrice).toFixed(4)),
  };
}

function anchorToPixel(pt) {
  if (!pt) return null;
  const timeScale = mainChart.timeScale();
  const x = pt.time ? timeScale.timeToCoordinate(pt.time) : null;
  const y = pt.price !== undefined && pt.price !== null && typeof candleSeries.priceToCoordinate === "function"
    ? candleSeries.priceToCoordinate(Number(pt.price))
    : null;
  return {
    x: Number.isFinite(Number(x)) ? Number(x) : null,
    y: Number.isFinite(Number(y)) ? Number(y) : null,
  };
}

function applyLineDash(ctx, lineStyle) {
  if (Number(lineStyle) === 1) {
    ctx.setLineDash([2, 4]);
  } else if (Number(lineStyle) === 2) {
    ctx.setLineDash([7, 5]);
  } else {
    ctx.setLineDash([]);
  }
}

function computeRayEndPoint(x1, y1, x2, y2, width) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  if (Math.abs(dx) < 1e-6 && Math.abs(dy) < 1e-6) {
    return { x: width, y: y1 };
  }
  if (dx >= 0) {
    const t = (width - x1) / (dx || 1e-6);
    return { x: width, y: y1 + dy * Math.max(0, t) };
  }
  const t = (0 - x1) / (dx || -1e-6);
  return { x: 0, y: y1 + dy * Math.max(0, t) };
}

function computeExtendedSegmentCoords(x1, y1, x2, y2, width, extendLeft, extendRight) {
  let sx = x1;
  let sy = y1;
  let ex = x2;
  let ey = y2;
  const dx = x2 - x1;
  const dy = y2 - y1;

  if (Math.abs(dx) > 1e-6 || Math.abs(dy) > 1e-6) {
    if (extendLeft) {
      const slope = dy / (dx || 1e-6);
      sx = 0;
      sy = y1 + slope * (0 - x1);
    }
    if (extendRight) {
      const slope = dy / (dx || 1e-6);
      ex = width;
      ey = y1 + slope * (width - x1);
    }
  }
  return { sx, sy, ex, ey };
}

function getDrawingHandles(drawing, canvasWidth) {
  const pts = drawing.points || [];
  if (drawing.type === "hline" && pts[0]) {
    const p0 = anchorToPixel(pts[0]);
    if (p0.y === null) return [];
    return [{ idx: 0, x: Math.min(canvasWidth - 28, Math.max(40, canvasWidth * 0.5)), y: p0.y }];
  }
  if (drawing.type === "text" && pts[0]) {
    const p0 = anchorToPixel(pts[0]);
    if (p0.x === null || p0.y === null) return [];
    return [{ idx: 0, x: p0.x, y: p0.y }];
  }
  if (drawing.type === "brush" && pts.length > 0) {
    const first = anchorToPixel(pts[0]);
    const last = anchorToPixel(pts[pts.length - 1]);
    const handles = [];
    if (first.x !== null && first.y !== null) handles.push({ idx: 0, x: first.x, y: first.y });
    if (pts.length > 1 && last.x !== null && last.y !== null) {
      handles.push({ idx: pts.length - 1, x: last.x, y: last.y });
    }
    return handles;
  }
  const handles = [];
  for (let i = 0; i < Math.min(pts.length, 3); i++) {
    const p = anchorToPixel(pts[i]);
    if (p.x !== null && p.y !== null) {
      handles.push({ idx: i, x: p.x, y: p.y });
    }
  }
  return handles;
}

function distToSegmentSq(px, py, x1, y1, x2, y2) {
  const vx = x2 - x1;
  const vy = y2 - y1;
  const wx = px - x1;
  const wy = py - y1;
  const lenSq = vx * vx + vy * vy;
  let t = lenSq > 0 ? (wx * vx + wy * vy) / lenSq : 0;
  t = Math.max(0, Math.min(1, t));
  const projX = x1 + t * vx;
  const projY = y1 + t * vy;
  const dx = px - projX;
  const dy = py - projY;
  return dx * dx + dy * dy;
}

function hitTestDrawing(drawing, px, py, canvasWidth) {
  if (!drawing || drawing.visible === false) return null;
  const handles = getDrawingHandles(drawing, canvasWidth);
  for (const h of handles) {
    const dx = px - h.x;
    const dy = py - h.y;
    if (dx * dx + dy * dy <= 64) {
      return { hit: true, handleIdx: h.idx };
    }
  }

  const pts = drawing.points || [];
  const st = drawing.style || {};
  const tolSq = 49; // 7px hit tolerance

  if (drawing.type === "hline" && pts[0]) {
    const p0 = anchorToPixel(pts[0]);
    if (p0.y !== null && Math.abs(py - p0.y) <= 7) {
      return { hit: true, handleIdx: null };
    }
    return null;
  }

  if (drawing.type === "text" && pts[0]) {
    const p0 = anchorToPixel(pts[0]);
    if (p0.x !== null && p0.y !== null) {
      if (px >= p0.x - 8 && px <= p0.x + 160 && py >= p0.y - 24 && py <= p0.y + 10) {
        return { hit: true, handleIdx: null };
      }
    }
    return null;
  }

  if (drawing.type === "brush" && pts.length >= 2) {
    for (let i = 0; i < pts.length - 1; i++) {
      const a = anchorToPixel(pts[i]);
      const b = anchorToPixel(pts[i + 1]);
      if (a.x !== null && a.y !== null && b.x !== null && b.y !== null) {
        if (distToSegmentSq(px, py, a.x, a.y, b.x, b.y) <= tolSq) {
          return { hit: true, handleIdx: null };
        }
      }
    }
    return null;
  }

  if (pts.length >= 2) {
    const p0 = anchorToPixel(pts[0]);
    const p1 = anchorToPixel(pts[1]);
    if (p0.x === null || p0.y === null || p1.x === null || p1.y === null) return null;

    if (drawing.type === "segment") {
      if (distToSegmentSq(px, py, p0.x, p0.y, p1.x, p1.y) <= tolSq) {
        return { hit: true, handleIdx: null };
      }
    } else if (drawing.type === "trendline") {
      const ext = computeExtendedSegmentCoords(
        p0.x, p0.y, p1.x, p1.y, canvasWidth, Boolean(st.extendLeft), Boolean(st.extendRight)
      );
      if (distToSegmentSq(px, py, ext.sx, ext.sy, ext.ex, ext.ey) <= tolSq) {
        return { hit: true, handleIdx: null };
      }
    } else if (drawing.type === "ray") {
      const endPt = computeRayEndPoint(p0.x, p0.y, p1.x, p1.y, canvasWidth);
      if (distToSegmentSq(px, py, p0.x, p0.y, endPt.x, endPt.y) <= tolSq) {
        return { hit: true, handleIdx: null };
      }
    } else if (drawing.type === "rect" || drawing.type === "measure" || drawing.type === "pricerange") {
      const left = Math.min(p0.x, p1.x);
      const right = Math.max(p0.x, p1.x);
      const top = Math.min(p0.y, p1.y);
      const bottom = Math.max(p0.y, p1.y);
      if (px >= left - 7 && px <= right + 7 && py >= top - 7 && py <= bottom + 7) {
        return { hit: true, handleIdx: null };
      }
    } else if (drawing.type === "fib") {
      const left = Math.min(p0.x, p1.x);
      const right = Math.max(canvasWidth, Math.max(p0.x, p1.x));
      if (px >= left - 7 && px <= right) {
        for (const lvl of FIB_LEVELS) {
          const ly = p0.y + (p1.y - p0.y) * lvl.ratio;
          if (Math.abs(py - ly) <= 7) {
            return { hit: true, handleIdx: null };
          }
        }
      }
    } else if (drawing.type === "channel") {
      const p2 = pts[2] ? anchorToPixel(pts[2]) : null;
      const offX = p2 && p2.x !== null ? p2.x - p0.x : 0;
      const offY = p2 && p2.y !== null ? p2.y - p0.y : 40;
      if (
        distToSegmentSq(px, py, p0.x, p0.y, p1.x, p1.y) <= tolSq ||
        distToSegmentSq(px, py, p0.x + offX, p0.y + offY, p1.x + offX, p1.y + offY) <= tolSq
      ) {
        return { hit: true, handleIdx: null };
      }
    }
  }

  return null;
}

function findDrawingAtPoint(px, py, canvasWidth) {
  const visibleDrawings = state.drawings.filter(d => {
    if (d.visible === false) return false;
    if (!d.timeframe) return true;
    return d.timeframe === state.currentTF;
  });

  for (let i = visibleDrawings.length - 1; i >= 0; i--) {
    const drw = visibleDrawings[i];
    const hitRes = hitTestDrawing(drw, px, py, canvasWidth);
    if (hitRes && hitRes.hit) {
      return { drawing: drw, handleIdx: hitRes.handleIdx };
    }
  }
  return null;
}

function drawSingleDrawing(ctx, drawing, canvasWidth, isSelected, isDraft = false) {
  if (!drawing || drawing.visible === false) return;
  const st = drawing.style || {};
  const strokeColor = hexToRgba(st.color || "#2962FF", st.opacity ?? 100);
  const fillColor = hexToRgba(st.color || "#2962FF", st.fillOpacity ?? 15);
  const lineWidth = Number(st.lineWidth || 2) + (isSelected ? 1 : 0);
  const pts = drawing.points || [];

  ctx.save();
  ctx.strokeStyle = strokeColor;
  ctx.fillStyle = fillColor;
  ctx.lineWidth = lineWidth;
  applyLineDash(ctx, st.lineStyle ?? 0);

  if (drawing.type === "hline" && pts[0]) {
    const p0 = anchorToPixel(pts[0]);
    if (p0.y !== null) {
      ctx.beginPath();
      ctx.moveTo(0, p0.y);
      ctx.lineTo(canvasWidth, p0.y);
      ctx.stroke();

      ctx.setLineDash([]);
      const lbl = formatPriceNumber(pts[0].price);
      const fs = Number(st.fontSize || 11);
      const tColor = hexToRgba(st.textColor || st.color || "#2962FF", st.textOpacity ?? 100);
      ctx.font = `600 ${fs}px system-ui, sans-serif`;
      const tw = ctx.measureText(lbl).width + 10;
      const bh = Math.max(16, fs + 5);
      const lx = Math.max(8, canvasWidth - tw - 76);
      const ly = Math.max(bh + 2, p0.y - 6);
      ctx.fillStyle = state.isLightTheme ? "rgba(255,255,255,0.88)" : "rgba(19,23,34,0.88)";
      ctx.fillRect(lx, ly - bh + 4, tw, bh);
      ctx.fillStyle = tColor;
      ctx.fillText(lbl, lx + 5, ly);
    }
  } else if (drawing.type === "text" && pts[0]) {
    const p0 = anchorToPixel(pts[0]);
    if (p0.x !== null && p0.y !== null) {
      ctx.setLineDash([]);
      const txt = drawing.text || "Note";
      const fs = Number(st.fontSize || 12);
      const tColor = hexToRgba(st.textColor || st.color || "#2962FF", st.textOpacity ?? 100);
      ctx.font = `600 ${fs}px system-ui, sans-serif`;
      const tw = ctx.measureText(txt).width + 12;
      const boxH = Math.max(20, fs + 8);
      ctx.fillStyle = state.isLightTheme ? "rgba(248,249,253,0.92)" : "rgba(30,34,45,0.92)";
      ctx.fillRect(p0.x, p0.y - boxH + 2, tw, boxH);
      ctx.strokeRect(p0.x, p0.y - boxH + 2, tw, boxH);
      ctx.fillStyle = tColor;
      ctx.fillText(txt, p0.x + 6, p0.y - 4);
    }
  } else if (drawing.type === "brush" && pts.length >= 1) {
    const mapped = pts.map(pt => anchorToPixel(pt)).filter(p => p.x !== null && p.y !== null);
    if (mapped.length === 1) {
      ctx.beginPath();
      ctx.arc(mapped[0].x, mapped[0].y, Math.max(1.5, lineWidth * 0.6), 0, Math.PI * 2);
      ctx.fillStyle = strokeColor;
      ctx.fill();
    } else if (mapped.length > 1) {
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(mapped[0].x, mapped[0].y);
      for (let i = 1; i < mapped.length - 1; i++) {
        const xc = (mapped[i].x + mapped[i + 1].x) * 0.5;
        const yc = (mapped[i].y + mapped[i + 1].y) * 0.5;
        ctx.quadraticCurveTo(mapped[i].x, mapped[i].y, xc, yc);
      }
      const lastPt = mapped[mapped.length - 1];
      ctx.lineTo(lastPt.x, lastPt.y);
      ctx.stroke();
    }
  } else if (pts.length >= 2) {
    const p0 = anchorToPixel(pts[0]);
    const p1 = anchorToPixel(pts[1]);
    if (p0.x !== null && p0.y !== null && p1.x !== null && p1.y !== null) {
      if (drawing.type === "segment") {
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.stroke();
      } else if (drawing.type === "trendline") {
        const ext = computeExtendedSegmentCoords(
          p0.x, p0.y, p1.x, p1.y, canvasWidth, Boolean(st.extendLeft), Boolean(st.extendRight)
        );
        ctx.beginPath();
        ctx.moveTo(ext.sx, ext.sy);
        ctx.lineTo(ext.ex, ext.ey);
        ctx.stroke();
      } else if (drawing.type === "ray") {
        const endPt = computeRayEndPoint(p0.x, p0.y, p1.x, p1.y, canvasWidth);
        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(endPt.x, endPt.y);
        ctx.stroke();
      } else if (drawing.type === "rect") {
        const x = Math.min(p0.x, p1.x);
        const y = Math.min(p0.y, p1.y);
        const w = Math.abs(p1.x - p0.x);
        const h = Math.abs(p1.y - p0.y);
        ctx.fillRect(x, y, w, h);
        ctx.strokeRect(x, y, w, h);
      } else if (drawing.type === "fib") {
        const startX = Math.min(p0.x, p1.x);
        const endX = Math.max(p0.x, p1.x, startX + 120);
        const rightEdge = Math.min(canvasWidth - 68, Math.max(endX, startX + 160));
        ctx.font = "600 10px system-ui, sans-serif";
        FIB_LEVELS.forEach(lvl => {
          const ly = p0.y + (p1.y - p0.y) * lvl.ratio;
          const levelPrice = Number(pts[0].price) + (Number(pts[1].price) - Number(pts[0].price)) * lvl.ratio;
          ctx.beginPath();
          ctx.moveTo(startX, ly);
          ctx.lineTo(rightEdge, ly);
          ctx.stroke();
          ctx.fillStyle = st.color || "#2962FF";
          ctx.fillText(`${lvl.label} (${formatPriceNumber(levelPrice)})`, startX + 4, ly - 3);
        });
      } else if (drawing.type === "channel") {
        const p2 = pts[2] ? anchorToPixel(pts[2]) : null;
        const offX = p2 && p2.x !== null ? p2.x - p0.x : 0;
        const offY = p2 && p2.y !== null ? p2.y - p0.y : 45;
        const c0x = p0.x + offX;
        const c0y = p0.y + offY;
        const c1x = p1.x + offX;
        const c1y = p1.y + offY;

        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.lineTo(c1x, c1y);
        ctx.lineTo(c0x, c0y);
        ctx.closePath();
        ctx.fill();

        ctx.beginPath();
        ctx.moveTo(p0.x, p0.y);
        ctx.lineTo(p1.x, p1.y);
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(c0x, c0y);
        ctx.lineTo(c1x, c1y);
        ctx.stroke();

        ctx.save();
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo((p0.x + c0x) * 0.5, (p0.y + c0y) * 0.5);
        ctx.lineTo((p1.x + c1x) * 0.5, (p1.y + c1y) * 0.5);
        ctx.stroke();
        ctx.restore();
      } else if (drawing.type === "measure") {
        const x = Math.min(p0.x, p1.x);
        const y = Math.min(p0.y, p1.y);
        const w = Math.abs(p1.x - p0.x);
        const h = Math.abs(p1.y - p0.y);
        ctx.fillRect(x, y, w, h);
        ctx.strokeRect(x, y, w, h);

        const price0 = Number(pts[0].price);
        const price1 = Number(pts[1].price);
        const diffPts = price1 - price0;
        const diffPct = price0 !== 0 ? (diffPts / price0) * 100 : 0;
        const idx0 = pts[0].time && Object.prototype.hasOwnProperty.call(state.candleIndexByTime, pts[0].time)
          ? state.candleIndexByTime[pts[0].time]
          : null;
        const idx1 = pts[1].time && Object.prototype.hasOwnProperty.call(state.candleIndexByTime, pts[1].time)
          ? state.candleIndexByTime[pts[1].time]
          : null;
        const barsCount = idx0 !== null && idx1 !== null ? Math.abs(idx1 - idx0) : 0;
        const sign = diffPts >= 0 ? "+" : "";
        const summary = `${sign}${diffPts.toFixed(2)} (${sign}${diffPct.toFixed(2)}%) | ${barsCount} bars`;

        ctx.setLineDash([]);
        ctx.font = "600 11px system-ui, sans-serif";
        const boxW = ctx.measureText(summary).width + 14;
        const boxX = x + Math.max(0, (w - boxW) * 0.5);
        const boxY = Math.max(18, y + h * 0.5 - 10);
        ctx.fillStyle = state.isLightTheme ? "rgba(255,255,255,0.92)" : "rgba(19,23,34,0.92)";
        ctx.fillRect(boxX, boxY, boxW, 20);
        ctx.strokeRect(boxX, boxY, boxW, 20);
        ctx.fillStyle = st.color || "#2962FF";
        ctx.fillText(summary, boxX + 7, boxY + 14);
      } else if (drawing.type === "pricerange") {
        const left = Math.min(p0.x, p1.x);
        const right = Math.max(p0.x, p1.x);
        const top = Math.min(p0.y, p1.y);
        const bottom = Math.max(p0.y, p1.y);
        const w = Math.max(1, right - left);
        const h = Math.max(1, bottom - top);

        const price0 = Number(pts[0].price);
        const price1 = Number(pts[1].price);
        const diffPts = price1 - price0;
        const diffPct = price0 !== 0 ? (diffPts / price0) * 100 : 0;
        const isUp = diffPts >= 0;
        const idx0 = pts[0].time && Object.prototype.hasOwnProperty.call(state.candleIndexByTime, pts[0].time)
          ? state.candleIndexByTime[pts[0].time]
          : null;
        const idx1 = pts[1].time && Object.prototype.hasOwnProperty.call(state.candleIndexByTime, pts[1].time)
          ? state.candleIndexByTime[pts[1].time]
          : null;
        const barsCount = idx0 !== null && idx1 !== null ? Math.abs(idx1 - idx0) : 0;

        const baseHex = st.color || (isUp ? "#26a69a" : "#ef5350");
        ctx.fillStyle = hexToRgba(baseHex, st.fillOpacity ?? 16);
        ctx.fillRect(left, top, w, h);

        ctx.strokeStyle = hexToRgba(baseHex, st.opacity ?? 100);
        ctx.strokeRect(left, top, w, h);

        // Center vertical range arrow & horizontal price guide lines
        const midX = left + w * 0.5;
        ctx.save();
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.moveTo(left, p0.y);
        ctx.lineTo(right, p0.y);
        ctx.moveTo(left, p1.y);
        ctx.lineTo(right, p1.y);
        ctx.stroke();
        ctx.restore();

        ctx.beginPath();
        ctx.moveTo(midX, top);
        ctx.lineTo(midX, bottom);
        ctx.stroke();

        const sign = diffPts >= 0 ? "+" : "";
        const line1 = `${sign}${diffPts.toFixed(2)} pts (${sign}${diffPct.toFixed(2)}%)`;
        const line2 = `${formatPriceNumber(price0)} → ${formatPriceNumber(price1)} (${barsCount} bars)`;

        ctx.setLineDash([]);
        ctx.font = "600 11px system-ui, sans-serif";
        const w1 = ctx.measureText(line1).width;
        ctx.font = "500 10px system-ui, sans-serif";
        const w2 = ctx.measureText(line2).width;
        const boxW = Math.max(w1, w2) + 16;
        const boxH = 30;
        const boxX = Math.min(Math.max(4, left + (w - boxW) * 0.5), Math.max(4, canvasWidth - boxW - 72));
        const boxY = Math.min(Math.max(8, top + (h - boxH) * 0.5), Math.max(8, h - boxH - 8));

        ctx.fillStyle = state.isLightTheme ? "rgba(255,255,255,0.94)" : "rgba(19,23,34,0.94)";
        ctx.fillRect(boxX, boxY, boxW, boxH);
        ctx.strokeStyle = baseHex;
        ctx.lineWidth = 1;
        ctx.strokeRect(boxX, boxY, boxW, boxH);

        ctx.fillStyle = baseHex;
        ctx.font = "600 11px system-ui, sans-serif";
        ctx.fillText(line1, boxX + 8, boxY + 13);
        ctx.fillStyle = state.isLightTheme ? "#131722" : "#d1d4dc";
        ctx.font = "500 10px system-ui, sans-serif";
        ctx.fillText(line2, boxX + 8, boxY + 25);
      }

    }
  }

  if (isSelected && !isDraft) {
    ctx.setLineDash([]);
    const handles = getDrawingHandles(drawing, canvasWidth);
    handles.forEach(h => {
      ctx.beginPath();
      ctx.arc(h.x, h.y, 5, 0, Math.PI * 2);
      ctx.fillStyle = "#ffffff";
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = "#2962ff";
      ctx.stroke();
    });
  }

  ctx.restore();
}

function renderDrawingsCanvas() {
  const rect = chartsWrapperEl.getBoundingClientRect();
  const w = Math.max(1, Math.round(rect.width));
  const h = Math.max(1, Math.round(rect.height));
  drawingCtx.clearRect(0, 0, w, h);

  const visibleDrawings = state.drawings.filter(d => {
    if (d.visible === false) return false;
    if (!d.timeframe) return true;
    return d.timeframe === state.currentTF;
  });

  visibleDrawings.forEach(d => {
    const isSel = d.id === state.selectedDrawingId;
    drawSingleDrawing(drawingCtx, d, w, isSel, false);
  });

  if (state.draftDrawing) {
    drawSingleDrawing(drawingCtx, state.draftDrawing, w, false, true);
  }
}

async function loadSymbolDrawings(symbol) {
  const cleanSym = (symbol || state.currentSymbol || "").toUpperCase();
  if (!cleanSym) return;
  try {
    const res = await fetch(`/api/drawings/${encodeURIComponent(cleanSym)}`);
    if (!res.ok) return;
    const payload = await res.json();
    if (state.currentSymbol.toUpperCase() !== cleanSym) return;
    state.drawings = Array.isArray(payload.drawings) ? payload.drawings : [];
    if (state.selectedDrawingId && !state.drawings.some(d => d.id === state.selectedDrawingId)) {
      selectDrawingById(null);
    } else {
      syncDrawingPopover();
    }
    renderDrawingsCanvas();
  } catch (_) {
    // Keep current drawings on transient error
  }
}

async function persistCreateDrawing(drawingObj) {
  const sym = state.currentSymbol.toUpperCase();
  const res = await fetch(`/api/drawings/${encodeURIComponent(sym)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      id: drawingObj.id,
      type: drawingObj.type,
      timeframe: drawingObj.timeframe,
      points: drawingObj.points,
      style: drawingObj.style,
      text: drawingObj.text || "",
      locked: Boolean(drawingObj.locked),
      visible: drawingObj.visible !== false,
    }),
  });
  if (res.ok) {
    const payload = await res.json();
    if (state.currentSymbol.toUpperCase() === sym && Array.isArray(payload.drawings)) {
      state.drawings = payload.drawings;
      syncDrawingPopover();
      renderDrawingsCanvas();
    }
  }
}

async function persistUpdateDrawing(drawingId, patch) {
  const sym = state.currentSymbol.toUpperCase();
  const res = await fetch(
    `/api/drawings/${encodeURIComponent(sym)}/${encodeURIComponent(drawingId)}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(patch),
    }
  );
  if (res.ok) {
    const payload = await res.json();
    if (state.currentSymbol.toUpperCase() === sym && Array.isArray(payload.drawings)) {
      state.drawings = payload.drawings;
      syncDrawingPopover();
      renderDrawingsCanvas();
    }
  }
}

async function persistDeleteDrawing(drawingId) {
  const sym = state.currentSymbol.toUpperCase();
  const res = await fetch(
    `/api/drawings/${encodeURIComponent(sym)}/${encodeURIComponent(drawingId)}`,
    { method: "DELETE" }
  );
  if (res.ok) {
    const payload = await res.json();
    if (state.currentSymbol.toUpperCase() === sym && Array.isArray(payload.drawings)) {
      state.drawings = payload.drawings;
      if (state.selectedDrawingId === drawingId) {
        selectDrawingById(null);
      }
      renderDrawingsCanvas();
    }
  }
}

async function persistClearAllDrawings() {
  const sym = state.currentSymbol.toUpperCase();
  const res = await fetch(`/api/drawings/${encodeURIComponent(sym)}`, {
    method: "DELETE",
  });
  if (res.ok) {
    const payload = await res.json();
    if (state.currentSymbol.toUpperCase() === sym) {
      state.drawings = Array.isArray(payload.drawings) ? payload.drawings : [];
      state.draftDrawing = null;
      selectDrawingById(null);
      renderDrawingsCanvas();
    }
  }
}

async function deleteSelectedDrawingAction() {
  if (!state.selectedDrawingId) return;
  const targetId = state.selectedDrawingId;
  const targetDrw = state.drawings.find(d => d.id === targetId);
  state.drawings = state.drawings.filter(d => d.id !== targetId);
  selectDrawingById(null);
  renderDrawingsCanvas();
  if (targetDrw && !targetDrw._ephemeral) {
    await persistDeleteDrawing(targetId);
  }
}

drawDeleteSelectedBtn.addEventListener("click", deleteSelectedDrawingAction);
propsDeleteBtn.addEventListener("click", deleteSelectedDrawingAction);

propsCloseBtn.addEventListener("click", () => {
  selectDrawingById(null);
});

async function applyPopoverChangesToSelected(shouldPersist = true) {
  if (isSyncingPopover) return;
  const drw = getSelectedDrawing();
  if (!drw) return;

  const lineOp = Number(propLineOpacityEl.value);
  const fillOp = Number(propFillOpacityEl.value);
  const textOp = Number(propTextOpacityEl.value);
  propLineOpacityValEl.textContent = `${lineOp}%`;
  propFillOpacityValEl.textContent = `${fillOp}%`;
  propTextOpacityValEl.textContent = `${textOp}%`;

  const nextStyle = {
    ...(drw.style || {}),
    color: (propColorEl.value || "#2962ff").toUpperCase(),
    lineWidth: Number(propWidthEl.value) || 2,
    opacity: Number.isFinite(lineOp) ? lineOp : 100,
    lineStyle: Number(propStyleEl.value) ?? 0,
    fillColor: (propColorEl.value || "#2962ff").toUpperCase(),
    fillOpacity: Number.isFinite(fillOp) ? fillOp : 18,
    textColor: (propTextColorEl.value || propColorEl.value || "#2962ff").toUpperCase(),
    textOpacity: Number.isFinite(textOp) ? textOp : 100,
    fontSize: Number(propFontSizeEl.value) || 12,
  };
  const nextText = (propTextEl.value || "").trim();

  drw.style = nextStyle;
  drw.text = nextText;
  renderDrawingsCanvas();

  if (shouldPersist && !drw._ephemeral) {
    await persistUpdateDrawing(drw.id, {
      style: nextStyle,
      text: nextText,
    });
  }
}

propColorEl.addEventListener("input", () => applyPopoverChangesToSelected(false));
propColorEl.addEventListener("change", () => applyPopoverChangesToSelected(true));
propWidthEl.addEventListener("change", () => applyPopoverChangesToSelected(true));
propLineOpacityEl.addEventListener("input", () => applyPopoverChangesToSelected(false));
propLineOpacityEl.addEventListener("change", () => applyPopoverChangesToSelected(true));
propStyleEl.addEventListener("change", () => applyPopoverChangesToSelected(true));
propFillOpacityEl.addEventListener("input", () => applyPopoverChangesToSelected(false));
propFillOpacityEl.addEventListener("change", () => applyPopoverChangesToSelected(true));
propTextEl.addEventListener("input", () => applyPopoverChangesToSelected(false));
propTextEl.addEventListener("change", () => applyPopoverChangesToSelected(true));
propTextColorEl.addEventListener("input", () => applyPopoverChangesToSelected(false));
propTextColorEl.addEventListener("change", () => applyPopoverChangesToSelected(true));
propTextOpacityEl.addEventListener("input", () => applyPopoverChangesToSelected(false));
propTextOpacityEl.addEventListener("change", () => applyPopoverChangesToSelected(true));
propFontSizeEl.addEventListener("change", () => applyPopoverChangesToSelected(true));

drawClearAllBtn.addEventListener("click", async () => {
  if (!state.drawings.length) return;
  if (!confirm(`Clear all ${state.drawings.length} drawings for ${state.currentSymbol}?`)) return;
  await persistClearAllDrawings();
});

function buildDrawingStyle(toolType) {
  const drawingsCfg = (state.appConfig && state.appConfig.drawings) || {};
  const toolCfg = (drawingsCfg.tools && drawingsCfg.tools[toolType]) || {};

  const fallbackHex = (
    toolCfg.color ||
    drawingsCfg.default_color ||
    drawColorPicker.value ||
    "#2962ff"
  ).toUpperCase();

  const opacityVal = toolCfg.opacity !== undefined ? Number(toolCfg.opacity) : 100;
  const lineWidthVal = toolCfg.lineWidth !== undefined ? Number(toolCfg.lineWidth) : 2;
  const lineStyleVal = toolCfg.lineStyle !== undefined
    ? Number(toolCfg.lineStyle)
    : (toolType === "hline" ? 2 : 0);

  const fillHex = (toolCfg.color || fallbackHex).toUpperCase();
  const fillOpacityVal = toolCfg.fillOpacity !== undefined
    ? Number(toolCfg.fillOpacity)
    : (drawingHasShadedArea(toolType) ? 18 : 10);

  const textHex = (toolCfg.textColor || toolCfg.color || fallbackHex).toUpperCase();
  const textOpacityVal = toolCfg.textOpacity !== undefined ? Number(toolCfg.textOpacity) : 100;
  const fontSizeVal = toolCfg.fontSize !== undefined
    ? Number(toolCfg.fontSize)
    : (toolType === "text" ? 12 : 11);

  const extendLeftVal = toolCfg.extendLeft !== undefined ? Boolean(toolCfg.extendLeft) : false;
  const extendRightVal = toolCfg.extendRight !== undefined
    ? Boolean(toolCfg.extendRight)
    : (toolType === "ray");

  return {
    color: fallbackHex,
    opacity: Number.isFinite(opacityVal) ? opacityVal : 100,
    lineWidth: Number.isFinite(lineWidthVal) ? lineWidthVal : 2,
    lineStyle: Number.isFinite(lineStyleVal) ? lineStyleVal : 0,
    fillColor: fillHex,
    fillOpacity: Number.isFinite(fillOpacityVal) ? fillOpacityVal : 18,
    textColor: textHex,
    textOpacity: Number.isFinite(textOpacityVal) ? textOpacityVal : 100,
    fontSize: Number.isFinite(fontSizeVal) ? fontSizeVal : 11,
    extendLeft: extendLeftVal,
    extendRight: extendRightVal,
  };
}

function getWrapperPointerPos(e) {
  const rect = chartsWrapperEl.getBoundingClientRect();
  return {
    x: e.clientX - rect.left,
    y: e.clientY - rect.top,
    width: rect.width,
  };
}

// Track hover over drawings even when canvas pointer-events are off so chart scrolling/dragging is never blocked
chartsWrapperEl.addEventListener("pointermove", (e) => {
  if (state.activeTool !== "select" || state.dragState) return;
  const { x, y, width } = getWrapperPointerPos(e);
  const hit = findDrawingAtPoint(x, y, width);
  const foundId = hit ? hit.drawing.id : null;
  if (foundId !== state.hoverDrawingId) {
    state.hoverDrawingId = foundId;
    updateChartInteractionLock();
  }
});

chartsWrapperEl.addEventListener("pointerleave", () => {
  if (state.hoverDrawingId && !state.dragState) {
    state.hoverDrawingId = null;
    updateChartInteractionLock();
  }
});

chartsWrapperEl.addEventListener("pointerdown", (e) => {
  if (e.button !== 0) return;
  if (state.activeTool !== "select" || !state.selectedDrawingId) return;
  if (propsPopover && propsPopover.contains(e.target)) return;
  if (e.target === drawingCanvas) return;

  const { x, y, width: canvasW } = getWrapperPointerPos(e);
  const hit = findDrawingAtPoint(x, y, canvasW);
  if (hit) {
    // Clicking on a drawing while drawingCanvas has pointer-events: none:
    // select it and start drag without locking chart scroll if uncaptured.
    selectDrawingById(hit.drawing.id);
    if (!hit.drawing.locked) {
      const anchor = pixelToAnchor(x, y);
      drawingCanvas.classList.add("dragging-active");
      drawingCanvas.setPointerCapture(e.pointerId);
      state.dragState = {
        drawingId: hit.drawing.id,
        handleIdx: hit.handleIdx,
        startAnchor: anchor,
        origPoints: JSON.parse(JSON.stringify(hit.drawing.points || [])),
      };
      updateChartInteractionLock();
    }
    e.stopPropagation();
    return;
  }

  // Clicked outside any drawing while one was selected: unselect it and hide popover,
  // while letting pointerdown reach mainChart so mouse drag/scroll/pan works normally.
  selectDrawingById(null);
}, true);

drawingCanvas.addEventListener("pointerdown", async (e) => {
  if (e.button !== 0) return;
  const { x, y, width: canvasW } = getWrapperPointerPos(e);
  const anchor = pixelToAnchor(x, y);

  if (state.activeTool === "select") {
    const hit = findDrawingAtPoint(x, y, canvasW);
    if (hit) {
      selectDrawingById(hit.drawing.id);
      if (!hit.drawing.locked) {
        drawingCanvas.setPointerCapture(e.pointerId);
        state.dragState = {
          drawingId: hit.drawing.id,
          handleIdx: hit.handleIdx,
          startAnchor: anchor,
          origPoints: JSON.parse(JSON.stringify(hit.drawing.points || [])),
        };
        updateChartInteractionLock();
      }
    } else {
      selectDrawingById(null);
    }
    return;
  }

  const tool = state.activeTool;

  if (tool === "hline") {
    const newDrw = {
      id: `drw_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
      type: "hline",
      timeframe: state.currentTF,
      points: [{ time: null, price: anchor.price }],
      style: buildDrawingStyle("hline"),
      text: "",
      locked: false,
      visible: true,
    };
    state.drawings.push(newDrw);
    setActiveTool("select");
    selectDrawingById(newDrw.id);
    await persistCreateDrawing(newDrw);
    return;
  }

  if (tool === "text") {
    const noteText = prompt("Enter note text:", "");
    if (noteText === null || !noteText.trim()) {
      setActiveTool("select");
      return;
    }
    const newDrw = {
      id: `drw_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
      type: "text",
      timeframe: state.currentTF,
      points: [anchor],
      style: buildDrawingStyle("text"),
      text: noteText.trim(),
      locked: false,
      visible: true,
    };
    state.drawings.push(newDrw);
    setActiveTool("select");
    selectDrawingById(newDrw.id);
    await persistCreateDrawing(newDrw);
    return;
  }

  if (!state.draftDrawing) {
    const reqPoints = tool === "channel" ? 3 : 2;
    state.draftDrawing = {
      id: `drw_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`,
      type: tool,
      timeframe: state.currentTF,
      points: tool === "brush" ? [anchor] : [anchor, anchor],
      stepIndex: 1,
      requiredPoints: reqPoints,
      style: buildDrawingStyle(tool),
      text: "",
      locked: false,
      visible: true,
    };
    drawingCanvas.setPointerCapture(e.pointerId);
    updateChartInteractionLock();
    renderDrawingsCanvas();
  }
});

drawingCanvas.addEventListener("pointermove", (e) => {
  const { x, y, width: canvasW } = getWrapperPointerPos(e);
  const anchor = pixelToAnchor(x, y);

  if (state.dragState) {
    const drw = state.drawings.find(d => d.id === state.dragState.drawingId);
    if (drw) {
      if (drw.type === "hline") {
        drw.points = [{ time: null, price: anchor.price }];
      } else if (state.dragState.handleIdx !== null && state.dragState.handleIdx !== undefined) {
        const nextPts = JSON.parse(JSON.stringify(state.dragState.origPoints));
        if (nextPts[state.dragState.handleIdx]) {
          nextPts[state.dragState.handleIdx] = anchor;
        }
        drw.points = nextPts;
      } else {
        const priceDelta = Number(anchor.price) - Number(state.dragState.startAnchor.price);
        const startIdx = state.dragState.startAnchor.time && Object.prototype.hasOwnProperty.call(state.candleIndexByTime, state.dragState.startAnchor.time)
          ? state.candleIndexByTime[state.dragState.startAnchor.time]
          : null;
        const curIdx = anchor.time && Object.prototype.hasOwnProperty.call(state.candleIndexByTime, anchor.time)
          ? state.candleIndexByTime[anchor.time]
          : null;
        const barDelta = (startIdx !== null && curIdx !== null) ? (curIdx - startIdx) : 0;

        drw.points = state.dragState.origPoints.map(pt => {
          let shiftedTime = pt.time;
          if (pt.time && Object.prototype.hasOwnProperty.call(state.candleIndexByTime, pt.time)) {
            const baseIdx = state.candleIndexByTime[pt.time];
            const clampedIdx = Math.max(0, Math.min(state.latestCandles.length - 1, baseIdx + barDelta));
            shiftedTime = state.latestCandles[clampedIdx].time;
          }
          return {
            time: shiftedTime,
            price: Number((Number(pt.price) + priceDelta).toFixed(4)),
          };
        });
      }
      renderDrawingsCanvas();
    }
    return;
  }

  if (state.draftDrawing) {
    if (state.draftDrawing.type === "brush") {
      const pts = state.draftDrawing.points;
      const prev = pts[pts.length - 1];
      if (!prev || prev.time !== anchor.time || prev.price !== anchor.price) {
        pts.push(anchor);
      }
      renderDrawingsCanvas();
      return;
    }
    const idx = state.draftDrawing.stepIndex || 1;
    state.draftDrawing.points[idx] = anchor;
    if (state.draftDrawing.requiredPoints === 3 && idx === 1) {
      state.draftDrawing.points[2] = {
        time: anchor.time,
        price: Number((anchor.price * 0.98).toFixed(4)),
      };
    }
    renderDrawingsCanvas();
    return;
  }

  if (state.activeTool === "select") {
    const hit = findDrawingAtPoint(x, y, canvasW);
    const foundHover = hit ? hit.drawing.id : null;
    if (foundHover !== state.hoverDrawingId) {
      state.hoverDrawingId = foundHover;
      updateChartInteractionLock();
    }
  }
});

drawingCanvas.addEventListener("pointerup", async (e) => {
  if (drawingCanvas.hasPointerCapture(e.pointerId)) {
    drawingCanvas.releasePointerCapture(e.pointerId);
  }

  if (state.dragState) {
    const drwId = state.dragState.drawingId;
    state.dragState = null;
    updateChartInteractionLock();
    const updatedDrw = state.drawings.find(d => d.id === drwId);
    if (updatedDrw && !updatedDrw._ephemeral) {
      await persistUpdateDrawing(drwId, { points: updatedDrw.points });
    }
    return;
  }

  if (state.draftDrawing) {
    const { x, y } = getWrapperPointerPos(e);
    const anchor = pixelToAnchor(x, y);
    const idx = state.draftDrawing.stepIndex || 1;

    if (state.draftDrawing.type === "brush") {
      const pts = state.draftDrawing.points;
      const prev = pts[pts.length - 1];
      if (!prev || prev.time !== anchor.time || prev.price !== anchor.price) {
        pts.push(anchor);
      }
      if (pts.length === 1) {
        pts.push(anchor);
      }
    } else {
      state.draftDrawing.points[idx] = anchor;
    }

    if (state.draftDrawing.requiredPoints === 3 && idx === 1) {
      const p0 = state.draftDrawing.points[0];
      const movedFromStart = !p0 || p0.time !== anchor.time || Math.abs(Number(p0.price) - Number(anchor.price)) > 1e-6;
      if (!movedFromStart) {
        renderDrawingsCanvas();
        return;
      }
      state.draftDrawing.stepIndex = 2;
      state.draftDrawing.points[2] = {
        time: anchor.time,
        price: Number((anchor.price * 0.98).toFixed(4)),
      };
      renderDrawingsCanvas();
      return;
    }

    const finalized = {
      id: state.draftDrawing.id,
      type: state.draftDrawing.type,
      timeframe: state.draftDrawing.timeframe,
      points: state.draftDrawing.points,
      style: state.draftDrawing.style,
      text: state.draftDrawing.text || "",
      locked: false,
      visible: true,
    };
    state.draftDrawing = null;

    state.drawings.push(finalized);
    setActiveTool("select");
    selectDrawingById(finalized.id);
    renderDrawingsCanvas();
    await persistCreateDrawing(finalized);
  }
});

document.addEventListener("keydown", async (e) => {
  const tag = (e.target && e.target.tagName) ? e.target.tagName.toLowerCase() : "";
  if (tag === "input" || tag === "textarea" || tag === "select") return;

  if (e.key === "Escape") {
    if (state.draftDrawing) {
      state.draftDrawing = null;
      updateChartInteractionLock();
      renderDrawingsCanvas();
    } else if (state.activeTool !== "select") {
      setActiveTool("select");
    } else if (state.selectedDrawingId) {
      selectDrawingById(null);
    }
    return;
  }

  if ((e.key === "Delete" || e.key === "Backspace") && state.selectedDrawingId) {
    e.preventDefault();
    await deleteSelectedDrawingAction();
  }
});

mainChart.timeScale().subscribeVisibleLogicalRangeChange(() => {
  renderDrawingsCanvas();
});

mainChart.subscribeCrosshairMove((param) => {
  renderCrosshairReadout(param);
  renderDrawingsCanvas();
});

createVolumeSeries("histogram");
ensureVolumeMaSeries();

new ResizeObserver(() => {
  resizeMainChart();
}).observe(chartsWrapperEl);

window.addEventListener("resize", () => {
  applySubPaneHeights();
  resizeDrawingCanvas();
});

chartsWrapperEl.addEventListener("pointerup", () => {
  if (state.paneBadges.length) positionPaneBadges();
  renderDrawingsCanvas();
});

["vol-visible", "vol-type", "vol-ma-enabled", "vol-ma-length", "vol-ma-color"].forEach(id => {
  document.getElementById(id).addEventListener("change", renderVolumeAndMA);
});
document.getElementById("vol-opacity").addEventListener("input", renderVolumeAndMA);
document.getElementById("vol-ma-color").addEventListener("input", renderVolumeAndMA);

function renderParamControl(indId, pKey, pCfg, defaultOverride = undefined) {
  const labelText = escapeHtml(pCfg.label || pKey);
  const safeIndId = escapeHtml(indId);
  const safePKey = escapeHtml(pKey);
  const effectiveVal = defaultOverride !== undefined ? defaultOverride : pCfg.default;

  if (pCfg.type === "bool") {
    const checked = effectiveVal ? "checked" : "";
    return `
      <div class="param-row">
        <label>${labelText}</label>
        <input type="checkbox" ${checked}
               data-ind="${safeIndId}" data-param="${safePKey}" data-dtype="bool" class="ind-param" />
      </div>`;
  }

  if (pCfg.type === "select") {
    const optionsHtml = (pCfg.options || [])
      .map(opt => {
        const val = typeof opt === "object" ? opt.value : opt;
        const lbl = typeof opt === "object" ? opt.label : opt;
        const selected = String(val) === String(effectiveVal) ? "selected" : "";
        return `<option value="${escapeHtml(val)}" ${selected}>${escapeHtml(lbl)}</option>`;
      })
      .join("");

    return `
      <div class="param-row">
        <label>${labelText}</label>
        <select data-ind="${safeIndId}" data-param="${safePKey}" data-dtype="select" class="ind-param">
          ${optionsHtml}
        </select>
      </div>`;
  }

  return `
    <div class="param-row">
      <label>${labelText}</label>
      <input type="number"
             value="${escapeHtml(effectiveVal)}"
             min="${escapeHtml(pCfg.min ?? '')}" max="${escapeHtml(pCfg.max ?? '')}"
             data-ind="${safeIndId}" data-param="${safePKey}" data-dtype="int" class="ind-param" />
    </div>`;
}

function renderStyleBlock(indId, subId, titleLabel, def, uidSuffix) {
  const safeIndId = escapeHtml(indId);
  const safeSubId = escapeHtml(subId);
  const safeUid = escapeHtml(uidSuffix);
  const defColor = escapeHtml(def.color || "#2962FF");
  const defOpacity = Number(def.opacity ?? 100);
  const defWidth = Number(def.lineWidth || 2);
  const defStyle = Number(def.lineStyle ?? 0);

  return `
    ${titleLabel ? `<div class="sub-label">${escapeHtml(titleLabel)}</div>` : ""}
    <div class="param-row">
      <label>Color</label>
      <input type="color" value="${defColor}" data-ind="${safeIndId}" data-sub="${safeSubId}" data-prop="color" class="ind-style" />
    </div>
    <div class="param-row">
      <label>Opacity</label>
      <div class="range-wrap">
        <input type="range" min="5" max="100" step="5" value="${defOpacity}"
               data-ind="${safeIndId}" data-sub="${safeSubId}" data-uid="${safeUid}" data-prop="opacity" class="ind-style" />
        <span class="range-val" id="op-val-${safeUid}">${defOpacity}%</span>
      </div>
    </div>
    <div class="param-row">
      <label>Thickness</label>
      <select data-ind="${safeIndId}" data-sub="${safeSubId}" data-prop="lineWidth" class="ind-style">
        <option value="1" ${defWidth === 1 ? "selected" : ""}>1 px (Thin)</option>
        <option value="2" ${defWidth === 2 ? "selected" : ""}>2 px (Normal)</option>
        <option value="3" ${defWidth === 3 ? "selected" : ""}>3 px (Thick)</option>
        <option value="4" ${defWidth === 4 ? "selected" : ""}>4 px (Extra Thick)</option>
      </select>
    </div>
    <div class="param-row">
      <label>Line Type</label>
      <select data-ind="${safeIndId}" data-sub="${safeSubId}" data-prop="lineStyle" class="ind-style">
        <option value="0" ${defStyle === 0 ? "selected" : ""}>Solid</option>
        <option value="2" ${defStyle === 2 ? "selected" : ""}>Dashed</option>
        <option value="1" ${defStyle === 1 ? "selected" : ""}>Dotted</option>
      </select>
    </div>
  `;
}

async function initIndicators() {
  const res = await fetch("/api/indicators");
  state.indicatorMeta = await res.json();
  const indConfigMap = (state.appConfig && state.appConfig.indicators) || {};
  const list = document.getElementById("indicator-list");
  list.innerHTML = "";

  for (const [id, meta] of Object.entries(state.indicatorMeta)) {
    const safeId = escapeHtml(id);
    const indCfg = indConfigMap[id] || {};
    const paramOverrides = indCfg.params || {};

    let paramsHtml = "";
    for (const [pKey, pCfg] of Object.entries(meta.params || {})) {
      const overrideVal = Object.prototype.hasOwnProperty.call(paramOverrides, pKey)
        ? paramOverrides[pKey]
        : undefined;
      paramsHtml += renderParamControl(id, pKey, pCfg, overrideVal);
    }

    let styleHtml = "";
    if (meta.series_defaults && Object.keys(meta.series_defaults).length > 0) {
      const subOverrides = indCfg.series_style || {};
      for (const [subKey, subDef] of Object.entries(meta.series_defaults)) {
        const mergedSubDef = { ...subDef, ...(subOverrides[subKey] || {}) };
        styleHtml += renderStyleBlock(
          id,
          subKey,
          subDef.label || subKey,
          mergedSubDef,
          `${id}-${subKey}`
        );
      }
    } else {
      const mergedStyleDef = { ...(meta.default_style || {}), ...(indCfg.style || {}) };
      styleHtml = renderStyleBlock(id, "default", null, mergedStyleDef, id);
    }

    const isDefaultEnabled = typeof indCfg.enabled === "boolean"
      ? indCfg.enabled
      : Boolean(meta.default_enabled);

    const card = document.createElement("div");
    card.className = "card";
    card.innerHTML = `
      <div class="card-header">
        <span>${escapeHtml(meta.name)}</span>
        <input type="checkbox" data-ind="${safeId}" class="ind-toggle" ${isDefaultEnabled ? "checked" : ""} />
      </div>

      ${paramsHtml ? `<div class="section-label">Parameters</div>${paramsHtml}` : ""}

      <div class="section-label">Plot Line Style</div>
      ${styleHtml}
    `;
    list.appendChild(card);
  }

  document.querySelectorAll(".ind-toggle, .ind-param").forEach(el => {
    el.addEventListener("change", () => {
      syncIndicatorState();
      loadChart();
    });
  });

  document.querySelectorAll(".ind-style").forEach(el => {
    const eventName = (el.type === "range" || el.type === "color") ? "input" : "change";
    el.addEventListener(eventName, (e) => {
      const indId = e.target.dataset.ind;
      const subId = e.target.dataset.sub;
      const uid = e.target.dataset.uid || indId;
      if (e.target.dataset.prop === "opacity") {
        const badge = document.getElementById(`op-val-${uid}`);
        if (badge) badge.textContent = `${e.target.value}%`;
      }
      applyLiveStyle(indId, subId === "default" ? null : subId);
    });
  });

  syncIndicatorState();
}

function syncIndicatorState() {
  state.activeIndicators = {};
  document.querySelectorAll(".ind-toggle:checked").forEach(chk => {
    const id = chk.dataset.ind;
    state.activeIndicators[id] = {};
    document.querySelectorAll(`.ind-param[data-ind="${id}"]`).forEach(inp => {
      const key = inp.dataset.param;
      const dtype = inp.dataset.dtype;
      if (dtype === "bool") {
        state.activeIndicators[id][key] = inp.checked;
      } else if (dtype === "int") {
        state.activeIndicators[id][key] = Number(inp.value);
      } else {
        state.activeIndicators[id][key] = inp.value;
      }
    });
  });
}

async function loadChart() {
  const requestId = ++chartLoadRequestId;
  const symbolAtRequestStart = state.currentSymbol.toUpperCase();
  document.getElementById("status").textContent = `Loading ${symbolAtRequestStart} (${state.currentTF})...`;
  resolveStockFullName(symbolAtRequestStart);
  state.lastCrosshairParam = null;
  state.latestBarSnapshot = null;
  state.draftDrawing = null;
  state.dragState = null;
  selectDrawingById(null);
  clearCrosshairReadout();

  const params = new URLSearchParams({
    timeframe: state.currentTF,
    closed_sessions: String(state.closedSessions),
  });

  let data;

  try {
    const res = await fetch(
      `/api/chart/${encodeURIComponent(symbolAtRequestStart)}?${params.toString()}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(state.activeIndicators),
      }
    );

    if (requestId !== chartLoadRequestId) return;

    if (!res.ok) {
      let errorMessage = `Chart request failed (${res.status})`;

      try {
        const errorData = await res.json();
        if (errorData.detail) {
          errorMessage = errorData.detail;
        }
      } catch (_) {
        // Keep the HTTP status message.
      }

      throw new Error(errorMessage);
    }

    data = await res.json();

    if (requestId !== chartLoadRequestId) return;

    if (!data || typeof data !== "object" || !Array.isArray(data.candles)) {
      throw new Error("Invalid chart data received from server");
    }

    if (!Array.isArray(data.volumes)) {
      data.volumes = [];
    }

    if (!Array.isArray(data.indicators)) {
      data.indicators = [];
    }
  } catch (err) {
    if (requestId !== chartLoadRequestId) return;

    console.error("Chart loading failed:", err);

    document.getElementById("status").textContent =
      `Failed to load ${symbolAtRequestStart}: ${err.message || "Unknown error"}`;

    return;
  }

  if (data.name || data.company_name || data.stock_name) {
    resolveStockFullName(symbolAtRequestStart, data.name || data.company_name || data.stock_name);
  }

  state.latestCandles = Array.isArray(data.candles) ? data.candles : [];
  state.candleIndexByTime = {};
  state.latestCandles.forEach((c, idx) => {
    if (c && c.time) state.candleIndexByTime[c.time] = idx;
  });

  candleSeries.setData(state.latestCandles);
  setCandleMarkers([]);

  state.volumeByTime = {};
  state.latestVolumes = data.volumes.map((v, idx) => {
    const c = state.latestCandles[idx];
    const isUp = c ? (c.close >= c.open) : true;
    state.volumeByTime[v.time] = v.value;
    return { time: v.time, value: v.value, isUp };
  });
  renderVolumeAndMA();

  for (const entry of Object.values(state.renderedSeriesMap)) {
    mainChart.removeSeries(entry.series);
  }
  state.renderedSeriesMap = {};

  let nextSubPaneIndex = 1;
  const activeIds = Object.keys(state.activeIndicators);
  const collectedMarkers = [];
  const latestSeriesValues = [];

  data.indicators.forEach((ind, idx) => {
    const indId = ind.id || activeIds[idx];
    const subId = ind.subId || "default";
    const isOverlay = ind.overlay ?? true;
    const paneIndex = isOverlay ? 0 : nextSubPaneIndex++;

    const styleOpts = indId ? getStyleOptionsFor(indId, subId) : (ind.options || {});

    if (Array.isArray(ind.markers) && ind.markers.length) {
      const markerColor = styleOpts.color || "#00E676";
      ind.markers.forEach(m => {
        collectedMarkers.push({
          ...m,
          color: m.color || markerColor,
        });
      });
    }

    if (ind.type === "Markers" || (!Array.isArray(ind.data) || ind.data.length === 0) && Array.isArray(ind.markers)) {
      return;
    }

    const seriesType = ind.type === "Histogram"
      ? LightweightCharts.HistogramSeries
      : LightweightCharts.LineSeries;

    const s = mainChart.addSeries(
      seriesType,
      {
        ...(ind.options || {}),
        ...styleOpts,
        lastValueVisible: state.showPriceIndicatorLabels,
        priceLineVisible: state.showPriceIndicatorLabels,
      },
      paneIndex
    );
    s.setData(ind.data);

    if (ind.showZeroLine) {
      s.createPriceLine({
        price: 0,
        color: "#FF1744",
        lineWidth: 1,
        lineStyle: 2,
        axisLabelVisible: true,
        title: "0",
      });
    }

    if (Array.isArray(ind.levels)) {
      ind.levels.forEach(lvl => {
        if (lvl && lvl.enabled !== false && lvl.price !== undefined) {
          s.createPriceLine({
            price: Number(lvl.price),
            color: lvl.color || "#787b86",
            lineWidth: lvl.lineWidth ?? 1,
            lineStyle: lvl.lineStyle ?? 2,
            axisLabelVisible: lvl.axisLabelVisible ?? true,
            title: lvl.title ?? String(lvl.price),
          });
        }
      });
    }

    if (indId) {
      const key = `${indId}:${subId}`;
      const solidColor = getSolidColorFor(indId, subId, (ind.options && ind.options.color) || "#2962FF");
      const label = ind.name || indId;
      state.renderedSeriesMap[key] = {
        series: s,
        indId,
        subId,
        paneIndex,
        label,
        color: solidColor,
      };

      const lastPt = Array.isArray(ind.data) && ind.data.length ? ind.data[ind.data.length - 1] : null;
      const lastVal = extractPointNumericValue(lastPt);
      if (lastVal !== null) {
        latestSeriesValues.push({
          key,
          indId,
          paneIndex,
          label,
          color: solidColor,
          value: lastVal,
          time: lastPt.time,
        });
      }
    }
  });

  if (collectedMarkers.length) {
    collectedMarkers.sort((a, b) => String(a.time).localeCompare(String(b.time)));
    setCandleMarkers(collectedMarkers);
  }

  const lastCandle = Array.isArray(data.candles) && data.candles.length
    ? data.candles[data.candles.length - 1]
    : null;

  if (lastCandle) {
    const latestDate = lastCandle.time;
    state.latestBarSnapshot = {
      time: latestDate,
      dateStr: latestDate,
      candle: {
        open: lastCandle.open,
        high: lastCandle.high,
        low: lastCandle.low,
        close: lastCandle.close,
      },
      volume: null,
      volMa: null,
      seriesValues: latestSeriesValues.filter(sv => !sv.time || sv.time === latestDate),
    };
    syncLatestSnapshotVolume();
  }

  applyGridAndThemeToChart();
  applyPriceIndicatorLabelVisibility();
  applyPriceScaleMode();
  resetChartView();

  rebuildPaneBadges(data.indicators || [], activeIds);
  applySubPaneHeights();
  renderCrosshairReadout(null);
  resizeDrawingCanvas();
  await loadSymbolDrawings(symbolAtRequestStart);
  if (requestId !== chartLoadRequestId) return;

  requestAnimationFrame(() => {
    applySubPaneHeights();
    positionPaneBadges();
    renderDrawingsCanvas();
  });
  setTimeout(() => {
    applySubPaneHeights();
    positionPaneBadges();
    renderDrawingsCanvas();
  }, 50);

  document.getElementById("active-symbol").textContent = state.currentSymbol;
  document.getElementById("status").textContent = `Loaded ${data.candles.length} bars`;
  renderWatchlistsUI();
}

const searchInput = document.getElementById("symbol-input");
const resultsBox = document.getElementById("search-results");


let debounceTimer;
let searchRequestId = 0;

searchInput.addEventListener("input", () => {
  clearTimeout(debounceTimer);

  const q = searchInput.value.trim();
  const requestId = ++searchRequestId;

  if (!q) {
    resultsBox.style.display = "none";
    resultsBox.innerHTML = "";
    return;
  }

  debounceTimer = setTimeout(async () => {
    try {
      const res = await fetch(`/api/symbols?q=${encodeURIComponent(q)}`);

      if (!res.ok) return;

      const items = await res.json();

      if (requestId !== searchRequestId) return;

      items.forEach(i => {
        if (i.symbol && i.name) {
          state.symbolNameCache[i.symbol.toUpperCase()] = i.name;
        }
      });

      resultsBox.innerHTML = items.map(item => {
        const safeSym = escapeHtml(item.symbol);
        const safeName = escapeHtml(item.name || "");
        return `<div class="search-item" data-sym="${safeSym}" data-name="${safeName}">
          <strong>${safeSym}</strong> &mdash; <span style="color:var(--text-muted)">${safeName}</span>
        </div>`;
      }).join("");

      resultsBox.style.display = items.length ? "block" : "none";
    } catch (err) {
      if (requestId === searchRequestId) {
        resultsBox.style.display = "none";
      }
      console.error("Chart symbol search failed:", err);
    }
  }, 200);
});

resultsBox.addEventListener("click", e => {
  const item = e.target.closest(".search-item");
  if (item) {
    state.currentSymbol = item.dataset.sym;
    if (item.dataset.name) {
      resolveStockFullName(state.currentSymbol, item.dataset.name);
    }
    searchInput.value = "";
    resultsBox.style.display = "none";
    loadChart();
  }
});

document.querySelectorAll("#tf-buttons button").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll("#tf-buttons button").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    state.currentTF = btn.dataset.tf;
    loadChart();
  });
});

(async () => {
  await loadAppConfig();
  applyPreIndicatorConfig();
  renderStockNameOverlay();
  resizeDrawingCanvas();
  await loadWatchlists();
  await initIndicators();
  await loadChart();
})();

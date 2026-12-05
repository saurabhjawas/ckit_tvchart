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
};

let seriesMarkersPlugin = null;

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
const watchlistPanel = document.getElementById("watchlist-panel");
const indicatorsPanel = document.getElementById("indicators-panel");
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
  positionPaneBadges();
}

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
          <button class="wl-remove-btn" data-sym="${safeSym}" title="Remove from watchlist">✕</button>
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

wlAddInput.addEventListener("input", () => {
  clearTimeout(wlDebounce);
  wlDebounce = setTimeout(async () => {
    const q = wlAddInput.value.trim();
    if (!q) {
      wlResultsBox.style.display = "none";
      return;
    }
    const res = await fetch(`/api/symbols?q=${encodeURIComponent(q)}`);
    const items = await res.json();
    items.forEach(i => {
      if (i.symbol && i.name) state.symbolNameCache[i.symbol.toUpperCase()] = i.name;
    });
    wlResultsBox.innerHTML = items
      .map(item => {
        const safeSym = escapeHtml(item.symbol);
        const safeName = escapeHtml(item.name);
        return `<div class="search-item" data-sym="${safeSym}">
          <strong>${safeSym}</strong> — <span style="color:var(--text-muted)">${safeName}</span>
        </div>`;
      })
      .join("");
    wlResultsBox.style.display = items.length ? "block" : "none";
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
  const clean = hex.replace("#", "");
  const r = parseInt(clean.substring(0, 2), 16);
  const g = parseInt(clean.substring(2, 4), 16);
  const b = parseInt(clean.substring(4, 6), 16);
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
  requestAnimationFrame(positionPaneBadges);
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

mainChart.subscribeCrosshairMove((param) => {
  renderCrosshairReadout(param);
});

createVolumeSeries("histogram");
ensureVolumeMaSeries();

const chartsWrapperEl = document.getElementById("charts-wrapper");
new ResizeObserver(() => {
  resizeMainChart();
}).observe(chartsWrapperEl);

window.addEventListener("resize", () => {
  applySubPaneHeights();
});

chartsWrapperEl.addEventListener("pointerup", () => {
  if (state.paneBadges.length) positionPaneBadges();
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
  document.getElementById("status").textContent = `Loading ${state.currentSymbol} (${state.currentTF})...`;
  resolveStockFullName(state.currentSymbol);
  state.lastCrosshairParam = null;
  state.latestBarSnapshot = null;
  clearCrosshairReadout();

  const params = new URLSearchParams({
    timeframe: state.currentTF,
    closed_sessions: String(state.closedSessions),
  });
  const res = await fetch(`/api/chart/${encodeURIComponent(state.currentSymbol)}?${params.toString()}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(state.activeIndicators),
  });
  const data = await res.json();

  if (data.name || data.company_name || data.stock_name) {
    resolveStockFullName(state.currentSymbol, data.name || data.company_name || data.stock_name);
  }

  candleSeries.setData(data.candles);
  setCandleMarkers([]);

  state.volumeByTime = {};
  state.latestVolumes = data.volumes.map((v, idx) => {
    const c = data.candles[idx];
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

  requestAnimationFrame(() => {
    applySubPaneHeights();
    positionPaneBadges();
  });
  setTimeout(() => {
    applySubPaneHeights();
    positionPaneBadges();
  }, 50);

  document.getElementById("active-symbol").textContent = state.currentSymbol;
  document.getElementById("status").textContent = `Loaded ${data.candles.length} bars`;
  renderWatchlistsUI();
}

const searchInput = document.getElementById("symbol-input");
const resultsBox = document.getElementById("search-results");
let debounceTimer;

searchInput.addEventListener("input", () => {
  clearTimeout(debounceTimer);
  debounceTimer = setTimeout(async () => {
    const q = searchInput.value.trim();
    const res = await fetch(`/api/symbols?q=${encodeURIComponent(q)}`);
    const items = await res.json();
    items.forEach(i => {
      if (i.symbol && i.name) state.symbolNameCache[i.symbol.toUpperCase()] = i.name;
    });
    resultsBox.innerHTML = items.map(item => {
      const safeSym = escapeHtml(item.symbol);
      const safeName = escapeHtml(item.name || "");
      return `<div class="search-item" data-sym="${safeSym}" data-name="${safeName}">
        <strong>${safeSym}</strong> — <span style="color:var(--text-muted)">${safeName}</span>
      </div>`;
    }).join("");
    resultsBox.style.display = items.length ? "block" : "none";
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
  await loadWatchlists();
  await initIndicators();
  await loadChart();
})();
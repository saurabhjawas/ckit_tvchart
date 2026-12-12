
export function getChartThemeOptions(isLightTheme, showGridlines) {
  if (isLightTheme) {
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
        vertLines: { color: "#e6e9ef", visible: showGridlines },
        horzLines: { color: "#e6e9ef", visible: showGridlines },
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
      vertLines: { color: "#1e222d", visible: showGridlines },
      horzLines: { color: "#1e222d", visible: showGridlines },
    },
    timeScale: { timeVisible: true, borderColor: "#2a2e39" },
    rightPriceScale: { borderColor: "#2a2e39" },
  };
}

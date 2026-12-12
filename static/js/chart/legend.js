import { escapeHtml } from "../core/utils.js";
import { formatPriceNumber, formatVolumeNumber } from "./utils.js";

export function buildLegendHtmlFromPayload(payload) {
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
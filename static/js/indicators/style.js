
import { hexToRgba } from "../chart/utils.js";

export function getSolidColorFor(indId, subId = "default", fallback = "#2962FF") {
  const scope = subId && subId !== "default"
    ? `[data-ind="${indId}"][data-sub="${subId}"]`
    : `[data-ind="${indId}"][data-sub="default"]`;
  const colorEl = document.querySelector(`.ind-style${scope}[data-prop="color"]`);
  return (colorEl && colorEl.value) ? colorEl.value : fallback;
}

export function getStyleOptionsFor(indId, subId = "default") {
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

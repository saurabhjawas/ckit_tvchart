
export const FIB_LEVELS = [
  { ratio: 0.0, label: "0.0%" },
  { ratio: 0.236, label: "23.6%" },
  { ratio: 0.382, label: "38.2%" },
  { ratio: 0.5, label: "50.0%" },
  { ratio: 0.618, label: "61.8%" },
  { ratio: 0.786, label: "78.6%" },
  { ratio: 1.0, label: "100.0%" },
];

export const TOOL_LABELS = {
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


export function drawingHasShadedArea(drwType) {
  return drwType === "rect" || drwType === "channel" || drwType === "measure" || drwType === "pricerange";
}

export function drawingSupportsText(drwType) {
  return drwType === "text";
}
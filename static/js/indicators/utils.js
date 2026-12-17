export function formatImportantConfig(indId, indObj, activeIndicators, indicatorMeta) {
  const params = activeIndicators[indId] || {};
  const metaParams = (indicatorMeta[indId] && indicatorMeta[indId].params) || {};

  if (indId === "mansfield_rs") {
    const bench = params.benchmark ?? metaParams.benchmark?.default ?? "Nifty 500";
    const length = params.length ?? metaParams.length?.default ?? 52;
    return `(${bench}, ${length})`;
  }

  if (indId === "rsi") {
    const length = params.length ?? metaParams.length?.default ?? 14;
    return `(${length})`;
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
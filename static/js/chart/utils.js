
export function hexToRgba(hex, opacityPct) {
  const clean = (hex || "#2962FF").replace("#", "");

  const channels = [
    parseInt(clean.substring(0, 2), 16),
    parseInt(clean.substring(2, 4), 16),
    parseInt(clean.substring(4, 6), 16),
  ];

  const fallback = [41, 98, 255];
  const [r, g, b] = channels.map((value, index) =>
    Number.isNaN(value) ? fallback[index] : value
  );

  const a = Math.max(0, Math.min(1, Number(opacityPct) / 100));
  return `rgba(${r}, ${g}, ${b}, ${a})`;
}

export function computeVolumeMA(volItems, period) {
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

export function formatCrosshairTime(timeVal) {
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

export function formatPriceNumber(val) {
  const n = Number(val);
  if (!Number.isFinite(n)) return "-";
  return n.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function formatVolumeNumber(val) {
  const n = Number(val);
  if (!Number.isFinite(n)) return "-";
  const abs = Math.abs(n);
  if (abs >= 1e7) return `${(n / 1e7).toFixed(2)} Cr`;
  if (abs >= 1e5) return `${(n / 1e5).toFixed(2)} L`;
  if (abs >= 1e3) return `${(n / 1e3).toFixed(2)} K`;
  return Math.round(n).toLocaleString("en-IN");
}

export function extractPointNumericValue(pointData) {
  if (!pointData || typeof pointData !== "object") return null;
  if (typeof pointData.value === "number" && Number.isFinite(pointData.value)) {
    return pointData.value;
  }
  if (typeof pointData.close === "number" && Number.isFinite(pointData.close)) {
    return pointData.close;
  }
  return null;
}

export function applyLineDash(ctx, lineStyle) {
  if (Number(lineStyle) === 1) {
    ctx.setLineDash([2, 4]);
  } else if (Number(lineStyle) === 2) {
    ctx.setLineDash([7, 5]);
  } else {
    ctx.setLineDash([]);
  }
}

export function computeRayEndPoint(x1, y1, x2, y2, width) {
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

export function computeExtendedSegmentCoords(
  x1, y1, x2, y2, width, extendLeft, extendRight
) {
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

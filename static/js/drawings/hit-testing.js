
import { distToSegmentSq } from "../chart/geometry.js";
import {
  computeRayEndPoint,
  computeExtendedSegmentCoords,
} from "../chart/utils.js";
import { FIB_LEVELS } from "../chart/drawing-config.js";

export function getDrawingHandles(drawing, canvasWidth, anchorToPixel) {
  const pts = drawing.points || [];

  if (drawing.type === "hline" && pts[0]) {
    const p0 = anchorToPixel(pts[0]);
    if (p0.y === null) return [];
    return [{
      idx: 0,
      x: Math.min(canvasWidth - 28, Math.max(40, canvasWidth * 0.5)),
      y: p0.y,
    }];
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

    if (first.x !== null && first.y !== null) {
      handles.push({ idx: 0, x: first.x, y: first.y });
    }

    if (pts.length > 1 && last.x !== null && last.y !== null) {
      handles.push({
        idx: pts.length - 1,
        x: last.x,
        y: last.y,
      });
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

export function hitTestDrawing(
  drawing,
  px,
  py,
  canvasWidth,
  anchorToPixel
) {
  if (!drawing || drawing.visible === false) return null;

  const handles = getDrawingHandles(drawing, canvasWidth, anchorToPixel);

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
      if (
        px >= p0.x - 8 &&
        px <= p0.x + 160 &&
        py >= p0.y - 24 &&
        py <= p0.y + 10
      ) {
        return { hit: true, handleIdx: null };
      }
    }

    return null;
  }

  if (drawing.type === "brush" && pts.length >= 2) {
    for (let i = 0; i < pts.length - 1; i++) {
      const a = anchorToPixel(pts[i]);
      const b = anchorToPixel(pts[i + 1]);

      if (
        a.x !== null && a.y !== null &&
        b.x !== null && b.y !== null
      ) {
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

    if (p0.x === null || p0.y === null || p1.x === null || p1.y === null) {
      return null;
    }

    if (drawing.type === "segment") {
      if (distToSegmentSq(px, py, p0.x, p0.y, p1.x, p1.y) <= tolSq) {
        return { hit: true, handleIdx: null };
      }
    } else if (drawing.type === "trendline") {
      const ext = computeExtendedSegmentCoords(
        p0.x,
        p0.y,
        p1.x,
        p1.y,
        canvasWidth,
        Boolean(st.extendLeft),
        Boolean(st.extendRight)
      );

      if (distToSegmentSq(px, py, ext.sx, ext.sy, ext.ex, ext.ey) <= tolSq) {
        return { hit: true, handleIdx: null };
      }
    } else if (drawing.type === "ray") {
      const endPt = computeRayEndPoint(
        p0.x, p0.y, p1.x, p1.y, canvasWidth
      );

      if (distToSegmentSq(px, py, p0.x, p0.y, endPt.x, endPt.y) <= tolSq) {
        return { hit: true, handleIdx: null };
      }
    } else if (
      drawing.type === "rect" ||
      drawing.type === "measure" ||
      drawing.type === "pricerange"
    ) {
      const left = Math.min(p0.x, p1.x);
      const right = Math.max(p0.x, p1.x);
      const top = Math.min(p0.y, p1.y);
      const bottom = Math.max(p0.y, p1.y);

      if (
        px >= left - 7 &&
        px <= right + 7 &&
        py >= top - 7 &&
        py <= bottom + 7
      ) {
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
        distToSegmentSq(
          px, py,
          p0.x + offX, p0.y + offY,
          p1.x + offX, p1.y + offY
        ) <= tolSq
      ) {
        return { hit: true, handleIdx: null };
      }
    }
  }

  return null;
}

export function findDrawingAtPoint(
  drawings,
  currentTF,
  px,
  py,
  canvasWidth,
  anchorToPixel
) {
  const visibleDrawings = drawings.filter(d => {
    if (d.visible === false) return false;
    if (!d.timeframe) return true;
    return d.timeframe === currentTF;
  });

  for (let i = visibleDrawings.length - 1; i >= 0; i--) {
    const drw = visibleDrawings[i];
    const hitRes = hitTestDrawing(
      drw, px, py, canvasWidth, anchorToPixel
    );

    if (hitRes && hitRes.hit) {
      return { drawing: drw, handleIdx: hitRes.handleIdx };
    }
  }

  return null;
}

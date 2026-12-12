export function snapTimeToBar(rawTime, latestCandles, candleIndexByTime) {
  if (!latestCandles.length) return rawTime || null;
  if (rawTime && Object.prototype.hasOwnProperty.call(candleIndexByTime, rawTime)) {
    return rawTime;
  }
  return latestCandles[latestCandles.length - 1].time;
}

export function getWrapperPointerPos(clientX, clientY, rect) {
  return {
    x: clientX - rect.left,
    y: clientY - rect.top,
    width: rect.width,
  };
}
export function getSelectedDrawing(drawings, selectedDrawingId) {
  if (!selectedDrawingId) return null;
  return drawings.find(d => d.id === selectedDrawingId) || null;
}
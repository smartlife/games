// Prefer the three central fingertips. If only a thumb or pinky remains,
// keep tracking that hand. Validate before applying the centered cover crop.
function fingertipCenter(landmarks, scaleX, scaleY) {
  const visible = index => {
    const p = landmarks[index];
    return p && p.x >= 0 && p.x <= 1 && p.y >= 0 && p.y <= 1;
  };
  let indices = [8, 12, 16].filter(visible);
  if (!indices.length) indices = [4, 20].filter(visible);
  if (!indices.length) return null;
  const x = indices.reduce((sum, i) => sum + landmarks[i].x, 0) / indices.length;
  const y = indices.reduce((sum, i) => sum + landmarks[i].y, 0) / indices.length;
  return {
    x: .5 + (.5 - x) * scaleX,
    y: .5 + (y - .5) * scaleY,
    source: indices.join(',')
  };
}

// Handedness is only a side prediction. Match observed palms across frames
// so a label flip or duplicate label cannot remove two visible hands.
// No position is generated for a missing detection.
export function readFingers({ landmarks, handedness }, cameraAspect = 1, viewAspect = 1, previous = []) {
  const scaleX = Math.max(1, cameraAspect / viewAspect);
  const scaleY = Math.max(1, viewAspect / cameraAspect);
  const candidates = [];
  landmarks.forEach((points, index) => {
    const point = fingertipCenter(points, scaleX, scaleY);
    if (!point) return;
    const category = handedness[index]?.[0];
    const palm = points[9] ?? points[0] ?? points[Number(point.source.split(',')[0])];
    const side = ['Right', 'Left'].indexOf(category?.categoryName);
    const preferred = side < 0 || category.score < .6 ? Number(palm.x < .5) : side;
    candidates.push({ ...point, palm: { x: palm.x, y: palm.y }, preferred, detection: index });
  });

  // Compare both possible assignments jointly. A new hand pays a fixed
  // cost so the other hand can retain its nearest match after a gap.
  function cost(point, slot) {
    if (!point) return 0;
    const last = previous[slot]?.palm;
    const distance = last ? Math.hypot((point.palm.x - last.x) * cameraAspect, point.palm.y - last.y) : .18;
    return distance + (slot === point.preferred ? 0 : .045);
  }
  const [a = null, b = null] = candidates;
  return cost(a, 0) + cost(b, 1) <= cost(a, 1) + cost(b, 0) ? [a, b] : [b, a];
}

// Center spacing grows linearly away from the bottom-left spawn corner.
// Both rendering and placement/collision geometry share these road coordinates.
const geometryCache = new WeakMap();
export function gridGeometry(shape) {
  if (geometryCache.has(shape)) return geometryCache.get(shape);
  const min = shape.minSpacing ?? shape.spacing;
  const max = shape.maxSpacing ?? shape.spacing;
  if (!Number.isInteger(shape.roads) || shape.roads < 2
    || !Number.isFinite(shape.roadWidth) || shape.roadWidth <= 0
    || !Number.isFinite(min) || !Number.isFinite(max)
    || min <= shape.roadWidth || max < min) throw new Error('Invalid road grid dimensions.');
  const intervals = Array.from({ length: shape.roads - 1 }, (_, i) =>
    min + (max - min) * i / Math.max(1, shape.roads - 2));
  const span = intervals.reduce((sum, spacing) => sum + spacing, 0);
  const half = (span + shape.roadWidth) / 2;
  const centers = [-span / 2];
  for (const spacing of intervals) centers.push(centers.at(-1) + spacing);
  const blocks = [];
  for (let i = 0; i < intervals.length; i++) for (let j = 0; j < intervals.length; j++) {
    blocks.push({ x: centers[i] + shape.roadWidth / 2,
      y: -centers[j + 1] + shape.roadWidth / 2,
      width: intervals[i] - shape.roadWidth, height: intervals[j] - shape.roadWidth });
  }
  const geometry = { half, centers, intervals, blocks };
  if (Object.isFrozen(shape)) geometryCache.set(shape, geometry);
  return geometry;
}

// The drivable field is a square minus rectangular blocks between road strips.
// Clearance is distance to the closest outer wall or block, with an outward normal.
export function gridClearance(point, shape) {
  const { half, blocks } = gridGeometry(shape);
  let distance = half - Math.abs(point.x);
  let normal = { x: Math.sign(point.x), y: 0 };
  if (half - Math.abs(point.y) < distance) {
    distance = half - Math.abs(point.y); normal = { x: 0, y: Math.sign(point.y) };
  }
  for (const { x, y, width, height } of blocks) {
    const dx = Math.max(x, Math.min(x + width, point.x)) - point.x;
    const dy = Math.max(y, Math.min(y + height, point.y)) - point.y;
    const d = Math.hypot(dx, dy);
    if (d < distance) {
      distance = d; normal = d ? { x: dx / d, y: dy / d } : { x: 0, y: 0 };
    }
  }
  return { distance, normal };
}

// Opposite winding cuts blocks out of the outer square for both fill and clipping.
export function traceGrid(path, shape) {
  const { half, blocks } = gridGeometry(shape);
  path.rect(-half, -half, half * 2, half * 2);
  for (const { x, y, width, height } of blocks) {
    path.moveTo(x, y); path.lineTo(x, y + height); path.lineTo(x + width, y + height);
    path.lineTo(x + width, y); path.closePath();
  }
}

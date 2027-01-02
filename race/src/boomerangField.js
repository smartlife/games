// Symmetric curved arms: armLength includes the 20 m rounded tip.
// The cached polygon is shared by rendering, placement and collision clearance.
const cache = new WeakMap();
export function boomerangOutline(shape) {
  if (cache.has(shape)) return cache.get(shape);
  const radius = (shape.armLength - shape.tipWidth / 2) / shape.bend;
  const point = (a, side) => {
    const width = shape.width / 2 + (shape.tipWidth - shape.width) / 2 * Math.abs(a) / shape.bend;
    return { x: (radius + side * width) * Math.sin(a),
      y: (radius + side * width) * Math.cos(a) - radius };
  };
  const points = [];
  for (let i = 0; i <= 128; i++) points.push(point(-shape.bend + 2 * shape.bend * i / 128, 1));
  const cap = (a, sign) => {
    const cx = radius * Math.sin(a), cy = radius * Math.cos(a) - radius;
    for (let i = 1; i <= 32; i++) {
      const t = Math.PI * i / 32;
      points.push({ x: cx + shape.tipWidth / 2 * (Math.sin(a) * Math.cos(t) + sign * Math.cos(a) * Math.sin(t)),
        y: cy + shape.tipWidth / 2 * (Math.cos(a) * Math.cos(t) - sign * Math.sin(a) * Math.sin(t)) });
    }
  };
  cap(shape.bend, 1);
  for (let i = 1; i <= 128; i++) points.push(point(shape.bend - 2 * shape.bend * i / 128, -1));
  // Reverse the cap's radial direction to join the inner wall to the outer wall.
  const a = -shape.bend, cx = radius * Math.sin(a), cy = radius * Math.cos(a) - radius;
  for (let i = 1; i <= 32; i++) {
    const t = Math.PI + Math.PI * i / 32;
    points.push({ x: cx + shape.tipWidth / 2 * (Math.sin(a) * Math.cos(t) + Math.cos(a) * Math.sin(t)),
      y: cy + shape.tipWidth / 2 * (Math.cos(a) * Math.cos(t) - Math.sin(a) * Math.sin(t)) });
  }
  cache.set(shape, points);
  return points;
}

export function boomerangBoundary(shape, p) {
  const points = boomerangOutline(shape);
  let inside = false, distance = Infinity, nearest;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const a = points[j], b = points[i];
    if ((a.y > p.y) !== (b.y > p.y) && p.x < (b.x - a.x) * (p.y - a.y) / (b.y - a.y) + a.x) inside = !inside;
    const dx = b.x - a.x, dy = b.y - a.y;
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy || 1)));
    const q = { x: a.x + t * dx, y: a.y + t * dy };
    const d = Math.hypot(p.x - q.x, p.y - q.y);
    if (d < distance) { distance = d; nearest = q; }
  }
  const sign = inside ? 1 : -1;
  return { distance: sign * distance, normal: distance ? { x: sign * (nearest.x - p.x) / distance,
    y: sign * (nearest.y - p.y) / distance } : { x: 0, y: -1 } };
}

export function boomerangProgress(shape, p) {
  const radius = (shape.armLength - shape.tipWidth / 2) / shape.bend;
  return Math.abs(Math.atan2(p.x, p.y + radius)) / shape.bend;
}

export function traceBoomerang(ctx, shape) {
  const points = boomerangOutline(shape);
  ctx.moveTo(points[0].x, points[0].y);
  for (const p of points.slice(1)) ctx.lineTo(p.x, p.y);
  ctx.closePath();
}

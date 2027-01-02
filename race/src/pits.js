// Pits are ellipses: radius is the minor semiaxis, radius + length / 2 the major semiaxis.
// Zero length is a circle; visual rim irregularities are decorative.
// Pits trap the car only above 10% body-area overlap. Positive knee effort
// accumulates linearly: three seconds at full effort releases the car at 5 km/h.
export const PIT_COUNT = 100;
export const PIT_ESCAPE_SECONDS = 3;
export const PIT_EXIT_SPEED = 5 / 3.6;
export const PIT_OVERLAP = 0.1;

export function pitOverlap(pit, position, heading, size) {
  const dx = pit.x - position.x, dy = pit.y - position.y;
  const x = dx * Math.cos(heading) + dy * Math.sin(heading);
  const y = -dx * Math.sin(heading) + dy * Math.cos(heading);
  const angle = (pit.angle || 0) - heading;
  const major = pit.radius + (pit.length || 0) / 2;
  const minor = pit.radius;
  const c = Math.cos(angle), s = Math.sin(angle);
  const extentX = Math.hypot(major * c, minor * s);
  const left = Math.max(-size.width / 2, x - extentX);
  const right = Math.min(size.width / 2, x + extentX);
  if (right <= left) return 0;
  // Integrate vertical sections of the rotated ellipse over the car body.
  const A = c * c / major ** 2 + s * s / minor ** 2;
  const B = c * s * (1 / major ** 2 - 1 / minor ** 2);
  const C = s * s / major ** 2 + c * c / minor ** 2;
  const slices = 128, step = (right - left) / slices;
  let area = 0;
  for (let i = 0; i < slices; i++) {
    const dx = left + (i + 0.5) * step - x;
    const discriminant = C - (A * C - B * B) * dx * dx;
    if (discriminant < 0) continue;
    const center = y - B * dx / C;
    const halfHeight = Math.sqrt(discriminant) / C;
    area += Math.max(0, Math.min(size.height / 2, center + halfHeight)
      - Math.max(-size.height / 2, center - halfHeight)) * step;
  }
  return area / (size.width * size.height);
}

export function pitEntryFraction(pit, from, to, heading, size) {
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  const spacing = Math.min(size.width, size.height, pit.radius) / 16;
  const steps = Math.max(1, Math.ceil(length / spacing));
  const overlap = t => pitOverlap(pit, { x: from.x + (to.x - from.x) * t,
    y: from.y + (to.y - from.y) * t }, heading, size) > PIT_OVERLAP;
  if (overlap(0)) return 0;
  for (let i = 1; i <= steps; i++) if (overlap(i / steps)) {
    let lo = (i - 1) / steps, hi = i / steps;
    for (let j = 0; j < 20; j++) { const mid = (lo + hi) / 2; if (overlap(mid)) hi = mid; else lo = mid; }
    return hi;
  }
  return null;
}

export function pitExitPosition(pit, heading, size) {
  // Bounding radii guarantee every corner clears the entire ellipse.
  const distance = pit.radius + (pit.length || 0) / 2 + Math.hypot(size.width, size.height) / 2 + 0.1;
  return { x: pit.x + Math.sin(heading) * distance, y: pit.y - Math.cos(heading) * distance };
}

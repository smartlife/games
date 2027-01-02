// Navigation remembers only apples exposed by the current camera, for one attempt.
// Bearings follow the heading-up world view; near arrows are painted over far arrows.
const ARROW_MIN_SIZE_FRACTION = 0.055;
const ARROW_MAX_SIZE_FRACTION = 0.95;
const ARROW_DISTANCE_SPAN = 0.85;
const ARROW_RIM_OVERHANG_FRACTION = 0.22;
const ARROW_HALF_WIDTH_FRACTION = 0.60;

export function projectToView(point, { position, heading, scale, anchor }) {
  const dx = point.x - position.x, dy = point.y - position.y;
  const cos = Math.cos(heading), sin = Math.sin(heading);
  return { x: anchor.x + (dx * cos + dy * sin) * scale,
    y: anchor.y + (-dx * sin + dy * cos) * scale };
}

export function rememberVisibleApples(apples, remembered, view, obscured = false) {
  if (obscured) return;
  for (const apple of apples) {
    if (apple.collected || remembered.has(apple)) continue;
    const p = projectToView(apple, view);
    const r = apple.radius * view.scale;
    const dx = p.x - Math.max(0, Math.min(view.width, p.x));
    const dy = p.y - Math.max(0, Math.min(view.height, p.y));
    if (dx * dx + dy * dy >= r * r) continue;
    const left = Math.max(0, p.x - r), right = Math.min(view.width, p.x + r);
    const top = Math.max(0, p.y - r), bottom = Math.min(view.height, p.y + r);
    if (left >= right || top >= bottom) continue;
    // Ignore shapes fully concealed by a HUD panel. Partial exposure still counts.
    if (view.occluders?.some(rect => left >= rect.x && right <= rect.x + rect.width
      && top >= rect.y && bottom <= rect.y + rect.height)) continue;
    remembered.add(apple);
  }
}

export function appleIndicators(apples, remembered, position, heading, radius, visibleWorldHeight) {
  const candidates = [];
  for (const apple of apples) {
    if (apple.collected || !remembered.has(apple)) continue;
    const dx = apple.x - position.x, dy = apple.y - position.y;
    const distance = Math.hypot(dx, dy);
    if (distance === 0) continue;
    const angle = Math.atan2(dx, -dy) - heading;
    const size = radius * (ARROW_MIN_SIZE_FRACTION
      + (ARROW_MAX_SIZE_FRACTION - ARROW_MIN_SIZE_FRACTION)
      / (1 + (distance / (visibleWorldHeight * ARROW_DISTANCE_SPAN)) ** 2));
    const tipRadius = radius + size * ARROW_RIM_OVERHANG_FRACTION;
    candidates.push({ apple, angle, distance, size, tipRadius });
  }
  // Canvas painter's order gives opaque near arrows priority without dropping bearings.
  return candidates.sort((a, b) => b.distance - a.distance);
}

export const ARROW_HALF_WIDTH = ARROW_HALF_WIDTH_FRACTION;

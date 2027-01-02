import { gridClearance } from './gridField.js';
import { capsuleDistance } from './capsuleField.js';

// The last ten meters progressively exchange speed for a turn toward an
// inward-biased tangent. Inward travel beyond that tangent is completely free.
// The hard rim only constrains position; it never snaps heading or speed.
export const BOUNDARY_ZONE_WIDTH = 10;
export const BOUNDARY_INWARD_ANGLE = 8 * Math.PI / 180;
export const BOUNDARY_RELEASE_DISTANCE = BOUNDARY_ZONE_WIDTH;
export const angleDelta = (from, to) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

export function advanceArenaBoundary({ fieldBoundary = null, from, heading, speed, dt, radius, gridShape = null, carRadius = 0, capsuleHalfLength = null, radiusX = radius, radiusY = radius, steering = 0, travelDirection = 1 }) {
  const capsule = capsuleHalfLength !== null;
  const segments = [];
  let position = { ...from }, boundary = null;
  const clearance = fieldBoundary ? fieldBoundary(from).distance : gridShape ? gridClearance(from, gridShape).distance - carRadius : capsule ? radius - capsuleDistance(from, capsuleHalfLength)
    : (1 - Math.hypot(from.x / radiusX, from.y / radiusY)) * Math.min(radiusX, radiusY);
  if (clearance > BOUNDARY_ZONE_WIDTH + speed * dt) {
    const position = { x: from.x + Math.sin(heading) * travelDirection * speed * dt,
      y: from.y - Math.cos(heading) * travelDirection * speed * dt };
    return { position, heading, speed, boundary: null,
      segments: [{ from, to: position, heading, speed, startFraction: 0, endFraction: 1 }] };
  }
  const steps = Math.max(1, Math.ceil(dt * 240));
  const step = dt / steps;
  for (let i = 0; i < steps; i++) {
    const start = position;
    const cy = capsule ? Math.max(-capsuleHalfLength, Math.min(capsuleHalfLength, start.y)) : 0;
    const gradient = capsule ? { x: start.x, y: start.y - cy }
      : { x: start.x / radiusX ** 2, y: start.y / radiusY ** 2 };
    const length = Math.hypot(gradient.x, gradient.y);
    const sample = fieldBoundary?.(start);
    const gridEdge = gridShape ? gridClearance(start, gridShape) : null;
    const normal = sample ? sample.normal : gridEdge ? gridEdge.normal : length ? { x: gradient.x / length, y: gradient.y / length } : { x: 0, y: -1 };
    const level = Math.hypot(start.x / radiusX, start.y / radiusY);
    const distance = sample ? sample.distance : gridEdge ? gridEdge.distance - carRadius : capsule ? radius - capsuleDistance(start, capsuleHalfLength)
      : length ? (1 - level) * level / length : Math.min(radiusX, radiusY);
    const forward = { x: Math.sin(heading) * travelDirection, y: -Math.cos(heading) * travelDirection };
    const outward = forward.x * normal.x + forward.y * normal.y;
    if (distance < BOUNDARY_ZONE_WIDTH && outward > -Math.sin(BOUNDARY_INWARD_ANGLE) && speed > 0) {
      const along = -forward.x * normal.y + forward.y * normal.x;
      const tangentSign = Math.abs(along) > 1e-10 ? Math.sign(along) : steering < 0 ? -1 : 1;
      const direction = { x: -normal.y * tangentSign * Math.cos(BOUNDARY_INWARD_ANGLE) - normal.x * Math.sin(BOUNDARY_INWARD_ANGLE),
        y: normal.x * tangentSign * Math.cos(BOUNDARY_INWARD_ANGLE) - normal.y * Math.sin(BOUNDARY_INWARD_ANGLE) };
      const target = Math.atan2(direction.x * travelDirection, -direction.y * travelDirection);
      const error = angleDelta(heading, target);
      const proximity = Math.max(0, Math.min(1, 1 - distance / BOUNDARY_ZONE_WIDTH));
      const strength = proximity * proximity;
      const turn = Math.sign(error) * Math.min(Math.abs(error), (1 + speed * 0.3) * strength * step);
      const incomingHeading = heading, speedBefore = speed;
      heading += turn;
      speed *= Math.exp(-Math.abs(turn) * 0.8);
      boundary = { point: start, fraction: i / steps, normal, tangentSign, travelDirection,
        incomingHeading, outgoingHeading: heading, speedBefore, speedAfter: speed, newImpact: false };
    }
    position = { x: start.x + Math.sin(heading) * travelDirection * speed * step,
      y: start.y - Math.cos(heading) * travelDirection * speed * step };
    if (fieldBoundary) {
      for (let iteration = 0; iteration < 4; iteration++) {
        const b = fieldBoundary(position);
        if (b.distance >= 0) break;
        position = { x: position.x + b.normal.x * (b.distance - 1e-8),
          y: position.y + b.normal.y * (b.distance - 1e-8) };
      }
    } else if (gridShape) {
      if (gridClearance(position, gridShape).distance < carRadius) {
        let lo = 0, hi = 1;
        for (let n = 0; n < 40; n++) {
          const t = (lo + hi) / 2;
          const p = { x: start.x + (position.x - start.x) * t, y: start.y + (position.y - start.y) * t };
          if (gridClearance(p, gridShape).distance >= carRadius) lo = t; else hi = t;
        }
        position = { x: start.x + (position.x - start.x) * lo, y: start.y + (position.y - start.y) * lo };
      }
    } else if (capsule) {
      const centerY = Math.max(-capsuleHalfLength, Math.min(capsuleHalfLength, position.y));
      const d = capsuleDistance(position, capsuleHalfLength);
      if (d > radius) position = { x: position.x * radius / d, y: centerY + (position.y - centerY) * radius / d };
    } else {
      const d = Math.hypot(position.x / radiusX, position.y / radiusY);
      if (d > 1) position = { x: position.x / d, y: position.y / d };
    }
    segments.push({ from: start, to: position, heading, speed, startFraction: i / steps, endFraction: (i + 1) / steps });
  }
  return { position, heading, speed, boundary, segments };
}

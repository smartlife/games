import { gridGeometry } from './gridField.js';

// Level definitions own field shape, pickup goal and random placement budgets.
// Circular levels skip unsafe pit candidates; level 3 retries until all twenty fit.
export const LEVELS = Object.freeze([
  Object.freeze({
    id: 1, shape: Object.freeze({ type: 'capsule', width: 80, length: 500 }),
    target: 10, appleCount: 50, appleEdgeClearance: 10,
    sandCount: 0, smallSandCount: 0, pitCount: 0,
    edgeSand: Object.freeze({ width: 5, circleCount: 120, minRadius: 5, maxRadius: 10 })
  }),
  Object.freeze({
    id: 2, shape: Object.freeze({ type: 'circle', radius: 500 }),
    target: 10, appleCount: 150, sandCount: 50, smallSandCount: 250, pitCount: 25
  }),
  Object.freeze({
    id: 3, shape: Object.freeze({ type: 'capsule', width: 80, length: 1500 }),
    target: 10, appleCount: 50, appleEdgeClearance: 10,
    appleDensity: 'linear-forward', spawn: Object.freeze({ x: 0, y: 730 }),
    sandCount: 0, smallSandCount: 0, pitCount: 20,
    pitMinLength: 15, pitMaxLength: 25, exactPitCount: true,
    edgeSand: Object.freeze({ width: 5, circleCount: 120, minRadius: 5, maxRadius: 10 })
  }),
  Object.freeze({
    id: 4, shape: Object.freeze({ type: 'circle', radius: 1000 }),
    target: 10, appleCount: 150, sandCount: 200, smallSandCount: 1000, pitCount: 100
  }),
  Object.freeze({
    id: 5, shape: Object.freeze({ type: 'boomerang', armLength: 500, bend: 1, width: 100, tipWidth: 40 }),
    target: 10, appleCount: 18, appleDensity: 'boomerang-tips', appleEdgeClearance: 3,
    sandCount: 0, smallSandCount: 0, pitCount: 30, exactPitCount: true
  }),
  Object.freeze({
    id: 6, shape: Object.freeze({ type: 'grid', roads: 10, roadWidth: 50, minSpacing: 100, maxSpacing: 150 }),
    target: 10, appleCount: 50, sandCount: 300, smallSandCount: 0, pitCount: 0,
    sandMinRadius: 5, sandMaxRadius: 15, spawn: Object.freeze({ x: -562.5, y: 562.5 })
  })
]);

// Advance only after the results action. After the last level, start a new game.
export class LevelProgress {
  constructor(levels = LEVELS) { this.levels = levels; this.index = 0; }
  get current() { return this.levels[this.index]; }
  get next() { return this.levels[this.index + 1] ?? null; }
  continue() { this.index = this.next ? this.index + 1 : 0; return this.current; }
}

export function shapeRadii(shape) {
  if (shape.type === 'boomerang' && shape.armLength > shape.width && shape.tipWidth > 0 && shape.bend > 0) {
    return { x: shape.armLength + shape.width / 2, y: shape.armLength + shape.width / 2 };
  }
  if (shape.type === 'grid') {
    const { half } = gridGeometry(shape);
    return { x: half, y: half };
  }
  if (shape.type === 'capsule' && Number.isFinite(shape.width) && shape.width > 0
    && Number.isFinite(shape.length) && shape.length >= shape.width) {
    return { x: shape.width / 2, y: shape.length / 2 };
  }
  if (shape.type === 'circle' && Number.isFinite(shape.radius) && shape.radius > 0) {
    return { x: shape.radius, y: shape.radius };
  }
  if (shape.type === 'ellipse' && Number.isFinite(shape.radiusX) && shape.radiusX > 0
    && Number.isFinite(shape.radiusY) && shape.radiusY > 0) {
    return { x: shape.radiusX, y: shape.radiusY };
  }
  throw new Error('Field shape must be a circle, ellipse or capsule with positive dimensions.');
}

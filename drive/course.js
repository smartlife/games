import { CatmullRomCurve3, Vector3 } from './vendor/three.module.min.js';

export const clamp = (x, lo, hi) => Math.max(lo, Math.min(hi, x));
const mix = (a, b, t) => a + (b - a) * t;

// Keep level URLs on the same origin and inside the shipped levels directory.
export async function loadCourse(search) {
  const id = new URLSearchParams(search).get('level') ?? 'cape';
  if (!/^[a-z0-9-]+$/.test(id)) throw new Error('Invalid course name.');
  const response = await fetch(new URL('./levels/' + id + '.json', import.meta.url));
  if (!response.ok) throw new Error('Course unavailable.');
  return makeCourse(await response.json());
}

// Sample the authored spline by arc length. Geometry, collision boundaries,
// AI and the chase camera all interpolate the same meter-indexed table.
export function makeCourse({ name, dusk=false, golden=false, points, shoulder, objects }) {
  if (!name || !Array.isArray(points) || points.length < 4 ||
      !points.every(p => p.length === 4 && p.every(Number.isFinite) && p[3] >= 8) ||
      !(shoulder >= 0 && shoulder <= 5) || !Array.isArray(objects) ||
      !objects.every(o => ['palm','pine','villa','yacht','lighthouse','rock','bridge'].includes(o.kind)
        && Math.abs(o.side) === 1 && Number.isFinite(o.from) && Number.isFinite(o.offset)
        && (o.to == null || (Number.isFinite(o.to) && o.spacing >= 1)))) {
    throw new Error('Invalid course data.');
  }
  const curve = new CatmullRomCurve3(points.map(([x, y, forward]) => new Vector3(x, y, -forward)));
  curve.arcLengthDivisions = points.length * 100;
  const length = Math.round(curve.getLength());
  const table = Array.from({ length: length + 1 }, (_, i) => {
    const t = curve.getUtoTmapping(i / length);
    const scaled = t * (points.length - 1);
    const j = Math.min(Math.floor(scaled), points.length - 2);
    const width = mix(points[j][3], points[j + 1][3], scaled - j);
    const p = curve.getPoint(t);
    const tangent = curve.getTangent(t);
    const yaw = Math.atan2(tangent.x, -tangent.z);
    return { ...p, yaw, grade: Math.asin(tangent.y), half: width / 2 };
  });
  // Unwrap the heading before taking a centered difference across a bend.
  for (let i = 1; i <= length; i++) {
    const diff = table[i].yaw - table[i-1].yaw;
    table[i].yaw -= 2 * Math.PI * Math.round(diff / (2 * Math.PI));
  }
  table.forEach((p, i) => {
    const a = Math.max(0, i - 6), b = Math.min(length, i + 6);
    p.curve = (table[b].yaw - table[a].yaw) / (b - a);
  });

  // Continue both end tangents to leave room behind the grid and beyond the finish.
  function at(s, lateral = 0) {
    const i = clamp(Math.floor(s), 0, length - 1);
    const p = table[i], q = table[i + 1], f = clamp(s - i, 0, 1);
    const yaw = mix(p.yaw, q.yaw, f);
    return {
      x: mix(p.x, q.x, s - i) + lateral * Math.cos(yaw),
      y: mix(p.y, q.y, s - i),
      z: mix(p.z, q.z, s - i) + lateral * Math.sin(yaw),
      yaw, grade: mix(p.grade, q.grade, f), half: mix(p.half, q.half, f),
      curve: mix(p.curve, q.curve, f)
    };
  }
  return { name, dusk, golden, shoulder, objects, length, table, at };
}

import { boomerangBoundary, boomerangProgress } from './boomerangField.js';
import { gridClearance } from './gridField.js';
// Positions, radii and car dimensions are meters; speeds are m/s and time is seconds.
import { PIT_ESCAPE_SECONDS, PIT_EXIT_SPEED, pitEntryFraction, pitExitPosition } from './pits.js';
import { capsuleGeometry, capsuleDistance, capsuleRimPoint } from './capsuleField.js';
import { LEVELS, shapeRadii } from './levels.js';
import { CAR_LENGTH_METERS } from './config.js';
import { advanceArenaBoundary, angleDelta, BOUNDARY_RELEASE_DISTANCE } from './arenaBoundary.js';

export const ARENA_RADIUS = LEVELS[3].shape.radius;
export const APPLE_COUNT = LEVELS[3].appleCount;
export const SCORE_TARGET = LEVELS[3].target;
export const APPLE_RADIUS = CAR_LENGTH_METERS / 2;
export const SAND_COUNT = LEVELS[3].sandCount;
export const SAND_MIN_RADIUS = 10;
export const SAND_MAX_RADIUS = 50;
// Physical sand radii are meters, independent of the camera span.
export const SMALL_SAND_COUNT = LEVELS[3].smallSandCount;
export const SMALL_SAND_MIN_RADIUS = 5;
export const SMALL_SAND_MAX_RADIUS = 10;
const SPAWN_CLEARANCE = 12;
const PLACEMENT_ATTEMPTS = 10000;
export const CAR_MAX_SPEED = 120;
// Maximum forward drive acceleration in m/s² before speed-dependent power reduction.
const ACCELERATION = 10;
export const REVERSE_PARAMETERS = Object.freeze({ switchHoldTime: 0.5, maxSpeed: 20 / 3.6,
  acceleration: ACCELERATION / 4, speedFade: 2 / 3.6, releaseBraking: 2, brakeDeadzone: 1 / 20 });
const HIGH_SPEED_POWER_REDUCTION = 0.8;
const BRAKING = 10;
const GROUND_DRAG = 0.025;
const SAND_DRAG = 0.25 / 1.5;
const QUADRATIC_DRAG = 0.003;
const SAND_QUADRATIC_DRAG = 0.06;
const CREEP_TARGET_SPEED = 7 / 3.6;
const CREEP_ACCELERATION = 4;
const CREEP_SPEED_FADE = 2 / 3.6;
const STEERING_SCALE = 0.8;
const WHEEL_ANGLE_MAX = 50 / 180 * Math.PI;
const STEER_AT_ZERO_SPEED = 0.1;
const MAX_LATERAL_ACCELERATION = 10;
export const PHYSICS_STEP = 1 / 120;
export const MAX_FRAME_TIME = 0.25;
export const MOTION_PARAMETERS = Object.freeze({ acceleration: ACCELERATION, braking: BRAKING,
  reverse: REVERSE_PARAMETERS,
  creepTargetSpeed: CREEP_TARGET_SPEED, creepAcceleration: CREEP_ACCELERATION,
  creepSpeedFade: CREEP_SPEED_FADE,
  highSpeedPowerReduction: HIGH_SPEED_POWER_REDUCTION,
  groundDrag: GROUND_DRAG, sandDrag: SAND_DRAG, quadraticDrag: QUADRATIC_DRAG,
  sandQuadraticDrag: SAND_QUADRATIC_DRAG,
  steeringScale: STEERING_SCALE, wheelAngleMax: WHEEL_ANGLE_MAX,
  steerAtZeroSpeed: STEER_AT_ZERO_SPEED, maxLateralAcceleration: MAX_LATERAL_ACCELERATION });
const EPSILON = 1e-10;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const input = v => Number.isFinite(v) ? clamp(v, -1, 1) : 0;

/**
 * Start creep at 4 m/s² and exponentially fade toward surface-specific drag
 * compensation at 7 km/h. Above that speed, retain only the compensation floor
 * so coasting still slows naturally. Knee drive adds independently; brakes and
 * reverse disable creep. Normalize the curve to keep the launch exactly 4 m/s².
 */
export function creepDriveAcceleration(speed, onSand = false) {
  const balance = (onSand ? SAND_DRAG : GROUND_DRAG) * CREEP_TARGET_SPEED
    + (onSand ? SAND_QUADRATIC_DRAG : QUADRATIC_DRAG) * CREEP_TARGET_SPEED ** 2;
  const gap = Math.max(0, CREEP_TARGET_SPEED - Math.max(0, speed));
  const fade = -Math.expm1(-gap / CREEP_SPEED_FADE)
    / -Math.expm1(-CREEP_TARGET_SPEED / CREEP_SPEED_FADE);
  return balance + (CREEP_ACCELERATION - balance) * fade;
}

// Ellipses use square-root radial sampling; capsules reject uniform bounding-box samples.
export function generateArena(random = Math.random, level = LEVELS[3]) {
  const radii = shapeRadii(level.shape);
  const boomerang = level.shape.type === 'boomerang';
  const grid = level.shape.type === 'grid';
  const capsule = level.shape.type === 'capsule' ? capsuleGeometry(level.shape) : null;
  if (!Number.isInteger(level.target) || level.target < 1 || level.target > level.appleCount
    || ['appleCount', 'sandCount', 'smallSandCount', 'pitCount'].some(key => !Number.isInteger(level[key]) || level[key] < 0)) {
    throw new Error('Invalid level goal or object counts.');
  }
  const arena = { radius: Math.max(radii.x, radii.y), shape: level.shape, target: level.target,
    levelId: level.id, edgeSandWidth: level.edgeSand?.width ?? 0, apples: [], sand: [], pits: [] };
  if (level.spawn) arena.spawn = { ...level.spawn };
  const spawn = arena.spawn ?? { x: 0, y: 0 };
  // Capsule distance is exact; a homothetic inset conservatively contains ellipse objects.
  const fits = (p, margin) => boomerang ? boomerangBoundary(level.shape, p).distance > margin : grid ? gridClearance(p, level.shape).distance > margin : capsule ? capsuleDistance(p, capsule.halfLength) + margin < capsule.radius : Math.hypot(p.x / radii.x, p.y / radii.y)
    + margin / Math.min(radii.x, radii.y) < 1;
  const place = (radius, allowed, clearance = 0) => {
    for (let i = 0; i < PLACEMENT_ATTEMPTS; i++) {
      const angle = random() * Math.PI * 2;
      const distance = Math.sqrt(random());
      const scale = 1 - radius / Math.min(radii.x, radii.y);
      const p = capsule || grid || boomerang
        ? { x: (random() * 2 - 1) * radii.x, y: (random() * 2 - 1) * radii.y, radius }
        : { x: Math.cos(angle) * distance * radii.x * scale,
        y: Math.sin(angle) * distance * radii.y * scale, radius };
      if ((!(capsule || grid || boomerang) || fits(p, radius + clearance))
        && Math.hypot(p.x - spawn.x, p.y - spawn.y) > SPAWN_CLEARANCE + radius && allowed(p)) return p;
    }
    throw new Error('Could not place arena objects. Try a new attempt.');
  };
  for (let i = 0; i < level.appleCount; i++) {
    // Rejection weighting makes density linear in forward distance from spawn.
    const apple = place(APPLE_RADIUS, p => (level.appleDensity !== 'boomerang-tips' || (boomerangProgress(level.shape, p) >= 0.75 && (i < 9 ? p.x < 0 : p.x > 0)))
      && (level.appleDensity !== 'linear-forward'
      || (p.y <= spawn.y && random() < (spawn.y - p.y) / (spawn.y + radii.y)))
      && arena.apples.every(a => Math.hypot(a.x - p.x, a.y - p.y) > 2 * APPLE_RADIUS), level.appleEdgeClearance ?? 0);
    arena.apples.push({ ...apple, collected: false });
  }
  for (let i = 0; i < level.sandCount; i++) {
    const min = level.sandMinRadius ?? SAND_MIN_RADIUS;
    const max = level.sandMaxRadius ?? SAND_MAX_RADIUS;
    const radius = min + random() * (max - min);
    arena.sand.push(place(radius, () => true));
  }
  for (let i = 0; i < level.smallSandCount; i++) {
    const radius = SMALL_SAND_MIN_RADIUS + random() * (SMALL_SAND_MAX_RADIUS - SMALL_SAND_MIN_RADIUS);
    arena.sand.push(place(radius, () => true));
  }
  if (capsule && level.edgeSand) {
    const edge = level.edgeSand;
    for (let i = 0; i < edge.circleCount; i++) {
      const radius = edge.minRadius + random() * (edge.maxRadius - edge.minRadius);
      arena.sand.push({ ...capsuleRimPoint(level.shape, edge.width, random), radius });
    }
  }
  // Each configured pit candidate consumes one attempt, accepted or rejected.
  // Independently sample width 10–15 m and total tip-to-tip length 15–25 m.
  // Bounding circles preserve rim clearance for every orientation.
  // The long capsule retries rejected candidates to supply exactly twenty pits.
  const pitAttempts = level.exactPitCount ? PLACEMENT_ATTEMPTS : level.pitCount;
  for (let i = 0; i < pitAttempts && arena.pits.length < level.pitCount; i++) {
    const angle = random() * Math.PI * 2;
    const distance = Math.sqrt(random());
    const radius = (10 + random() * 5) / 2;
    // Store the major diameter minus the width for shared extent calculations.
    const minLength = level.pitMinLength ?? 15;
    const maxLength = level.pitMaxLength ?? 25;
    const length = minLength + random() * (maxLength - minLength) - 2 * radius;
    const scale = 1 - radius / Math.min(radii.x, radii.y);
    const pit = { x: (capsule || boomerang) ? (random() * 2 - 1) * radii.x : Math.cos(angle) * distance * radii.x * scale,
      y: (capsule || boomerang) ? (random() * 2 - 1) * radii.y : Math.sin(angle) * distance * radii.y * scale,
      radius, length, angle: random() * Math.PI * 2 };
    const extent = radius + pit.length / 2;
    if (Math.hypot(pit.x - spawn.x, pit.y - spawn.y) <= SPAWN_CLEARANCE + extent
      || !fits(pit, extent + CAR_LENGTH_METERS * (boomerang ? 1 : 3))
      || arena.apples.some(a => Math.hypot(a.x - pit.x, a.y - pit.y) <= a.radius + extent + CAR_LENGTH_METERS)
      || arena.pits.some(a => Math.hypot(a.x - pit.x, a.y - pit.y) <= a.radius + (a.length || 0) / 2 + extent + (boomerang ? 5 : 3 * radius))) continue;
    arena.pits.push(pit);
  }
  if (level.exactPitCount && arena.pits.length !== level.pitCount) {
    throw new Error('Could not place all arena pits. Try a new attempt.');
  }
  return arena;
}

function toCarLocal(point, position, heading) {
  const dx = point.x - position.x, dy = point.y - position.y;
  return { x: dx * Math.cos(heading) + dy * Math.sin(heading),
    y: -dx * Math.sin(heading) + dy * Math.cos(heading) };
}

export function touchesCar(circle, position, heading, size) {
  const p = toCarLocal(circle, position, heading);
  const dx = Math.max(0, Math.abs(p.x) - size.width / 2);
  const dy = Math.max(0, Math.abs(p.y) - size.height / 2);
  return dx * dx + dy * dy <= circle.radius * circle.radius + EPSILON;
}

// Sweep a circle against the car rectangle's rounded expansion. This catches
// side/corner contact and apples crossed between frames without an oversized hitbox.
export function pickupFraction(circle, from, to, heading, size) {
  if (touchesCar(circle, from, heading, size)) return 0;
  const p = toCarLocal(circle, from, heading);
  const end = toCarLocal(circle, to, heading);
  const dx = end.x - p.x, dy = end.y - p.y;
  const w = size.width / 2, h = size.height / 2, r = circle.radius;
  const times = [];
  const add = t => { if (t >= 0 && t <= 1) times.push(t); };
  if (Math.abs(dx) > EPSILON) for (const x of [-w - r, w + r]) {
    const t = (x - p.x) / dx;
    if (Math.abs(p.y + dy * t) <= h) add(t);
  }
  if (Math.abs(dy) > EPSILON) for (const y of [-h - r, h + r]) {
    const t = (y - p.y) / dy;
    if (Math.abs(p.x + dx * t) <= w) add(t);
  }
  const a = dx * dx + dy * dy;
  if (a > EPSILON) for (const x of [-w, w]) for (const y of [-h, h]) {
    const ox = p.x - x, oy = p.y - y;
    const b = 2 * (ox * dx + oy * dy), c = ox * ox + oy * oy - r * r;
    const discriminant = b * b - 4 * a * c;
    if (discriminant >= 0) add((-b - Math.sqrt(discriminant)) / (2 * a));
  }
  return times.length ? Math.min(...times) : null;
}

export class ArenaRun {
  constructor(arena, carSize) {
    this.arena = arena;
    this.target = arena.target ?? SCORE_TARGET;
    this.carSize = carSize;
    this.position = { ...(arena.spawn ?? { x: 0, y: 0 }) };
    this.heading = 0;
    this.speed = 0;
    this.travelDirection = 1;
    this.reverseCharge = 0;
    this.elapsed = 0;
    this.score = 0;
    this.completed = false;
    this.onSand = false;
    this.accelerationIndicator = 0;
    const radii = arena.shape ? shapeRadii(arena.shape) : { x: arena.radius, y: arena.radius };
    const inset = 1 - Math.hypot(carSize.width, carSize.height) / 2 / Math.min(radii.x, radii.y);
    this.edgeRadii = { x: radii.x * inset, y: radii.y * inset };
    this.edgeRadius = Math.min(this.edgeRadii.x, this.edgeRadii.y);
    this.capsule = arena.shape?.type === 'capsule' ? capsuleGeometry(arena.shape) : null;
    if (this.capsule) this.edgeRadius = this.capsule.radius - Math.hypot(carSize.width, carSize.height) / 2;
    this.fieldBoundary = arena.shape?.type === 'boomerang' ? p => {
      const boundary = boomerangBoundary(arena.shape, p);
      return { ...boundary, distance: boundary.distance - Math.hypot(carSize.width, carSize.height) / 2 };
    } : null;
    this.boundaryContactActive = false;
    this.lastMotion = null;
    this.pit = null;
  }

  advance(dt, controls = {}, onStep = null) {
    if (!Number.isFinite(dt) || dt <= 0 || this.completed) return;
    let remaining = Math.min(dt, MAX_FRAME_TIME);
    // Active wall time counts even when a slow frame exceeds physics catch-up.
    this.elapsed += dt - remaining;
    while (remaining > EPSILON && !this.completed) {
      const step = Math.min(PHYSICS_STEP, remaining);
      this.step(step, controls);
      onStep?.(this);
      remaining -= step;
    }
  }

  step(dt, controls) {
    if (this.pit) {
      this.elapsed += dt;
      this.speed = 0;
      this.accelerationIndicator = 0;
      this.lastMotion = null;
      this.pit.progress = Math.min(1, this.pit.progress + Math.max(0, input(controls.accelIndicator)) * dt / PIT_ESCAPE_SECONDS);
      if (this.pit.progress >= 1 - EPSILON) {
        this.position = pitExitPosition(this.pit.circle, this.heading, this.carSize);
        this.pit = null;
        this.speed = PIT_EXIT_SPEED;
        this.travelDirection = 1;
        this.reverseCharge = 0;
        this.boundaryContactActive = false;
      }
      return;
    }
    const previousSpeed = this.speed, previousHeading = this.heading, startedAt = this.elapsed;
    this.onSand = this.arena.sand.some(c => touchesCar(c, this.position, this.heading, this.carSize));
    // A rectangle touches the continuous rim band when any corner leaves the inner capsule.
    if (this.capsule && this.arena.edgeSandWidth) {
      for (const x of [-this.carSize.width / 2, this.carSize.width / 2]) {
        for (const y of [-this.carSize.height / 2, this.carSize.height / 2]) {
          const corner = { x: this.position.x + x * Math.cos(this.heading) - y * Math.sin(this.heading),
            y: this.position.y + x * Math.sin(this.heading) + y * Math.cos(this.heading) };
          if (capsuleDistance(corner, this.capsule.halfLength) >= this.capsule.radius - this.arena.edgeSandWidth) this.onSand = true;
        }
      }
    }
    const rawThrottle = input(controls.accelIndicator);
    // Tiny brake input is released, allowing reverse to stop and forward creep to resume.
    const throttle = rawThrottle < 0 && -rawThrottle <= REVERSE_PARAMETERS.brakeDeadzone ? 0 : rawThrottle;
    const reversing = this.travelDirection === -1;
    // Only stationary braking counts toward the switch; an interrupted hold starts over.
    if (!reversing && previousSpeed <= EPSILON && throttle < 0) {
      this.reverseCharge = Math.min(1, this.reverseCharge + -throttle * dt / REVERSE_PARAMETERS.switchHoldTime);
      if (this.reverseCharge >= 1 - EPSILON) {
        this.travelDirection = -1;
        this.reverseCharge = 0;
      }
    } else this.reverseCharge = 0;
    const creep = !reversing && throttle >= 0 ? creepDriveAcceleration(this.speed, this.onSand) : 0;
    // Both surface resistance terms act at every speed; sand has stronger quadratic drag.
    const power = 1 - HIGH_SPEED_POWER_REDUCTION * (clamp(this.speed / CAR_MAX_SPEED, 0, 1) ** 2);
    const reverseDrive = REVERSE_PARAMETERS.acceleration
      * -Math.expm1(-Math.max(0, REVERSE_PARAMETERS.maxSpeed - this.speed) / REVERSE_PARAMETERS.speedFade);
    const drive = reversing
      ? Math.max(0, -throttle) * reverseDrive
      : creep + throttle * (throttle >= 0 ? ACCELERATION * power : BRAKING);
    const resistance = this.speed * (this.onSand ? SAND_DRAG : GROUND_DRAG)
      + (this.onSand ? SAND_QUADRATIC_DRAG : QUADRATIC_DRAG) * this.speed ** 2;
    // Release specifies net stopping acceleration; knee drive adds to it, without double-counting drag.
    // Cap net longitudinal acceleration after creep, powered drive and surface resistance.
    // This also limits reverse stopping; collision impulses remain separate.
    const acceleration = clamp(reversing && throttle >= 0
      ? -REVERSE_PARAMETERS.releaseBraking - throttle * ACCELERATION * power
      : drive - resistance, -BRAKING, ACCELERATION);
    this.speed = clamp(this.speed + acceleration * dt, 0, reversing ? REVERSE_PARAMETERS.maxSpeed : CAR_MAX_SPEED);
    // Treat floating-point residue at rest as zero, so stopping cannot charge reverse early.
    if (this.speed <= EPSILON) this.speed = 0;
    // Releasing reverse stops backward travel, then restores forward creep next substep.
    if (reversing && throttle >= 0 && this.speed <= EPSILON) this.travelDirection = 1;
    const steering = input(controls.steering);
    // Restore the gentle legacy turn radius, with a grip cap at speed and no parked rotation.
    const turnResponse = STEER_AT_ZERO_SPEED + Math.sqrt(this.speed) / this.carSize.height;
    const wheelLimit = this.speed > 0
      ? Math.min(WHEEL_ANGLE_MAX, MAX_LATERAL_ACCELERATION / (this.speed * turnResponse))
      : 0;
    const wheel = clamp(steering * STEERING_SCALE, -wheelLimit, wheelLimit);
    // Reverse turns the body oppositely, so the rear follows the steering direction.
    this.heading += wheel * turnResponse * dt * this.travelDirection;
    this.heading = Math.atan2(Math.sin(this.heading), Math.cos(this.heading));
    const from = this.position;
    if (this.fieldBoundary ? this.fieldBoundary(from).distance > BOUNDARY_RELEASE_DISTANCE : this.capsule
      ? capsuleDistance(from, this.capsule.halfLength) < this.edgeRadius - BOUNDARY_RELEASE_DISTANCE
      : Math.hypot(from.x / this.edgeRadii.x, from.y / this.edgeRadii.y)
        < 1 - BOUNDARY_RELEASE_DISTANCE / this.edgeRadius) {
      this.boundaryContactActive = false;
    }
    const motion = advanceArenaBoundary({ fieldBoundary: this.fieldBoundary, from, heading: this.heading, speed: this.speed, dt,
      gridShape: this.arena.shape?.type === 'grid' ? this.arena.shape : null,
      carRadius: Math.hypot(this.carSize.width, this.carSize.height) / 2,
      capsuleHalfLength: this.capsule?.halfLength, radius: this.edgeRadius, radiusX: this.edgeRadii.x, radiusY: this.edgeRadii.y, steering, contactActive: this.boundaryContactActive,
      travelDirection: this.travelDirection });
    let fraction = 1;
    const acceptedSegments = [];
    const pickups = [];
    for (const segment of motion.segments) {
      const trap = (this.arena.pits || [])
        // The broad phase must include the ends of long trenches, not just
        // their original center circle; the exact ellipse test follows.
        .filter(p => pickupFraction({ ...p, radius: p.radius + (p.length || 0) / 2 },
          segment.from, segment.to, segment.heading, this.carSize) !== null)
        .map(circle => ({ circle, t: pitEntryFraction(circle, segment.from, segment.to, segment.heading, this.carSize) }))
        .filter(p => p.t !== null).sort((a, b) => a.t - b.t)[0];
      const contacts = this.arena.apples.filter(a => !a.collected)
        .map(apple => ({ apple, t: pickupFraction(apple, segment.from, segment.to, segment.heading, this.carSize) }))
        .filter(c => c.t !== null && (!trap || c.t < trap.t)).sort((a, b) => a.t - b.t);
      let segmentFraction = 1;
      for (const contact of contacts) {
        contact.apple.collected = true;
        this.score += 1;
        pickups.push({ appleIndex: this.arena.apples.indexOf(contact.apple),
          x: contact.apple.x, y: contact.apple.y, score: this.score,
          fraction: segment.startFraction + (segment.endFraction - segment.startFraction) * contact.t });
        if (this.score === this.target) {
          segmentFraction = contact.t;
          fraction = segment.startFraction + (segment.endFraction - segment.startFraction) * contact.t;
          this.completed = true;
          break;
        }
      }
      if (!this.completed && trap) {
        segmentFraction = trap.t;
        fraction = segment.startFraction + (segment.endFraction - segment.startFraction) * trap.t;
        this.pit = { circle: trap.circle, progress: 0 };
        this.reverseCharge = 0;
      }
      this.position = { x: segment.from.x + (segment.to.x - segment.from.x) * segmentFraction,
        y: segment.from.y + (segment.to.y - segment.from.y) * segmentFraction };
      this.heading = segment.heading;
      this.speed = this.pit ? 0 : segment.speed;
      acceptedSegments.push({ ...segment, to: this.position, endFraction: (this.completed || this.pit) ? fraction : segment.endFraction });
      if (this.completed || this.pit) break;
    }
    const boundary = motion.boundary && acceptedSegments.length > 0
      ? motion.boundary : null;
    if (boundary) this.boundaryContactActive = true;
    this.elapsed += dt * fraction;
    const elapsed = this.elapsed - startedAt;
    const actualAcceleration = elapsed > EPSILON ? (this.speed - previousSpeed) / elapsed : 0;
    const signedAcceleration = actualAcceleration * this.travelDirection;
    // Both halves show actual acceleration against the 10 m/s² longitudinal limits.
    const indicatorScale = signedAcceleration >= 0 ? ACCELERATION : BRAKING;
    this.accelerationIndicator = clamp(signedAcceleration / indicatorScale, -1, 1);
    this.lastMotion = { startedAt, dt: elapsed, originalDt: dt, segments: acceptedSegments, boundary, pickups,
      acceleration: actualAcceleration, deltaAngle: angleDelta(previousHeading, this.heading),
      onSand: this.onSand, travelDirection: this.travelDirection, reverseCharge: this.reverseCharge,
      controls: { steering, accelIndicator: throttle } };
  }
}

export function formatTime(seconds) {
  const centiseconds = Math.floor(Math.max(0, seconds) * 100);
  const minutes = Math.floor(centiseconds / 6000);
  const remainder = centiseconds % 6000;
  return `${String(minutes).padStart(2, '0')}:${String(Math.floor(remainder / 100)).padStart(2, '0')}.${String(remainder % 100).padStart(2, '0')}`;
}

import { LEVELS, FULL_TURN, shoreLimit } from './shore.js';

export const BOAT_LENGTH = 108;
export const COLLECTION_SECONDS = 0.5;
export const FLOWERS = [
  { name: 'White lily', points: 10, art: 'white', radius: 24.8 },
  { name: 'Pink lily', points: 25, art: 'pink', radius: 27.2 },
  { name: 'Golden lily', points: 50, art: 'gold', radius: 28.8 },
  { name: 'Amethyst lily', points: 100, art: 'amethyst', radius: 30 },
];

const MAX_SPEED = 300;
const STROKE_ACCELERATION = 115;
// A full wrist sweep in 300 ms corresponds to 500 world units per second.
const SWEEP_DISTANCE = 150;
const REFERENCE_SPEED = 500;
const CAMERA_STROKE_SCALE = 2.6;
const LINEAR_DRAG = 0.04;
const QUADRATIC_DRAG = 0.000469;
const OAR_DRAG = 4;
const BRAKE_TURN = 0.030;
const HULL_SHORE_CLEARANCE = BOAT_LENGTH * 0.56;
const STROKE_TURN = 0.0304;
const TURN_DAMPING = 3;

const clamp = (value, low, high) => Math.max(low, Math.min(high, value));

// Use the same oar geometry for the blade and the rower’s grip.
export const OAR_LOCK = { x: 14, y: 4 };
export const OAR_GRIP = -11;

// The handle moves opposite the blade around a fixed pin. Feathering rotates
// the blade edge-on during recovery without shortening the wooden shaft.
export function oarGeometry(level) {
  return { sweep: 0.58 - 1.29 * level };
}

export class Oars {
  levels = [0, 0];
  thrust = [0, 0];
  immersion = [0, 0];
  drag = [0, 0];
  phase = ['recovery', 'recovery'];
  peak = [0, 0];
  time = null;

  clear() {
    this.time = null;
    this.thrust.fill(0);
    this.immersion.fill(0);
    this.drag.fill(0);
    this.phase.fill('recovery');
    this.peak.fill(0);
  }

  // Track each oar independently. A high catch arms one downstroke. Require
  // deliberate travel from the peak so jitter while braking cannot add thrust.
  // The raw target catches short peaks that the smoothed handle might miss.
  sample(points, time, hullSpeed = 0) {
    const elapsed = (time - this.time) / 1000;
    const fresh = this.time === null || elapsed <= 0 || elapsed > 0.25;
    this.time = time;
    for (let side = 0; side < 2; side++) {
      const target = clamp((0.94 - points[side].y) / 0.82, 0, 1);
      const before = this.levels[side];
      const level = fresh ? target : before + (target - before) * (1 - Math.exp(-elapsed * 23));
      this.levels[side] = level;
      let phase = fresh ? 'recovery' : this.phase[side];
      if (phase === 'drive' && (level <= 0.14 || target > level + 0.05)) phase = 'recovery';
      if (phase === 'recovery' && target >= 0.8) {
        phase = 'catch';
        this.peak[side] = level;
      }
      if (phase === 'catch') {
        this.peak[side] = Math.max(this.peak[side], level);
        if (level < this.peak[side] - 0.055 || target < 0.65) phase = 'drive';
      }
      this.phase[side] = phase;
      const depth = phase === 'recovery' ? 0 : phase === 'catch' ? 1 : clamp((level - 0.14) / 0.16, 0, 1);
      this.immersion[side] = depth;

      // A held catch brakes immediately. On the drive, only motion faster
      // than the passing water propels the hull. Ease out at the finish.
      const rate = phase === 'drive' ? (before - level) / elapsed : 0;
      const bladeSpeed = clamp((rate - 0.15) * SWEEP_DISTANCE, 0, 1.5 * REFERENCE_SPEED);
      const slip = Math.max(0, bladeSpeed - hullSpeed) / REFERENCE_SPEED;
      this.thrust[side] = slip ** 2 * depth;
      this.drag[side] = depth * (bladeSpeed === 0 ? 1 : Math.max(0, 1 - bladeSpeed / Math.max(hullSpeed, 1)) ** 2);
    }
  }
}

// Space beds along several routes with open channels between them. Keep the
// first bed ahead of launch and vary the approach angles and rewards each round.
const BEDS = [
  [100, -120], [680, -960], [1690, -150], [1400, 660], [470, 850],
  [-580, 960], [-1680, 540], [-1000, -60], [-1300, -800], [-400, -1060]
];

export function createPond(random = Math.random, level = LEVELS[2]) {
  const boat = { x: 0, y: level.launch, angle: 0, speed: 0, turn: 0 };
  const weeds = [];
  const flowers = [];
  const beds = level.beds ?? BEDS.map(([x, y], i) => [x, y, 1, i % 4 === 0 ? 6 : 5]);
  const total = beds.reduce((count, bed) => count + bed[3], 0);
  const kinds = total === 53 ? FLOWERS.flatMap((kind, i) => Array([27, 17, 8, 1][i]).fill(kind))
    : Array.from({ length: total }, (_, i) => i === 0 && !level.line ? FLOWERS[3] : FLOWERS[i % (level.line ? 2 : 3)]);
  for (const [x, y, size, count] of beds) {
    const start = random() * FULL_TURN;
    // Overlap a core and two staggered rings so each slowdown zone is continuous.
    for (const [count, distance, radius] of [[1, 0, 85], [6, 76, 68], [10, 143, 58]]) {
      for (let i = 0; i < count; i++) {
        const angle = start + FULL_TURN * i / count + distance * 0.01;
        const offset = distance * size * (0.91 + random() * 0.18);
        weeds.push({ x: x + Math.cos(angle) * offset, y: y + Math.sin(angle) * offset,
          radius: radius * size + random() * 12, angle });
      }
    }
    for (let i = 0; i < count; i++) {
      const angle = start + FULL_TURN * i / Math.max(1, count - 1);
      const offset = i === count - 1 ? 0 : (202 + random() * 30) * size;
      const [kind] = kinds.splice(Math.floor(random() * kinds.length), 1);
      flowers.push({ x: level.line ? x + (i % 2) * 112 : x + Math.cos(angle) * offset,
        y: level.line ? y + (i - (count - 1) / 2) * 64 : y + Math.sin(angle) * offset,
        kind, radius: kind.radius, angle, alongside: 0 });
    }
  }
  return { level, boat, flowers, weeds, score: 0, remaining: level.seconds, splashes: [] };
}

// Positive distance means land. Use the nearest bank for steering assistance.
function edgeDistance(x, y, level) {
  let distance = Math.hypot(x, y) - shoreLimit(x, y, 0, level);
  for (const island of level.islands) {
    distance = Math.max(distance, island.radius - Math.hypot(x - island.x, y - island.y));
  }
  return distance;
}

// Resolve penetration along the outward normal, preserving tangential travel.
function clearIslands(body, margin, level) {
  for (const island of level.islands) {
    const dx = body.x - island.x;
    const dy = body.y - island.y;
    const distance = Math.hypot(dx, dy);
    const limit = island.radius + margin;
    if (distance >= limit) continue;
    body.x = island.x + (distance ? dx / distance : 1) * limit;
    body.y = island.y + (distance ? dy / distance : 0) * limit;
    return true;
  }
  return false;
}

// Bias the player's steering near a bow-first bank contact. The local shore
// normal comes from the boundary slope, including along curved coves.
function assistedSteering(boat, steering, level) {
  const clearance = -edgeDistance(boat.x, boat.y, level) - HULL_SHORE_CLEARANCE;
  const proximity = clamp(1 - clearance / 36, 0, 1);
  if (!proximity || !steering) return steering;
  const nx = edgeDistance(boat.x + 2, boat.y, level) - edgeDistance(boat.x - 2, boat.y, level);
  const ny = edgeDistance(boat.x, boat.y + 2, level) - edgeDistance(boat.x, boat.y - 2, level);
  const length = Math.hypot(nx, ny);
  const sin = Math.sin(boat.angle);
  const cos = Math.cos(boat.angle);
  const toward = (nx * sin - ny * cos) / length;
  const bowContact = proximity * clamp(toward / 0.65, 0, 1);
  // At a head-on contact either turn can free the bow. As the boat veers off
  // center, suppress the turn that would point it back toward the bank.
  const towardTurn = Math.sign(steering) * (nx * cos + ny * sin) / length;
  const intoBank = clamp(towardTurn / 0.32, 0, 1);
  const boost = Math.min(Math.abs(steering) * 1.3, 9);
  return steering * (1 - 0.65 * bowContact * intoBank)
    + Math.sign(steering) * boost * bowContact * (1 - intoBank);
}

// Drive and drag act at the oarlocks, so a stronger right stroke turns left and
// a hand held high brakes its own side. Low hands leave the blades clear.
export function stepPond(pond, oars, dt) {
  const { boat, weeds, level } = pond;
  const [leftThrust, rightThrust] = oars.thrust.map(power =>
    STROKE_ACCELERATION * CAMERA_STROKE_SCALE * power);
  let weedDensity = 0;
  for (const weed of weeds) {
    const distance = Math.hypot(boat.x - weed.x, boat.y - weed.y);
    weedDensity = Math.max(weedDensity, clamp((1 - distance / weed.radius) / 0.36, 0, 1));
  }
  // Add terrain and blade resistance. Integrate the linear and quadratic drag
  // together so a fast hull slows smoothly even at the upper frame interval.
  const [leftDepth, rightDepth] = oars.drag;
  const hullDrag = LINEAR_DRAG * boat.speed + QUADRATIC_DRAG * boat.speed ** 2;
  const leftBrake = OAR_DRAG * leftDepth * hullDrag;
  const rightBrake = OAR_DRAG * rightDepth * hullDrag;
  const resistance = 1 + level.drag * weedDensity + OAR_DRAG * (leftDepth + rightDepth);
  const drivenSpeed = boat.speed + (leftThrust + rightThrust) * dt;
  const decay = -Math.expm1(-LINEAR_DRAG * resistance * dt);
  boat.speed = Math.min(MAX_SPEED,
    drivenSpeed * (1 - decay) / (1 + drivenSpeed * QUADRATIC_DRAG / LINEAR_DRAG * decay));

  // Use the same side forces for movement and steering, with separate leverage
  // for working strokes and blades held still in the water.
  const steering = BRAKE_TURN * (rightBrake - leftBrake) + STROKE_TURN * (leftThrust - rightThrust);
  boat.turn += (assistedSteering(boat, steering, level) - boat.turn * TURN_DAMPING) * dt;
  boat.angle += boat.turn * dt;
  boat.x += Math.sin(boat.angle) * boat.speed * dt;
  boat.y -= Math.cos(boat.angle) * boat.speed * dt;

  const distance = Math.hypot(boat.x, boat.y);
  const limit = shoreLimit(boat.x, boat.y, HULL_SHORE_CLEARANCE, level);
  if (distance > limit) {
    boat.x *= limit / distance;
    boat.y *= limit / distance;
    boat.speed *= Math.exp(-5 * dt);
  }

  if (clearIslands(boat, HULL_SHORE_CLEARANCE, level)) boat.speed *= Math.exp(-5 * dt);

  const sin = Math.sin(boat.angle);
  const cos = Math.cos(boat.angle);
  for (let i = pond.flowers.length - 1; i >= 0; i -= 1) {
    const flower = pond.flowers[i];
    if (!updateLily(flower, boat, sin, cos, Math.min(dt, pond.remaining), level)) continue;
    pond.flowers.splice(i, 1);
    pond.score += flower.kind.points;
    pond.splashes.push({ ...flower, age: 0 });
  }
  for (const splash of pond.splashes) splash.age += dt;
  pond.splashes = pond.splashes.filter(splash => splash.age < 0.95);
  pond.remaining = Math.max(0, pond.remaining - dt);
  return weedDensity > 0;
}

// Project into the boat's frame. The tapered hull parts lilies sideways as the
// bow advances, leaving them in the water when the stern passes.
function updateLily(flower, boat, sin, cos, dt, level) {
  const dx = flower.x - boat.x;
  const dy = flower.y - boat.y;
  const along = Math.abs(dx * sin - dy * cos);
  const across = dx * cos + dy * sin;
  const clearance = flower.radius + 30;
  const taper = clamp((BOAT_LENGTH / 2 + flower.radius - along) / (flower.radius + 24), 0, 1);
  const push = clearance * taper - Math.abs(across);
  if (push > 0) {
    const direction = Math.sign(across) || (flower.angle < Math.PI ? -1 : 1);
    const x = flower.x + direction * cos * push;
    const y = flower.y + direction * sin * push;
    const scale = Math.min(1, shoreLimit(x, y, flower.radius, level) / Math.hypot(x, y));
    flower.x = x * scale;
    flower.y = y * scale;
    clearIslands(flower, flower.radius, level);
  }

  // Check after shore correction. Narrow the capture band along the bow,
  // measuring the front cutoff from the lily's near edge. Leave the last
  // five world units of the tip clear and keep the old stern boundary.
  const x = flower.x - boat.x;
  const y = flower.y - boat.y;
  const side = Math.abs(x * cos + y * sin);
  const forward = x * sin - y * cos;
  const midship = BOAT_LENGTH / 3;
  const frontLimit = BOAT_LENGTH / 2 - 5 + flower.radius;
  const bow = clamp((forward - midship) / (frontLimit - midship), 0, 1);
  const inner = flower.radius * (1 - bow) + 5 * bow;
  const outer = (clearance + 26) * (1 - bow) + flower.radius * bow;
  const beside = forward >= -midship && forward <= frontLimit
    && side >= inner && side <= outer;
  flower.alongside = beside ? flower.alongside + dt : 0;
  return flower.alongside >= COLLECTION_SECONDS - 1e-9;
}

// A stroke starts with both wrists at shoulder height, then both below it.
// Record the two crossings separately so moving one arm long before the
// other cannot complete a stroke. A missed pair can be retried in place.
export class StartStroke {
  down = false;
  reached = [null, null];

  reset() {
    this.down = false;
    this.reached.fill(null);
  }

  sample(points, now) {
    for (const [i, point] of points.entries()) {
      const ready = this.down ? point.y >= 0.68 : point.y <= 0.28;
      this.reached[i] = ready ? this.reached[i] ?? now : null;
    }
    const [a, b] = this.reached;
    if (a === null || b === null) return false;
    if (Math.abs(a - b) > 450) {
      if (this.down) this.reset();
      return false;
    }
    if (this.down) return true;
    this.down = true;
    this.reached.fill(null);
    return false;
  }
}

// Game coordinates are shared by the artwork, wrist mapping, and catch targets.
export const lanes = [
  { start: [146, 320], end: [381, 382] },
  { start: [146, 433], end: [382, 480] },
  { start: [854, 320], end: [619, 382] },
  { start: [854, 433], end: [618, 480] }
];

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const centerOf = (a, b) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });

// Map normalized player motion and keep the mirrored wrists independently articulated.
export function mapHands(points) {
  return points.map(({ x, y }) => ({
    x: 500 + clamp(x, -1.35, 1.35) * 85,
    y: 370 + clamp(y, -0.48, 1.22) * 105
  }));
}

// Reconstruct a hidden wrist from the last observed vector between both wrists.
// Only a frame with two real detections can replace that vector.
export function completeHands(points, offset = { x: 0, y: 0 }) {
  const [left, right] = points ?? [];
  if (left && right) {
    return { points, offset: { x: right.x - left.x, y: right.y - left.y }, observed: 2 };
  }
  if (left) return { points: [left, { x: left.x + offset.x, y: left.y + offset.y }], offset, observed: 1 };
  if (right) return { points: [{ x: right.x - offset.x, y: right.y - offset.y }, right], offset, observed: 1 };
  return null;
}

// A close grip gives both hands control. On separation, the steadier hand carries the
// basket. A second hand can reclaim it only by physically coming back to the grip.
export function updateGrip(previous, hands, observed = 2) {
  // Estimated wrists move the basket, but cannot trigger a handoff.
  if (previous && observed === 1) {
    const { joined, owner } = previous;
    const position = joined ? centerOf(...hands) : hands[owner];
    return { joined, owner, hands, position };
  }
  const separation = distance(...hands);
  const joined = separation <= (previous?.joined ? 58 : 44);
  const midpoint = centerOf(...hands);
  if (joined) return { joined, owner: null, hands, position: midpoint };
  const rest = { x: 500, y: 382 };
  const earlier = previous?.hands ?? [rest, rest];
  const owner = previous?.owner ?? (distance(hands[0], earlier[0]) > distance(hands[1], earlier[1]) ? 1 : 0);
  return { joined, owner, hands, position: hands[owner] };
}

// Use the same grip owner for gaze, bypassing the basket's movement filter.
export function gazeTarget(grip, mapped) {
  return grip.joined ? centerOf(...mapped) : mapped[grip.owner];
}

// A small dead zone holds the previous side around the center lines. The rest
// of each quadrant selects its chute, regardless of who is holding the basket.
export function selectLane(position, previous = 0) {
  if (!position) return previous;
  const right = Math.abs(position.x - 500) <= 7 ? previous >= 2 : position.x > 500;
  const lower = Math.abs(position.y - 411) <= 12 ? previous % 2 === 1 : position.y > 411;
  return (right ? 2 : 0) + (lower ? 1 : 0);
}

// Use the arm reaching furthest sideways. In the reference trace, wrist
// height is ambiguous between 20% and 40% of torso height below the shoulder.
// Keep the existing row through this interval, including when hands disappear.
export function selectElbowLane(directions, previous) {
  const [left, right] = directions ?? [];
  const direction = left && (!right || Math.abs(left.x) >= Math.abs(right.x)) ? left : right;
  if (!direction) return null;
  const rightSide = Math.abs(direction.x) < .072 ? previous >= 2 : direction.x > 0;
  const lower = direction.y < .20 ? false : direction.y >= .40 ? true : previous % 2 === 1;
  return (rightSide ? 2 : 0) + (lower ? 1 : 0);
}

export const catchDelay = 0.04;
export const missFallTime = 0.52;
export const missEffectTime = 1.25;

export function newRound() {
  return { time: 0, spawnIn: 0.55, score: 0, scoreAtLastImpact: null, lastImpactTime: null, misses: 0, eggs: [], effects: [], held: null, firstSpawn: true };
}

// Sample relative weights once per launch. Only eggs still rolling count.
export function chooseLane(eggs, random) {
  const counts = lanes.map(() => 0);
  for (const egg of eggs) counts[egg.lane]++;
  const weights = counts.map(n => 1 / (1 + n));
  let draw = random() * weights.reduce((sum, weight) => sum + weight, 0);
  for (let i = 0; i < weights.length - 1; i++) {
    draw -= weights[i];
    if (draw < 0) return i;
  }
  return weights.length - 1;
}

// Time and streak drive uncapped arrivals. Split pace equally until a chute
// takes one second. Further increases go entirely into egg density.
// Recovery depends only on active seconds since the latest floor impact.
export function roundTiming({ time, score, scoreAtLastImpact, lastImpactTime }) {
  const streak = score - (scoreAtLastImpact ?? 0);
  const pace = 1 + Math.sqrt(time) / 10 + Math.sqrt(streak) / 10;
  const travel = Math.max(1, 3 / Math.sqrt(pace));
  const slowdown = lastImpactTime == null ? 1
    : 1 + 1 / (1 + 0.4 * (time - lastImpactTime));
  return { pace, travelSeconds: travel * slowdown };
}

// Advance only while tracking is stable. Keep the first egg on its own timer.
export function stepRound(round, dt, activeLane, random = Math.random, hand) {
  if (round.misses >= 3) return;
  const previousTime = round.time;
  round.time += dt;
  for (const effect of round.effects) {
    const impact = effect.at + missFallTime;
    if (!effect.caught && previousTime < impact && impact <= round.time) {
      round.scoreAtLastImpact = round.score;
      round.lastImpactTime = impact;
    }
  }
  // Only a confirmed two-wrist reunion deposits the egg. Until then the
  // occupied paw follows the free hand and keeps its egg.
  if (round.held && hand?.joined) {
    resolveEgg(round, activeLane, round.held.type, true);
    round.held = null;
  } else if (round.held && hand?.lane !== undefined) {
    round.held.lane = hand.lane;
  }
  const { pace, travelSeconds } = roundTiming(round);
  const spawnRate = round.firstSpawn ? 1 : pace;
  round.spawnIn -= dt * spawnRate;
  // Preserve the spacing of launches even if several occur in a single frame.
  while (round.spawnIn <= 0) {
    const lane = chooseLane(round.eggs, random);
    const delay = dt + round.spawnIn / spawnRate;
    round.firstSpawn = false;
    round.eggs.push({ lane, type: Math.floor(random() * 3), progress: -delay / travelSeconds });
    round.spawnIn += 2.2;
  }
  round.effects = round.effects.filter(effect => effect.until > round.time);
  const rolling = [];
  for (const egg of round.eggs) {
    // Hold the shell at the lip until the catch decision and visible drop.
    if (egg.edgeReachedAt === undefined) {
      egg.progress += dt / travelSeconds;
      if (egg.progress >= 1) {
        egg.edgeReachedAt = round.time - Math.min(dt, (egg.progress - 1) * travelSeconds);
        egg.progress = 1;
      }
    }
    if (egg.edgeReachedAt === undefined || round.time < egg.edgeReachedAt + catchDelay) {
      rolling.push(egg);
      continue;
    }
    const caught = egg.lane === activeLane;
    if (!caught && !hand?.missing && hand?.lane === egg.lane && !round.held) {
      round.held = { lane: egg.lane, origin: egg.lane, type: egg.type, caughtAt: round.time };
      continue;
    }
    resolveEgg(round, egg.lane, egg.type, caught);
    if (round.misses >= 3) break;
  }
  round.eggs = round.misses >= 3 ? [] : rolling;
}

// Use the same score and miss feedback for direct catches and hand transfers.
function resolveEgg(round, lane, type, caught) {
  if (caught) round.score++;
  else round.misses++;
  round.effects.push({ lane, type, caught, at: round.time, until: round.time + (caught ? .52 : missEffectTime) });
}

// The free paw has its own hysteresis. Preserve its last confirmed quadrant
// across short tracking gaps but never award an unseen hand a new catch.
export function freePaw(grip, basket, previous, observed, time = 0) {
  if (observed !== 2) {
    const lostAt = previous?.lostAt ?? time;
    const lane = time - lostAt < 100 ? previous?.lane : undefined;
    return { quadrant: previous?.quadrant, lane, lostAt, missing: true };
  }
  if (grip.joined) {
    const [left, right] = grip.hands;
    return { joined: selectLane(left, basket) % 2 === selectLane(right, basket) % 2 };
  }
  const point = grip.hands[1 - grip.owner];
  const last = previous?.quadrant ?? basket;
  const right = Math.abs(point.x - 500) <= 18 ? last >= 2 : point.x > 500;
  const lower = Math.abs(point.y - 411) <= 18 ? last % 2 === 1 : point.y > 411;
  const quadrant = (right ? 2 : 0) + Number(lower);
  return { quadrant, lane: right !== (basket >= 2) ? quadrant : undefined };
}

import { lanes } from './game.js';
const clamp = value => Math.min(1, Math.max(-1, value));

// Gaze follows the latest aim immediately. The 3D rig handles limb animation.
export function updatePresentation(presentation, dt, activeLane, position) {
  presentation.lane = activeLane;
  presentation.x = position ? clamp((position.x - 500) / 105) : 0;
  presentation.y = position ? clamp((position.y - 411) / 76) : 0;
}

export function newPresentation(lane) {
  return { lane, x: 0, y: 0 };
}

export const travelTime = .1;

// Only the outside paw on the opposite side can leave the rim. Recompute
// from lane numbers so old recordings and crossed wrists obey the same rule.
export function poseTargets(lane, freeLane) {
  const [x, y] = lanes[lane].end;
  const basket = [(x - 500) * .885, 620 - y - 25, 80];
  const split = freeLane != null && (freeLane >= 2) !== (lane >= 2);
  const reaching = split ? Number(freeLane >= 2) : -1;
  const paws = [-1, 1].map((side, i) => {
    if (i === reaching) {
      const [px, py] = lanes[freeLane].end;
      return [px - 500, 620 - py - 18, 100];
    }
    // The near paw cups the side below the lip. The other supports the
    // rear wall, keeping its wrist close enough for a bent elbow.
    const inward = -Math.sign(basket[0]);
    if (split || side === inward) {
      return [basket[0] + inward * 51, basket[1] - 19, basket[2] + 12];
    }
    return [basket[0] - inward * 24, basket[1] - 10, basket[2] - 51];
  });
  return { basket, paws, reaching, lean: basket[0] * (split ? .09 : .19) };
}

// Evaluate the old path before retargeting. A common easing factor preserves
// left-to-right paw order even when the player reverses halfway through.
export function createMotion() {
  let key, start, from, to;
  function sample(now) {
    const t = Math.min(1, Math.max(0, (now - start) / travelTime));
    if (t >= 1) return to;
    const weight = t * t * (3 - 2 * t);
    const mix = (a, b) => a + (b - a) * weight;
    const vector = (a, b) => a.map((v, i) => mix(v, b[i]));
    return {
      basket: vector(from.basket, to.basket),
      paws: from.paws.map((v, i) => vector(v, to.paws[i])),
      lean: mix(from.lean, to.lean),
      reaching: to.reaching
    };
  }
  return (lane, free, now, instant) => {
    if (free != null && (free >= 2) === (lane >= 2)) free = undefined;
    const next = lane * 5 + (free ?? 4);
    if (key !== next || instant) {
      const target = poseTargets(lane, free);
      from = !to || instant ? target : sample(now);
      to = target;
      start = now;
      key = next;
    }
    return sample(now);
  };
}

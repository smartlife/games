const SIDES = ['left', 'right'];
export const CONTROL_POINTS = SIDES.flatMap(side => ['shoulder', 'wrist'].map(part => side + '_' + part));
export const EYE_POINTS = ['left_eye', 'right_eye'];
const SIDE_SHOULDERS = SIDES.map(side => side + '_shoulder');
const FULL_UP = 0.22;
const REST = 0.92;
const freshHand = () => ({ lift: 0, previous: null, missed: false });

// Express wrist height relative to the shoulders so the trigger scales with camera distance.
export function readBody(pose) {
  const points = new Map(pose?.keypoints?.map(point => [point.name, point]));
  const get = name => points.get(name) ?? null;
  const shoulders = SIDES.map(side => get(side + '_shoulder'));
  const wrists = SIDES.map(side => get(side + '_wrist'));
  const missingEyes = EYE_POINTS.filter(name => !get(name));
  const elbows = SIDES.map(side => get(side + '_elbow'));
  const raisedElbows = SIDES.map((_, i) => {
    const elbow = elbows[i];
    return !wrists[i] && elbow && shoulders[i] && elbow.y <= shoulders[i].y;
  });
  const missing = CONTROL_POINTS.filter(name => !get(name) &&
    !SIDES.some((side, i) => name === side + '_wrist' && raisedElbows[i]));
  if (shoulders.some(point => !point)) return { body: null, missing, missingEyes };
  const width = Math.hypot(shoulders[0].x - shoulders[1].x, shoulders[0].y - shoulders[1].y);
  if (width < 12) return { body: null, missing: SIDE_SHOULDERS, missingEyes };
  const center = (shoulders[0].x + shoulders[1].x) / 2;
  return { missing, missingEyes, body: {
    shoulders, elbows, width,
    points: wrists.map((wrist, i) => wrist ? {
      x: (center - wrist.x) / width,
      y: (wrist.y - shoulders[i].y) / width
    } : raisedElbows[i] ? { inferred: true } : null)
  } };
}

export class PinballGestures {
  constructor() {
    this.clear();
  }

  // Track each wrist independently for its flipper height and upward fan input.
  sample(body, time) {
    if (!body) return this.clear();
    const air = { left: 0, right: 0 };
    for (const [i, point] of body.points.entries()) {
      const hand = this.hands[i];
      if (!point) {
        if (hand.missed) hand.lift = 0;
        hand.missed = true;
        hand.previous = null;
        continue;
      }
      hand.missed = false;
      // An offscreen raised wrist holds its flipper up without fabricating a fan stroke.
      if (point.inferred) {
        hand.previous = null;
        hand.lift = 1;
        continue;
      }
      // Only fresh upward wrist travel charges the fans. Holds and downward resets add nothing.
      const previous = hand.previous;
      if (previous) {
        const dt = time - previous.time;
        const up = Math.min(1.2, Math.max(-0.25, previous.y)) - Math.min(1.2, Math.max(-0.25, point.y));
        if (dt > 0 && dt <= 120 && up * 1000 / dt >= 0.85 && up >= Math.abs(point.x - previous.x) * 0.85) {
          air[SIDES[i]] = up;
        }
      }
      hand.previous = { ...point, time };

      // Hold both ends steady and map the intervening wrist travel to the full flipper arc.
      const travel = Math.max(0, Math.min(1, (REST - point.y) / (REST - FULL_UP)));
      hand.lift = travel * travel * (3 - 2 * travel);
    }
    return { left: this.hands[0].lift, right: this.hands[1].lift, air };
  }

  clear() {
    this.hands = SIDES.map(freshHand);
    return { left: 0, right: 0, air: { left: 0, right: 0 } };
  }
}

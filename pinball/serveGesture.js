const DOWN = .18;
const UP = .77;
const MAX_RISE_MS = 650;
const MAX_SKEW_MS = 260;
const SIDES = ['left', 'right'];

export class ServeGesture {
  constructor() { this.reset(); }

  reset() {
    this.armed = false;
    this.hands = SIDES.map(() => ({ leftBottom: null, reachedTop: null }));
  }

  // Arm only when both claws are down. Compare the two rise times and threshold crossings.
  sample(input, time) {
    if (SIDES.every(side => input[side] <= DOWN)) {
      this.reset();
      this.armed = true;
      return null;
    }
    if (!this.armed) return null;
    for (const [i, side] of SIDES.entries()) {
      const hand = this.hands[i];
      if (input[side] <= DOWN && hand.leftBottom !== null) {
        this.reset();
        return null;
      }
      if (input[side] > DOWN) hand.leftBottom ??= time;
      if (input[side] >= UP) hand.reachedTop ??= time;
      if ((hand.reachedTop === null && time - (hand.leftBottom ?? time) > MAX_RISE_MS) ||
          (hand.reachedTop !== null && hand.reachedTop - hand.leftBottom > MAX_RISE_MS)) {
        this.reset();
        return null;
      }
    }
    const [left, right] = this.hands;
    const firstTop = Math.min(left.reachedTop ?? time, right.reachedTop ?? time);
    const skew = time - firstTop;
    if (skew > MAX_SKEW_MS) {
      this.reset();
      return null;
    }
    if (!SIDES.every((side, i) => this.hands[i].reachedTop !== null && input[side] >= UP)) return null;
    const averageRise = (left.reachedTop - left.leftBottom + right.reachedTop - right.leftBottom) / 2;
    const speed = 1 - Math.min(1, averageRise / MAX_RISE_MS);
    const power = speed * .75 + (1 - skew / MAX_SKEW_MS) * .25;
    this.reset();
    return power;
  }

  needsLift(index) {
    return !this.armed || this.hands[index].reachedTop === null;
  }
}

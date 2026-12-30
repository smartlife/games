// Fully insensitive zone around neutral for combined hand and torso steering.
export const STEERING_DEADZONE = 0.03;
// Combined hand/torso tilt required for full steering; shorter travel keeps the same turn radius.
export const STEERING_MAX_ANGLE = 50 / 180 * Math.PI;
// Minimum time for normalized steering to travel from neutral to either lock.
export const STEERING_CENTER_TO_LOCK_SECONDS = 0.3;

// In a mirrored view the player's right hand moving down turns the wheel clockwise.
export function lineTilt(left, right) {
  return Math.atan2(right.y - left.y, Math.max(Math.abs(right.x - left.x), Number.EPSILON));
}

// Both games add the player's lean to the wrist angle before applying the same lock and dead zone.
export function wheelInput(tilt) {
  const angle = Math.max(-STEERING_MAX_ANGLE, Math.min(STEERING_MAX_ANGLE, tilt));
  const value = angle / STEERING_MAX_ANGLE;
  const excess = Math.abs(value) - STEERING_DEADZONE;
  return { angle, steering: excess <= 0 ? 0 : Math.sign(value) * excess / (1 - STEERING_DEADZONE) };
}

// Linear rate limit after gesture decoding: 0.3 s center-to-lock, 0.6 s lock-to-lock.
export class SteeringSlew {
  constructor() { this.value = 0; }

  update(target, dt) {
    const desired = Number.isFinite(target) ? Math.max(-1, Math.min(1, target)) : 0;
    const step = Number.isFinite(dt) && dt > 0 ? dt / STEERING_CENTER_TO_LOCK_SECONDS : 0;
    this.value += Math.max(-step, Math.min(step, desired - this.value));
    return this.value;
  }
}

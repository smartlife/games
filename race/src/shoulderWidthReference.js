import { BRAKE_SHOULDER_WIDTH_HALF_LIFE } from './config.js';

/** Capture larger widths immediately; halve excess over a smaller width per second. */
export class ShoulderWidthReference {
  constructor() {
    this.width = null;
    this.lastSampleTime = null;
  }

  update(width, dt, sampleTime = null) {
    if (!Number.isFinite(width) || width <= Number.EPSILON) {
      this.width = null;
      this.lastSampleTime = null;
      return null;
    }
    let elapsed = Number.isFinite(dt) && dt > 0 ? dt : 0;
    if (Number.isFinite(sampleTime) && this.lastSampleTime !== null) {
      elapsed = sampleTime - this.lastSampleTime;
      if (elapsed < 0) this.width = null;
    }
    this.lastSampleTime = Number.isFinite(sampleTime) ? sampleTime : null;
    if (this.width === null || width >= this.width) this.width = width;
    else if (Number.isFinite(elapsed) && elapsed > 0) {
      this.width = width + (this.width - width) * 2 ** (-elapsed / BRAKE_SHOULDER_WIDTH_HALF_LIFE);
    }
    return this.width;
  }
}

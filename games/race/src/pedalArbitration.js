/**
 * Running and braking are exclusive. A one-second knee-pedal peak suppresses
 * weaker wrist braking; a positive brake at least as strong wins outright.
 * The peak never becomes throttle itself. All values are normalized to 0–1.
 */
export class PedalArbitration {
  constructor() {
    this.time = null;
    this.samples = [];
  }

  update(acceleration, brake, dt, sampleTime = null) {
    const bounded = value => Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;
    const knee = bounded(acceleration), wrist = bounded(brake);
    const time = Number.isFinite(sampleTime) ? sampleTime
      : (this.time ?? 0) + (Number.isFinite(dt) && dt > 0 ? dt : 0);
    if (this.time !== null && time < this.time) this.samples = [];
    this.time = time;
    this.samples = this.samples.filter(sample => time - sample.time <= 1);
    if (knee > 0) {
      const last = this.samples.at(-1);
      if (last?.time === time) last.value = Math.max(last.value, knee);
      else this.samples.push({ time, value: knee });
    }
    const recentAccelerationPeak = this.samples.reduce((peak, sample) => Math.max(peak, sample.value), 0);
    const brakeWins = wrist > 0 && wrist >= recentAccelerationPeak;
    return {
      acceleration: brakeWins ? 0 : knee,
      brake: brakeWins ? wrist : 0,
      recentAccelerationPeak,
      accelIndicator: brakeWins ? -wrist : knee
    };
  }
}

const STALE_AFTER = 300;
const RECOVERY_MS = 1000;

// Debounce a one-frame dropout and wait for stable live tracking before resuming.
export class TrackingGate {
  constructor() {
    this.lastSample = -Infinity;
    this.stableSince = null;
    this.missed = 0;
  }

  observe(time, valid) {
    const wasReady = this.progress(time) === 1;
    if (time - this.lastSample >= STALE_AFTER) {
      this.stableSince = null;
      this.missed = 0;
    }
    this.lastSample = time;

    if (!valid) {
      if (wasReady && this.missed++ === 0) return 'hold';
      this.stableSince = null;
      if (wasReady) return 'lost';
      return 'recovering';
    }
    this.missed = 0;
    this.stableSince ??= time;
    return this.progress(time) === 1 ? 'ready' : 'recovering';
  }

  progress(time) {
    if (this.stableSince === null || time - this.lastSample >= STALE_AFTER) return 0;
    return Math.min(1, Math.max(0, (this.lastSample - this.stableSince) / RECOVERY_MS));
  }
}

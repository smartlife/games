// Ignore one missing inference even on slow devices. At high inference rates
// several samples can represent a single camera frame. Never invent poses.
export function createTrackingGrace(ms = 90) {
  let first = null;
  return {
    reset() { first = null; },
    lost(now) {
      first ??= now;
      return now - first >= ms;
    }
  };
}

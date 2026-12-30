const MAX_GAP_MS = 120;
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));

// Track each landmark independently in video coordinates normalized by
// the shorter frame dimension. Rejected samples never update its history.
export function createLandmarkMotion() {
  const histories = new Map();

  function accepts(point, time, scale) {
    if (point.score > 0.5) return true;
    const [last, previous, older] = histories.get(point.name) ?? [];
    const gap = last ? time - last.time : Infinity;
    if (gap <= 0 || gap > MAX_GAP_MS) return false;

    const elapsed = previous ? Math.max(8, last.time - previous.time) : 1;
    const vx = previous ? (last.x - previous.x) / elapsed : 0;
    const vy = previous ? (last.y - previous.y) / elapsed : 0;
    const speed = Math.hypot(vx, vy);
    const oldElapsed = older ? Math.max(8, previous.time - older.time) : 1;
    const oldVx = older ? (previous.x - older.x) / oldElapsed : vx;
    const oldVy = older ? (previous.y - older.y) / oldElapsed : vy;
    const acceleration = Math.hypot(vx - oldVx, vy - oldVy);
    const recentSpeed = Math.max(speed, Math.hypot(oldVx, oldVy));
    const dx = vx * gap;
    const dy = vy * gap;
    const x = point.x - last.x;
    const y = point.y - last.y;
    const travelSquared = dx * dx + dy * dy;
    const along = travelSquared ? clamp((x * dx + y * dy) / travelSquared, 0, 1) : 0;
    const distance = Math.hypot(x - along * dx, y - along * dy);
    const radius = scale * 0.09 + Math.min(scale * 0.11, speed * 30 + acceleration * 18);
    // The motion discount is independent of the wider search radius.
    const discount = Math.min(0.20, recentSpeed * 125 / scale);
    const threshold = clamp(0.24 + 0.14 * distance / radius - discount, 0.10, 0.50);
    return distance <= radius && point.score >= threshold;
  }

  return {
    reset() { histories.clear(); },
    filter(points, time, frameSize) {
      const scale = frameSize || 480;
      return points.filter(point => {
        const history = histories.get(point.name);
        if (history && time - history[0].time > MAX_GAP_MS) histories.delete(point.name);
        if (!accepts(point, time, scale)) return false;
        const recent = histories.get(point.name) ?? [];
        histories.set(point.name, [{ x: point.x, y: point.y, time }, ...recent.slice(0, 2)]);
        return true;
      });
    }
  };
}

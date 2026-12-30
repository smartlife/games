export const BASE_CONFIDENCE = .30;
const MIN_CONFIDENCE = .16;
const MAX_GAP = 180;
const POINTS = ['left_eye', 'right_eye', 'left_shoulder', 'right_shoulder',
  'left_elbow', 'right_elbow', 'left_wrist', 'right_wrist'];

export class PoseContinuity {
  constructor() {
    this.history = new Map();
    this.shoulderWidth = 0;
  }

  // The softer threshold applies only near the last accepted point or its bounded prediction.
  sample(pose, time, bounds) {
    const raw = new Map(pose?.keypoints?.map(point => [point.name, point]));
    const keypoints = [];
    const diagnostics = [];
    const scale = this.shoulderWidth || bounds.width * .22;
    for (const name of POINTS) {
      const point = raw.get(name);
      const history = this.history.get(name) ?? [];
      const previous = history.at(-1);
      const earlier = history.at(-2);
      const gap = previous ? time - previous.time : Infinity;
      const finite = point && Number.isFinite(point.x) && Number.isFinite(point.y);
      const inFrame = finite && point.x >= bounds.left && point.x <= bounds.right &&
        point.y >= bounds.top && point.y <= bounds.bottom;
      const score = Number.isFinite(point?.score) ? point.score : 0;
      let threshold = BASE_CONFIDENCE;
      let jumped = false;
      if (inFrame && gap >= 0 && gap <= MAX_GAP && score < BASE_CONFIDENCE) {
        let predictedX = previous.x;
        let predictedY = previous.y;
        const dt = earlier ? previous.time - earlier.time : 0;
        if (dt > 0 && dt <= MAX_GAP) {
          const dx = (previous.x - earlier.x) * Math.min(2, gap / dt);
          const dy = (previous.y - earlier.y) * Math.min(2, gap / dt);
          const fraction = Math.min(1, scale * .32 / (Math.hypot(dx, dy) || 1));
          predictedX += dx * fraction;
          predictedY += dy * fraction;
        }
        const distance = Math.min(Math.hypot(point.x - previous.x, point.y - previous.y),
          Math.hypot(point.x - predictedX, point.y - predictedY));
        const radius = scale * (previous.score < .4 ? .23 : .18);
        jumped = distance >= radius;
        if (!jumped) threshold = MIN_CONFIDENCE + (BASE_CONFIDENCE - MIN_CONFIDENCE) * distance / radius;
      }
      const accepted = Boolean(inFrame && score >= threshold);
      if (accepted) {
        keypoints.push(point);
        this.history.set(name, [previous, { ...point, time }].filter(Boolean));
      }
      diagnostics.push({ name, point: finite ? point : previous, score, threshold, accepted,
        reason: !finite ? 'missing' : !inFrame ? 'offscreen' : jumped ? 'jump' : 'confidence' });
    }
    const left = keypoints.find(point => point.name === 'left_shoulder');
    const right = keypoints.find(point => point.name === 'right_shoulder');
    if (left && right) this.shoulderWidth = Math.max(12, Math.hypot(left.x - right.x, left.y - right.y));
    return { keypoints, diagnostics };
  }
}

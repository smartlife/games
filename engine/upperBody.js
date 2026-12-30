const CONFIDENCE = 0.3;
const SIDES = ['left', 'right'];
export const CONTROL_POINTS = SIDES.flatMap(side => ['shoulder', 'wrist'].map(part => side + '_' + part));
const SIDE_SHOULDERS = SIDES.map(side => side + '_shoulder');
// Express wrist height relative to the shoulders so the trigger scales with camera distance.
export function readBody(pose, fallbackReference, confidence = CONFIDENCE) {
  const points = new Map(pose?.keypoints?.map(point => [point.name, point]));
  const get = name => {
    const point = points.get(name);
    return point?.score >= confidence ? point : null;
  };
  const shoulders = SIDES.map(side => get(side + '_shoulder'));
  const wrists = SIDES.map(side => get(side + '_wrist'));
  const elbows = SIDES.map(side => get(side + '_elbow'));
  const missing = CONTROL_POINTS.filter(name => !get(name));
  // Games can opt into reusing the last usable torso frame during occlusion.
  const width = shoulders.every(Boolean)
    ? Math.hypot(shoulders[0].x - shoulders[1].x, shoulders[0].y - shoulders[1].y) : 0;
  const reference = width >= 12 ? {
    width,
    center: (shoulders[0].x + shoulders[1].x) / 2,
    shoulders
  } : fallbackReference;
  if (!reference) {
    return { body: null, missing: shoulders.every(Boolean) ? SIDE_SHOULDERS : missing };
  }
  return { missing, body: {
    wrists,
    reference,
    elbowDirections: elbows.map((elbow, i) => {
      const shoulder = shoulders[i] ?? reference.shoulders[i];
      return elbow && { x: (shoulder.x - elbow.x) / reference.width, y: (elbow.y - shoulder.y) / reference.width };
    }),
    points: wrists.map((wrist, i) => wrist && ({
      x: (reference.center - wrist.x) / reference.width,
      y: (wrist.y - reference.shoulders[i].y) / reference.width
    }))
  } };
}

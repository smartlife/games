// Scene coordinates are fractions of its width (height = 2/3 of the width).
// Both walls use the same cosine profile, mirrored about x = 0.5. Drawing and
// wheel placement share this curve, including its horizontal rim and floor.
export function pitEscapeSurface(x) {
  const u = (Math.abs(x - 0.5) - 0.12) / 0.24;
  if (u <= 0) return { y: 0.52, slope: 0 };
  if (u >= 1) return { y: 0.20, slope: 0 };
  return {
    y: 0.52 - 0.16 * (1 - Math.cos(Math.PI * u)),
    slope: -Math.sign(x - 0.5) * 0.16 * Math.PI / 0.24 * Math.sin(Math.PI * u)
  };
}

// Measured wheel centers and tire radius in the original 1774 × 887 sprite.
export const PIT_CAR_SPRITE = Object.freeze({ width: 1774, rearX: 390,
  frontX: 1420, axleY: 595, radius: 145, sceneWidth: 0.25 });

function wheelAt(contactX, radius) {
  const { y, slope } = pitEscapeSurface(contactX);
  const normalLength = Math.hypot(1, slope);
  return { x: contactX + radius * slope / normalLength,
    y: y - radius / normalLength, contactX };
}

// Offset each tire center along the surface normal, then solve the front
// contact so the distance between axles stays exactly equal to the wheelbase.
// This keeps both tires tangent during the climb without stretching the car
// or switching abruptly between fixed body angles. Progress follows knee effort.
export function pitEscapeCarPose(progress) {
  const sprite = PIT_CAR_SPRITE;
  const scale = sprite.sceneWidth / sprite.width;
  const radius = sprite.radius * scale;
  const wheelbase = (sprite.frontX - sprite.rearX) * scale;
  const rear = wheelAt(0.40 + Math.max(0, Math.min(1, progress)) * 0.52, radius);
  let lo = rear.contactX, hi = rear.contactX + wheelbase + 2 * radius;
  for (let i = 0; i < 48; i++) {
    const mid = (lo + hi) / 2;
    const front = wheelAt(mid, radius);
    if (Math.hypot(front.x - rear.x, front.y - rear.y) < wheelbase) lo = mid;
    else hi = mid;
  }
  const front = wheelAt((lo + hi) / 2, radius);
  return { rear, front, radius, scale,
    angle: Math.atan2(front.y - rear.y, front.x - rear.x) };
}

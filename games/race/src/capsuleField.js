// Vertical capsule: length includes the two semicircular ends.
export function capsuleGeometry(shape) {
  return { radius: shape.width / 2, halfLength: (shape.length - shape.width) / 2 };
}

export function capsuleDistance(point, halfLength) {
  return Math.hypot(point.x, point.y - Math.max(-halfLength, Math.min(halfLength, point.y)));
}

// Sample uniformly along the perimeter at an inward offset from the field rim.
export function capsuleRimPoint(shape, inset, random) {
  const { radius, halfLength } = capsuleGeometry(shape);
  const r = radius - inset, straight = 2 * halfLength;
  let along = random() * (2 * straight + 2 * Math.PI * r);
  if (along < straight) return { x: r, y: -halfLength + along };
  along -= straight;
  if (along < Math.PI * r) {
    const angle = along / r;
    return { x: r * Math.cos(angle), y: halfLength + r * Math.sin(angle) };
  }
  along -= Math.PI * r;
  if (along < straight) return { x: -r, y: halfLength - along };
  const angle = (along - straight) / r + Math.PI;
  return { x: r * Math.cos(angle), y: -halfLength + r * Math.sin(angle) };
}

// The reversed inner path creates a band under Canvas's nonzero fill rule.
export function traceCapsule(path, shape, inset = 0, reverse = false) {
  const { radius, halfLength } = capsuleGeometry(shape);
  const r = radius - inset;
  path.moveTo(r, -halfLength);
  if (reverse) {
    path.arc(0, -halfLength, r, 0, -Math.PI, true);
    path.lineTo(-r, halfLength);
    path.arc(0, halfLength, r, Math.PI, 0, true);
  } else {
    path.lineTo(r, halfLength);
    path.arc(0, halfLength, r, 0, Math.PI);
    path.lineTo(-r, -halfLength);
    path.arc(0, -halfLength, r, Math.PI, 2 * Math.PI);
  }
  path.closePath();
}

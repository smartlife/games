// Shared transparent PNG is loaded once; vector artwork below covers loading/errors.
let wheelImage = null;
export function getSteeringWheelImage() {
  if (!wheelImage && typeof Image !== 'undefined') {
    wheelImage = new Image();
    wheelImage.src = new URL('./assets/sport-steering-wheel.png', import.meta.url).href;
  }
  return wheelImage;
}
getSteeringWheelImage();

// Shared wheel artwork and steering mapping for the instrument and camera overlay.
export function drawSteeringWheel(ctx, { cx, cy, radius, steering = 0, active = false }) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(steering * 110 * Math.PI / 180);
    const texture = getSteeringWheelImage();
    if (texture?.complete && texture.naturalWidth > 0) {
      // The PNG's rim centerline is about 84% of its square half-width.
      const halfSize = radius * 0.95 / 0.84;
      ctx.drawImage(texture, -halfSize, -halfSize, halfSize * 2, halfSize * 2);
      ctx.restore();
      return;
    }
    // Every dimension is proportional to radius, including the thick leather
    // section, molded thumb grips, stitching and index. The open center stays clear.
    const gradient = (stops) => {
      const paint = ctx.createLinearGradient(-radius, -radius, radius, radius);
      stops.forEach(([offset, color]) => paint.addColorStop(offset, color));
      return paint;
    };
    const ring = (width, color, start = 0, end = Math.PI * 2, r = 0.95) => {
      ctx.lineWidth = radius * width; ctx.strokeStyle = color;
      ctx.beginPath(); ctx.arc(0, 0, radius * r, start, end); ctx.stroke();
    };
    ctx.lineCap = 'round';
    ring(0.25, '#030507');
    ring(0.215, gradient([[0, '#74808c'], [0.18, '#333d48'], [0.47, '#10151c'], [0.78, '#303a45'], [1, '#080c11']]));
    ring(0.13, gradient([[0, '#46515e'], [0.25, '#1e2731'], [0.65, '#11171e'], [1, '#37414d']]));
    // Molded inner grips at nine and three o'clock.
    for (const side of [0, Math.PI]) {
      ring(0.14, '#05090e', side - 0.30, side + 0.30, 0.845);
      ring(0.075, gradient([[0, '#596470'], [0.35, '#242e39'], [1, '#0b1016']]), side - 0.25, side + 0.25, 0.85);
    }
    ring(0.012, 'rgba(221,235,247,0.5)', Math.PI * 1.10, Math.PI * 1.83, 1.045);
    ring(0.012, '#030609', 0, Math.PI * 2, 0.845);
    // Short alternating leather grain and double rows of stitching rotate with the rim.
    ctx.lineCap = 'butt';
    for (let i = 0; i < 96; i++) {
      const angle = i * Math.PI * 2 / 96;
      ring(0.035, i % 2 ? '#303b46' : '#10151b', angle, angle + 0.009, 0.96);
      ring(0.009, '#7d8993', angle, angle + 0.020, 0.88);
      ring(0.006, '#424f5a', angle + 0.007, angle + 0.026, 1.015);
    }
    ring(0.23, '#05080d', -Math.PI / 2 - 0.09, -Math.PI / 2 + 0.09);
    ring(0.18, active ? '#ffad00' : '#8c959e', -Math.PI / 2 - 0.065, -Math.PI / 2 + 0.065);
    ring(0.035, active ? '#ffe4a0' : '#c9d0d6', -Math.PI / 2 - 0.060, -Math.PI / 2 + 0.060, 1.01);
    ctx.restore();
}

// The displayed wheel follows steering input in both forward and reverse.
export function wheelSteering(controlState = {}) {
  return Number.isFinite(controlState.steering)
    ? Math.max(-1, Math.min(1, controlState.steering)) : 0;
}

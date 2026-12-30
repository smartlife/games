// Load the image-generated transparent artwork once, ahead of the first brake.
let brakeLightImage = null;
export function getBrakeLightImage() {
  if (!brakeLightImage && typeof Image !== 'undefined') {
    brakeLightImage = new Image();
    brakeLightImage.src = new URL('./assets/rear-brake-lights.png', import.meta.url).href;
  }
  return brakeLightImage;
}
getBrakeLightImage();

// The PNG contains two independent rounded rectangular lamps. Sample each
// lamp separately, preserving its proportions and leaving the center empty.
const SOURCE = { width: 2172, y: 128, height: 472, endWidth: 600 };

// Camera stop signals exist only while valid wrists report positive raw braking.
// Releasing the brake or losing either wrist removes the entire image immediately;
// there is no idle housing, dim state, fade-out, or vector fallback.
export function drawWristBrakeLights(ctx, left, right, brake, height, maxRimRadius = null, viewportWidth = null) {
  const distance = left && right ? Math.hypot(right.x - left.x, right.y - left.y) : 0;
  if (!(distance > 0) || !Number.isFinite(distance) || !Number.isFinite(brake) || brake <= 0) return;
  const width = viewportWidth ?? ctx.canvas?.width;
  if (!(height > 0) || !(width > 0)) return;
  const image = getBrakeLightImage();
  if (!image?.complete || !(image.naturalWidth > 0)) return;
  const margin = Math.min(width * 0.025, height * 0.025);
  const top = height * 0.03;
  const span = width - 2 * margin;
  const lampHeight = Math.min(height * 0.11, span * 0.16);
  const endWidth = lampHeight * SOURCE.endWidth / SOURCE.height;
  ctx.save();
  ctx.globalAlpha *= 0.6 + 0.4 * Math.sqrt(Math.min(1, brake));
  ctx.drawImage(image, 0, SOURCE.y, SOURCE.endWidth, SOURCE.height,
    margin, top, endWidth, lampHeight);
  ctx.drawImage(image, SOURCE.width - SOURCE.endWidth, SOURCE.y, SOURCE.endWidth, SOURCE.height,
    margin + span - endWidth, top, endWidth, lampHeight);
  ctx.restore();
}

import { tracePlayerOutline } from '../../../engine/framing.js';
import { drawWristBrakeLights } from './wristBrakeLights.js';
import { drawSteeringWheel, wheelSteering } from './steeringWheel.js';
import { KEYPOINT_RADIUS_FRACTION, BRAKE_ONSET_SPAN_MULTIPLIER } from './config.js';

export const CONTROL_KEYPOINT_NAMES = [
  'left_shoulder', 'right_shoulder', 'left_hip', 'right_hip',
  'left_wrist', 'right_wrist', 'left_knee', 'right_knee'
];

export function hasAllControlPoints(hands) {
  return CONTROL_KEYPOINT_NAMES.every(name => Boolean(hands?.controlPoints?.[name]));
}

// A front-facing person's anatomical left appears screen-left after mirroring. Each path
// follows the existing guide's outer contour around the relevant body region.
export const MISSING_POINT_CONTOURS = Object.fromEntries(['left', 'right'].flatMap(side => {
  const sign = side === 'left' ? -1 : 1;
  const regions = {
    shoulder: [[0.07, 0.22], [0.17, 0.24], [0.21, 0.36]],
    wrist: [[0.25, 0.49], [0.28, 0.58], [0.22, 0.61], [0.18, 0.52]],
    hip: [[0.12, 0.48], [0.12, 0.60], [0.135, 0.74]],
    knee: [[0.135, 0.74], [0.15, 0.89], [0.158, 0.97]]
  };
  return Object.entries(regions).map(([region, points]) =>
    [`${side}_${region}`, points.map(([x, y]) => [sign * x, y])]);
}));

// Shared startup/recovery rendering: no landmark dots; a wrist-centered wheel and a
// translucent framing guide, smoothed with a 0.3 second time constant.
export default class CameraFeedback {
  constructor() {
    this.silhouetteOpacity = 0;
    this.promptTime = null;
    this.missingOpacity = Object.fromEntries(CONTROL_KEYPOINT_NAMES.map(name => [name, 0]));
  }

  draw(canvas, hands, now, wheelState = {}) {
    const ctx = canvas.getContext('2d');
    const w = canvas.width, h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    const missing = !hasAllControlPoints(hands);
    // Frame-rate independent exponential smoothing, with a 0.3 second time
    // constant in both directions. Existing fill/stroke alpha keeps it translucent.
    const dt = this.promptTime === null ? 0 : Math.max(0, (now - this.promptTime) / 1000);
    this.promptTime = now;
    const smoothing = -Math.expm1(-dt / 0.3);
    for (const name of CONTROL_KEYPOINT_NAMES) {
      const target = hands?.controlPoints?.[name] ? 0 : 1;
      this.missingOpacity[name] += (target - this.missingOpacity[name]) * smoothing;
    }
    this.silhouetteOpacity += ((missing ? 1 : 0) - this.silhouetteOpacity) * -Math.expm1(-dt / 0.3);
    if (this.silhouetteOpacity > 0) {
      // Leave headroom below the top light bar; the guide still ends at the
      // shins. Missing-region contours use this same transform for alignment.
      ctx.save();
      ctx.globalAlpha = this.silhouetteOpacity;
      ctx.translate(w / 2, h * 0.07);
      const unit = Math.min(h, w / 0.7);
      ctx.scale(unit * 0.92, h * 0.86);
      ctx.fillStyle = 'rgba(170, 224, 255, 0.12)';
      ctx.strokeStyle = 'rgba(210, 242, 255, 0.55)';
      ctx.lineWidth = 0.006;
      tracePlayerOutline(ctx);
      ctx.fill(); ctx.stroke();
      // Each missing region fades independently, so intermittent recognition
      // cannot flash a limb highlight on and off between camera samples.
      ctx.strokeStyle = '#ffbe5c';
      ctx.lineWidth = 0.016;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.shadowColor = '#ffab45';
      ctx.shadowBlur = 12;
      for (const name of CONTROL_KEYPOINT_NAMES) {
        const opacity = this.missingOpacity[name];
        if (opacity <= 0) continue;
        ctx.globalAlpha = opacity * 0.85;
        ctx.beginPath();
        MISSING_POINT_CONTOURS[name].forEach(([x, y], i) => {
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.stroke();
      }
      ctx.restore();
    }
    // Keep the wheel; the upper PNG stop signals appear only during braking.
    // No landmark dots are displayed.
    drawControlPoints(canvas, hands?.controlPoints, { metrics: hands?.metrics, ...wheelState, showPoints: false });

  }
}

// Draw only the existing control landmarks as glossy black spheres with white
// rims, plus the shared wrist-centered wheel. No body connections or torso fill.
export function drawControlPoints(canvas, points, { metrics = {}, controlState = metrics, showPoints = true } = {}) {
  const ctx = canvas.getContext('2d');
  ctx.save();
  const left = points?.left_wrist, right = points?.right_wrist;
  const shoulderLeft = points?.left_shoulder, shoulderRight = points?.right_shoulder;
  const observedSpan = shoulderLeft && shoulderRight
    ? Math.hypot(shoulderRight.x - shoulderLeft.x, shoulderRight.y - shoulderLeft.y) : null;
  const referenceSpan = Number.isFinite(metrics?.brakeShoulderWidth) && metrics.brakeShoulderWidth > 0
    ? metrics.brakeShoulderWidth * canvas.height : observedSpan;
  const maxRimRadius = referenceSpan > 0 ? referenceSpan * 0.6 * BRAKE_ONSET_SPAN_MULTIPLIER : null;
  if (left && right) {
    const distance = Math.hypot(right.x - left.x, right.y - left.y);
    if (distance > 0) drawSteeringWheel(ctx, {
      cx: (left.x + right.x) / 2, cy: (left.y + right.y) / 2,
      // The shared artwork's rim centerline is at 0.95 of its layout radius.
      radius: Math.min(distance / 2, maxRimRadius ?? distance / 2) / 0.95,
      steering: wheelSteering(controlState),
      active: Boolean(metrics?.steeringKnown && Number.isFinite(metrics.steering))
    });
  }
  drawWristBrakeLights(ctx, left, right, metrics?.rawBrake ?? metrics?.brake, canvas.height, maxRimRadius, canvas.width);
  for (const name of showPoints ? CONTROL_KEYPOINT_NAMES : []) {
    const point = points?.[name];
    if (!point) continue;
    const radius = canvas.height * KEYPOINT_RADIUS_FRACTION;
    const gloss = ctx.createRadialGradient(
      point.x - radius * 0.32, point.y - radius * 0.38, radius * 0.04,
      point.x, point.y, radius);
    gloss.addColorStop(0, '#78818b');
    gloss.addColorStop(0.28, '#343b44');
    gloss.addColorStop(0.65, '#10141a');
    gloss.addColorStop(1, '#020304');
    ctx.fillStyle = gloss;
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = Math.max(1.5, radius * 0.18);
    ctx.beginPath();
    ctx.arc(point.x, point.y, radius, 0, Math.PI * 2);
    ctx.fill(); ctx.stroke();
  }
  ctx.restore();
}

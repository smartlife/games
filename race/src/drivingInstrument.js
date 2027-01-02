import { drawSteeringWheel, wheelSteering } from './steeringWheel.js';
import { speedometerLayout } from './hudLayout.js';
import { KneeExhaustMotion, drawKneeExhaust } from './kneeExhaust.js';
// Visual scale is independent of the physics cap; 100 km/h sits at twelve o'clock.
export const SPEEDOMETER_MAX_KMH = 200;

const SPEED_READOUT_INTERVAL_MS = 500;

// One renderer is used in gameplay, warmup and results. Outside gameplay,
// speed is hidden while effort and steering continue to follow live pose input.
export default class DrivingInstrument {
  setState(canvas, ctx, { run = null, controlState = {}, poseMetrics = null } = {}) {
    this.canvas = canvas;
    this.ctx = ctx;
    this.run = run || { speed: 0, travelDirection: 1, reverseCharge: 0 };
    this.controlState = controlState;
    this.poseMetrics = poseMetrics;
    return this;
  }

  // All screens enter here: one layout, pipe animation, wheel and dial renderer.
  // Screens supply state and speed visibility only; overlay sizing/clearing below
  // is a surface concern and never changes the instrument artwork.
  render(canvas, ctx, state, now = performance.now(), showSpeed = true) {
    this.setState(canvas, ctx, state).drawSpeedIndicator(now, showSpeed);
  }

  // Screen-sized HUD canvases are independent of camera resolution and contain-fit.
  drawOnOverlay(canvas, state, now, showSpeed = false) {
    if (!canvas) return;
    const width = Math.max(1, Math.round(canvas.clientWidth || canvas.width));
    const height = Math.max(1, Math.round(canvas.clientHeight || canvas.height));
    if (canvas.width !== width) canvas.width = width;
    if (canvas.height !== height) canvas.height = height;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, width, height);
    this.render(canvas, ctx, state, now, showSpeed);
  }

  speedometerLayout() { return speedometerLayout(this.canvas.width, this.canvas.height); }
  get carSpeed() { return this.run?.speed || 0; }
  get displayedAccelIndicator() {
    const effort = this.controlState.accelIndicator ?? 0;
    return this.run?.pit ? Math.max(0, effort) : effort;
  }

  drawSteeringIndicator() {
    const { ctx } = this;
    const { cx, cy, radius } = this.speedometerLayout();
    const active = this.poseMetrics?.steeringKnown && Number.isFinite(this.poseMetrics.steering);
    const steering = wheelSteering(this.controlState);
    drawSteeringWheel(ctx, { cx, cy, radius, steering, active });
  }

  drawAccelerationIndicator() {
    const { ctx } = this;
    const { cx, cy, radius } = this.speedometerLayout();
    const value = Number.isFinite(this.displayedAccelIndicator)
      ? Math.max(-1, Math.min(1, this.displayedAccelIndicator)) : 0;
    const count = 12, step = Math.PI / 2 / count, gap = step * 0.20;
    ctx.save(); ctx.translate(cx, cy);
    // Each tapered segment grows outward. Neutral is at six o'clock;
    // positive player effort climbs right, negative effort climbs left.
    const sector = (start, end, inner = 0.68, outer = 0.85) => {
      ctx.beginPath();
      ctx.arc(0, 0, radius * outer, start, end);
      ctx.arc(0, 0, radius * inner, end, start, true);
      ctx.closePath();
    };
    for (const side of [-1, 1]) {
      for (let i = 0; i < count; i++) {
        const start = side === 1 ? Math.PI / 2 - (i + 1) * step + gap / 2
          : Math.PI / 2 + i * step + gap / 2;
        const end = start + step - gap;
        sector(start, end);
        ctx.fillStyle = 'rgba(255, 255, 255, 0.10)'; ctx.fill();
        const amount = Math.max(0, Math.min(1, value * side * count - i));
        if (amount > 0) {
          sector(side === 1 ? end - (end - start) * amount : start,
            side === 1 ? end : start + (end - start) * amount);
          ctx.fillStyle = side === -1 ? '#ff4d57'
            : i < 4 ? '#72e6a2' : i < 8 ? '#f6d65b' : '#d76be8';
          ctx.fill();
        }
      }
    }
    ctx.strokeStyle = '#c1ccd7'; ctx.lineWidth = Math.max(1, radius * 0.015);
    ctx.beginPath(); ctx.moveTo(0, radius * 0.69); ctx.lineTo(0, radius * 0.85); ctx.stroke();
    // Preserve the independent stationary reverse-engagement charge on the brake side.
    const charge = Math.max(0, Math.min(1, this.run?.reverseCharge || 0));
    if (charge > 0) {
      ctx.strokeStyle = '#cea9ff'; ctx.lineWidth = Math.max(2, radius * 0.025);
      ctx.beginPath(); ctx.arc(0, 0, radius * 0.88, Math.PI / 2, Math.PI / 2 + Math.PI / 2 * charge); ctx.stroke();
    }
    ctx.restore();
  }

  drawSpeedIndicator(now = performance.now(), showSpeed = true) {
    const { ctx, run } = this;
    const { cx, cy, radius } = this.speedometerLayout();
    const reverse = run.travelDirection === -1;
    const maximum = SPEEDOMETER_MAX_KMH;
    const speed = Math.max(0, this.carSpeed * 3.6);
    // Hold whole km/h for half a second; the dial pointer still follows live speed.
    // A new run samples immediately instead of inheriting the previous readout.
    if (showSpeed && (this.speedReadoutRun !== run || now - this.speedReadoutAt >= SPEED_READOUT_INTERVAL_MS)) {
      this.speedReadoutRun = run;
      this.speedReadoutAt = now;
      this.speedReadout = Math.round(speed);
    }
    const fraction = Math.min(1, speed / maximum);
    const start = Math.PI, sweep = Math.PI;
    const accent = reverse ? '#d3a6ff' : '#ffffff';
    this.kneeExhaustMotion ||= new KneeExhaustMotion();
    const openings = this.kneeExhaustMotion.update(this.poseMetrics?.kneePulsePower, now);
    drawKneeExhaust(ctx, { cx, cy, radius }, openings);
    ctx.save();
    ctx.translate(cx, cy);
    ctx.fillStyle = 'rgba(10, 18, 25, 0.94)';
    ctx.strokeStyle = reverse ? '#b784f2' : 'rgba(235, 245, 255, 0.65)';
    ctx.lineWidth = 2;
    ctx.beginPath(); ctx.arc(0, 0, radius, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    ctx.restore();
    // Wheel spokes and hub stay behind an opaque instrument face and all readouts.
    this.drawSteeringIndicator();
    ctx.save(); ctx.translate(cx, cy);
    ctx.fillStyle = '#0a1219';
    ctx.beginPath(); ctx.arc(0, 0, radius * 0.90, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = reverse ? '#b784f2' : '#5e7180';
    ctx.lineWidth = Math.max(1, radius * 0.012); ctx.stroke();
    ctx.lineWidth = Math.max(2, radius * 0.05);
    ctx.lineCap = 'round';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
    ctx.beginPath(); ctx.arc(0, 0, radius * 0.83, start, start + sweep); ctx.stroke();
    if (showSpeed && fraction > 0) {
      // One continuous arc with white 0–60, yellow 60–120 and red above
      // 120 km/h. Offset the gradient seam beyond the rounded start cap.
      const speedGradient = ctx.createConicGradient(start - 0.06, 0, 0);
      const offset = 0.06 / (Math.PI * 2);
      const whiteEnd = 60 / maximum / 2 + offset;
      const yellowEnd = 120 / maximum / 2 + offset;
      speedGradient.addColorStop(0, '#ffffff');
      speedGradient.addColorStop(whiteEnd, '#ffffff');
      speedGradient.addColorStop(whiteEnd, '#ffd33d');
      speedGradient.addColorStop(yellowEnd, '#ffd33d');
      speedGradient.addColorStop(yellowEnd, '#ff394c');
      speedGradient.addColorStop(1, '#ff394c');
      ctx.strokeStyle = speedGradient;
      ctx.beginPath(); ctx.arc(0, 0, radius * 0.83, start, start + sweep * fraction); ctx.stroke();
    }
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (let i = 0; i <= 20; i++) {
      const angle = start + sweep * i / 20;
      const major = i % 4 === 0;
      ctx.strokeStyle = major ? '#ffffff' : '#788591';
      ctx.lineWidth = Math.max(1, radius * (major ? 0.012 : 0.006));
      ctx.beginPath();
      ctx.moveTo(Math.cos(angle) * radius * (major ? 0.71 : 0.765), Math.sin(angle) * radius * (major ? 0.71 : 0.765));
      ctx.lineTo(Math.cos(angle) * radius * 0.80, Math.sin(angle) * radius * 0.80);
      ctx.stroke();
    }
    if (showSpeed) {
      // A short pointer stays outside the center speed readout and gear letter.
      const angle = start + sweep * fraction;
      ctx.save(); ctx.rotate(angle); ctx.fillStyle = '#ffffff';
      ctx.shadowColor = 'rgba(255,255,255,0.45)'; ctx.shadowBlur = radius * 0.04;
      ctx.beginPath(); ctx.moveTo(radius * 0.79, 0);
      ctx.lineTo(radius * 0.53, -radius * 0.035);
      ctx.lineTo(radius * 0.53, radius * 0.035); ctx.closePath(); ctx.fill(); ctx.restore();
      if (reverse) {
        ctx.fillStyle = accent;
        ctx.font = `800 ${radius * 0.32}px Inter, sans-serif`;
        ctx.fillText('R', 0, -radius * 0.33);
      }
      ctx.fillStyle = '#fff';
      ctx.font = `700 ${radius * 0.46}px Inter, sans-serif`;
      ctx.fillText(String(this.speedReadout), 0, radius * (reverse ? 0.14 : 0.05));
      ctx.fillStyle = '#c1ccd7'; ctx.font = `500 ${Math.max(8, radius * 0.13)}px Inter, sans-serif`;
      ctx.fillText('km/h', 0, radius * 0.43);
    }
    ctx.restore();
    this.drawAccelerationIndicator();
  }

}

const clamp = value => Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;

// Visual-only slew: full travel takes 200 ms in either direction. Each side
// follows its uncapped live delivery power, capped here at 100%, before braking
// or the combined throttle mean. Missing signals close the caps.
export class KneeExhaustMotion {
  constructor() { this.values = [0, 0]; this.lastTime = null; }
  update(power, now) {
    const dt = this.lastTime === null ? 0 : Math.max(0, now - this.lastTime) / 1000;
    this.lastTime = now;
    this.values = this.values.map((value, i) => {
      const target = clamp(power?.[i === 0 ? 'left' : 'right']);
      return value + Math.max(-dt / 0.2, Math.min(dt / 0.2, target - value));
    });
    return this.values;
  }
}

// Chrome pipes emerge downward from behind the lower left/right of the wheel.
// Their outer-hinged caps open downward through 85 degrees at the bottom mouths.
// Short barrels have deeper elliptical rims and shaded bores facing the viewer.
// All dimensions scale with the instrument radius.
export function drawKneeExhaust(ctx, { cx, cy, radius: r }, openings) {
  for (const [i, side] of [-1, 1].entries()) {
    const x = cx + side * r * 0.65, top = cy + r * 0.65;
    const w = r * 0.31, bottom = cy + r * 1.3;
    ctx.save();
    const chrome = ctx.createLinearGradient(x - w / 2, 0, x + w / 2, 0);
    for (const [at, color] of [[0, '#25323e'], [0.18, '#8c9ba7'], [0.36, '#f7fcff'], [0.5, '#a5b4bf'], [0.7, '#354754'], [0.87, '#dbe7ed'], [1, '#637480']]) chrome.addColorStop(at, color);
    ctx.fillStyle = chrome; ctx.strokeStyle = '#b7c8d4'; ctx.lineWidth = Math.max(1, r * 0.012);
    ctx.beginPath(); ctx.roundRect(x - w / 2, top, w, bottom - top, r * 0.045); ctx.fill(); ctx.stroke();
    // A deeper elliptical lip foreshortens the mouth toward the viewer.
    // Draw the collar first so it cannot cover the shaded inner bore.
    ctx.fillStyle = chrome;
    ctx.beginPath(); ctx.roundRect(x - w * 0.57, bottom - r * 0.12, w * 1.14, r * 0.07, r * 0.018); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(x, bottom, w * 0.55, r * 0.095, 0, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    const bore = ctx.createLinearGradient(0, bottom - r * 0.08, 0, bottom + r * 0.08);
    bore.addColorStop(0, '#02060a');
    bore.addColorStop(0.5, '#101c27');
    bore.addColorStop(1, '#526978');
    ctx.fillStyle = bore;
    ctx.beginPath(); ctx.ellipse(x, bottom, w * 0.43, r * 0.069, 0, 0, Math.PI * 2); ctx.fill();
    // Bright near edge and dark rear wall make the metal lip visibly thick.
    ctx.strokeStyle = '#e6f2fa'; ctx.lineWidth = Math.max(1, r * 0.014);
    ctx.beginPath(); ctx.ellipse(x, bottom, w * 0.51, r * 0.087, 0, 0, Math.PI); ctx.stroke();
    ctx.strokeStyle = '#243743'; ctx.lineWidth = Math.max(1, r * 0.018);
    ctx.beginPath(); ctx.ellipse(x, bottom, w * 0.43, r * 0.069, 0, Math.PI, Math.PI * 2); ctx.stroke();
    const angle = clamp(openings[i]) * 85 * Math.PI / 180;
    const hingeX = x + side * w * 0.55;
    const tipX = hingeX - side * w * 1.1 * Math.cos(angle);
    const tipY = bottom + w * 1.1 * Math.sin(angle);
    ctx.strokeStyle = '#a5b8c6'; ctx.lineWidth = Math.max(1, r * 0.015);
    ctx.beginPath(); ctx.moveTo(x, bottom - r * 0.12);
    for (let j = 0; j <= 8; j++) {
      const t = j / 8;
      ctx.lineTo(x + (j % 2 ? 1 : -1) * r * 0.025,
        bottom - r * 0.12 + (tipY - bottom + r * 0.12) * t * 0.55);
    }
    ctx.stroke();
    // Project a thick circular lid around the outer hinge. At rest its face
    // covers the entire elliptical mouth; opening tilts and foreshortens it.
    const half = w * 0.55;
    const depth = r * 0.095 * (0.3 + 0.7 * Math.cos(angle));
    const facePoint = (t, offset = 0) => {
      const reach = half * (1 + Math.cos(t));
      return [hingeX - side * reach * Math.cos(angle),
        bottom + reach * Math.sin(angle) + depth * Math.sin(t) + offset];
    };
    const lid = offset => {
      ctx.beginPath();
      for (let j = 0; j <= 40; j++) {
        const point = facePoint(j / 40 * Math.PI * 2, offset);
        if (j === 0) ctx.moveTo(...point); else ctx.lineTo(...point);
      }
      ctx.closePath();
    };
    ctx.fillStyle = '#344956'; ctx.strokeStyle = '#849aa9';
    ctx.lineWidth = Math.max(1, r * 0.01);
    lid(r * 0.025); ctx.fill(); ctx.stroke();
    const capChrome = ctx.createLinearGradient(hingeX, bottom - depth, tipX, tipY + depth);
    for (const [at, color] of [[0, '#f4fbff'], [0.22, '#b9ceda'], [0.48, '#617b8d'], [0.68, '#e4f1f8'], [1, '#8097a6']]) capChrome.addColorStop(at, color);
    ctx.fillStyle = capChrome; ctx.strokeStyle = '#d4e6f0';
    lid(0); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = '#f3fbff'; ctx.lineWidth = Math.max(1, r * 0.012);
    ctx.beginPath();
    for (let j = 0; j <= 16; j++) {
      const point = facePoint(Math.PI + j / 16 * Math.PI);
      if (j === 0) ctx.moveTo(...point); else ctx.lineTo(...point);
    }
    ctx.stroke();
    ctx.fillStyle = '#d9e6ef';
    ctx.beginPath(); ctx.arc(hingeX, bottom, r * 0.035, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
}

export const TIRE_TRACK_LIFETIME = 1;
export const TIRE_TRACK_INITIAL_OPACITY = 0.6;

function wheelPositions(position, heading, size) {
  const cos = Math.cos(heading), sin = Math.sin(heading);
  return [-0.30, 0.30].flatMap(axle => [-0.40, 0.40].map(side => {
    const x = size.width * side, y = size.height * axle;
    return { x: position.x + x * cos - y * sin,
      y: position.y + x * sin + y * cos };
  }));
}

// Four wheel paths stay in world coordinates and fade linearly over one real
// seconds, including while control is paused. Both axles mark actual movement
// in either direction; rest and pit-exit relocation never create new marks.
// Fresh marks are 40% transparent. Stroke wheels separately so both axles
// accumulate opacity where their paths overlap, including within one substep.
export class TireTracks {
  constructor() {
    this.segments = [];
  }

  record(motion, size, now, initialHeading) {
    if (!motion) return;
    let heading = initialHeading;
    for (const segment of motion.segments) {
      if (Math.hypot(segment.to.x - segment.from.x, segment.to.y - segment.from.y) > 1e-8) {
        this.segments.push({
          from: wheelPositions(segment.from, heading, size),
          to: wheelPositions(segment.to, segment.heading, size),
          createdAt: now
        });
      }
      heading = segment.heading;
    }
  }

  draw(ctx, now, size) {
    this.segments = this.segments.filter(segment => now - segment.createdAt < TIRE_TRACK_LIFETIME);
    if (!this.segments.length) return;
    ctx.save();
    ctx.strokeStyle = '#000';
    ctx.globalCompositeOperation = 'source-over';
    ctx.lineWidth = size.width * 0.09;
    ctx.lineCap = 'butt';
    for (const segment of this.segments) {
      ctx.globalAlpha = TIRE_TRACK_INITIAL_OPACITY
        * Math.max(0, Math.min(1, 1 - (now - segment.createdAt) / TIRE_TRACK_LIFETIME));
      for (let i = 0; i < segment.from.length; i++) {
        ctx.beginPath();
        ctx.moveTo(segment.from[i].x, segment.from[i].y);
        ctx.lineTo(segment.to[i].x, segment.to[i].y);
        ctx.stroke();
      }
    }
    ctx.restore();
  }
}

const outline = new Path2D('M-32 170V196 L-95 211 Q-126 215 -148 247 L-180 285 L-235 310 Q-252 317 -247 335 Q-240 350 -222 345 L-151 320 L-111 281 L-106 455 Q0 480 106 455 L111 281 L151 320 L222 345 Q240 350 247 335 Q252 317 235 310 L180 285 L148 247 Q126 215 95 211 L32 196 V170 Q66 149 66 103 Q66 38 0 38 Q-66 38 -66 103 Q-66 149 -32 170Z');
const shoulder = new Path2D('M53 201 L95 211 Q126 215 148 247');
const wrist = new Path2D('M203 297 L235 310 Q252 317 247 335 Q240 350 222 345 L206 340');
const arrow = new Path2D('M0 -55 L41 -10 H16 V53 H-16 V-10 H-41Z');

// Keep the outline still. Only replace the arrows when the gesture advances.
export function drawRowerGuide(ctx, width, height, missing, direction, results) {
  ctx.save();
  if (results) {
    ctx.fillStyle = '#082e30bd';
    ctx.fillRect(0, 0, width, height);
  }
  const size = Math.min(width / 840, height / (results ? 670 : 490));
  ctx.translate(width / 2, height * (results ? 0.63 : 0.5) - size * 250);
  ctx.scale(size, size);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.fillStyle = '#fff6da20';
  ctx.fill(outline);
  ctx.strokeStyle = '#153a35';
  ctx.lineWidth = 12;
  ctx.stroke(outline);
  ctx.strokeStyle = '#fff6da';
  ctx.lineWidth = 6;
  ctx.stroke(outline);

  // Straw brim and a loose collar echo the boatman's rural clothes.
  const brim = new Path2D('M-108 88 Q-102 67 -65 67 Q-59 17 0 17 Q59 17 65 67 Q102 67 108 88 Q0 116 -108 88Z');
  ctx.fillStyle = '#c49c535c';
  ctx.fill(brim);
  ctx.stroke(brim);
  ctx.strokeStyle = '#c2d9b5';
  ctx.stroke(new Path2D('M-63 204 L-24 251 L0 228 L24 251 L63 204 M-71 242 L-62 441 M71 242 L62 441'));

  for (const side of [-1, 1]) {
    ctx.save();
    ctx.scale(side, 1);
    const name = side < 0 ? 'left' : 'right';
    ctx.strokeStyle = '#ff524b';
    ctx.lineWidth = 12;
    if (missing.includes(name + '_shoulder')) ctx.stroke(shoulder);
    if (missing.includes(name + '_wrist')) ctx.stroke(wrist);
    if (direction) {
      ctx.translate(324, 303);
      ctx.scale(1, -direction);
      ctx.fillStyle = '#ffcb59';
      ctx.fill(arrow);
      ctx.strokeStyle = '#fff6da';
      ctx.lineWidth = 6;
      ctx.stroke(arrow);
    }
    ctx.restore();
  }
  ctx.restore();
}

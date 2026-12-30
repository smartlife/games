// Trace a front-facing player outline in the normalized camera guide coordinates.
export function tracePlayerOutline(ctx) {
  ctx.beginPath();
  // One closed outline joins the head to the shoulders through a narrow
  // neck, avoiding a detached head or a seam across translucent fills.
  const joinAngle = Math.acos(0.035 / 0.075);
  const neckY = 0.105 + Math.sin(joinAngle) * 0.095;
  ctx.moveTo(-0.035, neckY); ctx.lineTo(-0.035, 0.22);
  ctx.lineTo(-0.07, 0.22); ctx.lineTo(-0.17, 0.24);
  ctx.lineTo(-0.28, 0.58); ctx.lineTo(-0.22, 0.61);
  ctx.lineTo(-0.12, 0.38); ctx.lineTo(-0.12, 0.60);
  ctx.lineTo(-0.17, 1.08); ctx.lineTo(-0.055, 1.08);
  ctx.lineTo(0, 0.70); ctx.lineTo(0.055, 1.08);
  ctx.lineTo(0.17, 1.08); ctx.lineTo(0.12, 0.60);
  ctx.lineTo(0.12, 0.38); ctx.lineTo(0.22, 0.61);
  ctx.lineTo(0.28, 0.58); ctx.lineTo(0.17, 0.24);
  ctx.lineTo(0.07, 0.22); ctx.lineTo(0.035, 0.22);
  ctx.lineTo(0.035, neckY);
  ctx.ellipse(0, 0.105, 0.075, 0.095, 0, joinAngle, Math.PI - joinAngle, true);
  ctx.closePath();
}

// Waist-up contour adapted from Throw's camera recovery guide.
const upperBodyOutline = 'M445 204 L445 220 L367 229 Q344 232 315 250 L209 293 L74 333 Q57 341 65 359 Q73 376 92 370 L225 336 L344 295 L362 390 L349 690 Q480 714 611 690 L598 390 L616 295 L735 336 L868 370 Q887 376 895 359 Q903 341 886 333 L751 293 L645 250 Q616 232 593 229 L515 220 L515 204 C541 180 553 144 543 106 C538 78 514 58 480 58 C446 58 422 78 417 106 C407 144 419 180 445 204 Z';
const upperBodyRegions = {
  left_eye: 'M436 119 Q450 111 465 121',
  right_eye: 'M495 121 Q510 111 524 119',
  left_shoulder: 'M438 218 L370 235 L340 251',
  right_shoulder: 'M522 218 L590 235 L620 251',
  left_elbow: 'M330 266 L221 313',
  right_elbow: 'M630 266 L739 313',
  left_wrist: 'M221 313 L81 352',
  right_wrist: 'M739 313 L879 352',
  left_hip: 'M362 494 L355 647 Q409 659 470 664',
  right_hip: 'M598 494 L605 647 Q551 659 490 664'
};
let upperBodyPaths;

// Each game supplies only its required landmarks that are missing or outside the viewport.
export function drawUpperBodyGuide(ctx, width, height, missing) {
  upperBodyPaths ??= {
    outline: new Path2D(upperBodyOutline),
    regions: Object.fromEntries(Object.entries(upperBodyRegions).map(([name, path]) => [name, new Path2D(path)]))
  };
  const scale = Math.min(width * 0.94 / 880, height * 0.85 / 720);
  ctx.save();
  ctx.translate(width / 2 - 480 * scale, height / 2 - 380 * scale);
  ctx.scale(scale, scale);
  ctx.fillStyle = 'rgba(170, 224, 255, .12)';
  ctx.strokeStyle = 'rgba(210, 242, 255, .82)';
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.lineWidth = 5;
  ctx.fill(upperBodyPaths.outline);
  ctx.stroke(upperBodyPaths.outline);
  ctx.strokeStyle = '#ff536f';
  ctx.lineWidth = 15;
  for (const point of missing) {
    const region = upperBodyPaths.regions[point];
    if (region) ctx.stroke(region);
  }
  ctx.restore();
}

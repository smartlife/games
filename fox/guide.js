// Trace the front-facing 3D model with open paws. Keep the ear tips, tuft,
// cheeks and vest hem, extending the arms and torso to fit a waist-up player.
const outline = new Path2D(`
  M-32 119 Q-33 120 -34 121
  C-65 93 -87 68 -95 74 C-104 80 -119 139 -106 186
  C-111 199 -116 219 -125 241 Q-130 248 -119 251
  Q-117 258 -110 260 Q-82 286 -59 294
  Q-66 309 -85 321
  C-120 315 -160 348 -234 377 Q-287 396 -351 410
  C-373 402 -391 418 -391 437 C-389 463 -362 483 -340 464
  Q-276 454 -224 438 Q-175 422 -112 395
  C-97 462 -104 566 -119 632
  Q-117 641 -106 641 C-22 651 -34 645 0 630
  C34 645 22 651 106 641 Q117 641 119 632
  C104 566 97 462 112 395 Q175 422 224 438 Q276 454 340 464
  C362 483 389 463 391 437 C391 418 373 402 351 410
  Q287 396 234 377 C160 348 120 315 85 321
  Q66 309 59 294 Q82 286 110 260 Q117 258 119 251
  Q130 248 125 241 C116 219 111 199 106 186
  C119 139 104 80 95 74 C87 68 65 93 34 121
  Q28 119 22 119 Q27 110 10 112 Q8 108 -3 111 Q-17 106 -32 119 Z
`);

// Fit the entire silhouette inside the mirrored camera preview. Use a dark
// halo for bright rooms and a warm ivory stroke for dark backgrounds.
export function drawFoxGuide(ctx, video, missing = []) {
  const { width, height } = ctx.canvas;
  const aspect = video.videoWidth / video.videoHeight || width / height;
  const scale = Math.min(width / 900, height / 720, width / aspect / 720, height * aspect / 900);
  ctx.save();
  ctx.translate(width / 2, height / 2 - 360 * scale);
  ctx.scale(scale, scale);
  ctx.lineJoin = 'round';
  ctx.shadowColor = '#381909cc';
  ctx.shadowBlur = 5;
  ctx.shadowOffsetY = 1;
  ctx.strokeStyle = '#fff2d6';
  ctx.lineWidth = Math.max(5, 2 / scale);
  ctx.stroke(outline);
  // Tint only the existing contour near a missing shoulder or wrist.
  ctx.shadowColor = 'transparent';
  for (const point of missing) {
    const side = point.startsWith('left') ? -1 : 1;
    const wrist = point.endsWith('wrist');
    const x = side * (wrist ? 370 : 105);
    const y = wrist ? 438 : 320;
    const tint = ctx.createRadialGradient(x, y, 15, x, y, 62);
    tint.addColorStop(0, '#ff9360');
    tint.addColorStop(1, 'rgba(255,147,96,0)');
    ctx.strokeStyle = tint;
    ctx.stroke(outline);
  }
  ctx.restore();
}

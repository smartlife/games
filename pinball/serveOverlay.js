// Anchor mirrored canvas claws to the same cropped camera image the player sees.
export function drawServeOverlay(canvas, video, body, input, serve, time) {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  const ratio = Math.min(devicePixelRatio, 2);
  if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, width, height);
  const scale = Math.max(width / video.videoWidth, height / video.videoHeight);
  const offsetX = (width - video.videoWidth * scale) / 2;
  const offsetY = (height - video.videoHeight * scale) / 2;
  const length = Math.min(width * .32, Math.max(55, body.width * scale * .8));
  for (const [i, side] of ['left', 'right'].entries()) {
    const shoulder = body.shoulders[i];
    const anchor = body.elbows[i] ?? { x: shoulder.x, y: shoulder.y + body.width * .45 };
    const x = Math.min(width - 10, Math.max(10, width - (anchor.x * scale + offsetX)));
    const y = Math.min(height - 12, Math.max(12, anchor.y * scale + offsetY));
    const dir = i === 0 ? 1 : -1;
    // Match the lower playfield flipper angles and the same analog wrist response.
    const angle = .49 - .95 * input[side];
    const endX = x + dir * Math.cos(angle) * length;
    const endY = y + Math.sin(angle) * length;
    ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(13, length * .16);
    ctx.strokeStyle = serve.needsLift(i) ? '#ffe25c' : '#84fbff';
    ctx.shadowColor = ctx.strokeStyle;
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(endX, endY);
    ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.fillStyle = '#123752';
    ctx.beginPath();
    ctx.arc(x, y, ctx.lineWidth * .23, 0, Math.PI * 2);
    ctx.fill();

    if (serve.needsLift(i)) {
      const ax = Math.min(width - 20, Math.max(20, (x + endX) / 2));
      const ay = Math.max(32, Math.min(y, endY) - 43 + Math.sin(time / 145) * 5);
      ctx.lineJoin = 'round';
      ctx.lineWidth = 8;
      ctx.strokeStyle = '#73f2ff';
      ctx.beginPath();
      ctx.moveTo(ax, ay + 27);
      ctx.lineTo(ax, ay - 18);
      ctx.moveTo(ax - 14, ay - 3);
      ctx.lineTo(ax, ay - 18);
      ctx.lineTo(ax + 14, ay - 3);
      ctx.stroke();
    }
  }
}

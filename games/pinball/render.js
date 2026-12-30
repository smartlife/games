import { FLIPPER_LENGTH, HEIGHT, JET_LENGTH, JET_START, PLATE_CORNER, ROUTE_RADIUS, WIDTH, hammerHead, jetPressure, jetWidths, rails, spinnerBlades } from './physics.js';

const views = new WeakMap();

// Keep the ball below the top-quarter line on ascent and follow it back toward the drain.
export function tableView(width, height, ballY, previousTop) {
  const scale = Math.max(width / WIDTH, height / (HEIGHT * 0.86));
  const visible = height / scale;
  const bottom = HEIGHT - visible;
  const previous = previousTop ?? bottom;
  const top = ballY == null ? bottom : Math.min(ballY - visible * 0.25, Math.max(previous, ballY - visible * 0.72));
  return { scale, top: Math.max(0, Math.min(bottom, top)) };
}

// Draw in world coordinates and clip to a viewport-sized canvas.
export function drawTable(canvas, game, { overview = false, serve = null } = {}) {
  const ctx = canvas.getContext('2d');
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  const ratio = Math.min(devicePixelRatio, 2);
  if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    views.delete(canvas);
  }
  const view = overview ? { scale: width / WIDTH, top: 0 } : tableView(width, height, game.ball?.y, views.get(canvas));
  views.set(canvas, view.top);
  ctx.setTransform(view.scale * ratio, 0, 0, view.scale * ratio,
    (width - WIDTH * view.scale) * ratio / 2, -view.top * view.scale * ratio);
  ctx.fillStyle = '#07142a';
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
  const field = ctx.createLinearGradient(0, 0, 0, HEIGHT);
  field.addColorStop(0, '#0a2348');
  field.addColorStop(0.72, '#102d50');
  field.addColorStop(1, '#0a1733');
  ctx.fillStyle = field;
  ctx.fillRect(12, 22, WIDTH - 24, HEIGHT - 22);

  // Mark the shot lanes behind the rails and keep the central drain visible.
  ctx.strokeStyle = '#36eaff50';
  ctx.lineWidth = 2;
  ctx.setLineDash([13, 14]);
  for (const offset of [-54, 0, 54]) {
    ctx.beginPath();
    ctx.moveTo(200 + offset * 2, 72);
    ctx.quadraticCurveTo(200 + offset, 328, 200 + offset * 2, 1400);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.fillStyle = '#061228';
  ctx.beginPath();
  ctx.roundRect(145, 1520, 110, 58, 18);
  ctx.fill();

  ctx.lineCap = 'round';
  for (const [x1, y1, x2, y2] of rails) {
    line(ctx, x1, y1, x2, y2, 11, '#10577e');
    line(ctx, x1, y1, x2, y2, 6, '#36eaff');
  }

  for (const fan of game.fans) {
    if (fan.shelf) {
      line(ctx, fan.shelf, fan.y + 11, fan.x, fan.y + 11, 11, '#194969');
      line(ctx, fan.shelf, fan.y + 6, fan.x, fan.y + 6, 3, '#36eaff80');
    }
    drawFan(ctx, fan, game.air[fan.side], game.rotor[fan.side], game.wave[fan.side]);
  }
  drawScoreRoute(ctx, game.route, game.routeIndex);
  for (const target of game.targets) {
    const lit = game.time >= target.readyAt && !target.touching;
    const color = lit ? '#f9ef43' : '#2b4562';
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(target.x - target.halfWidth, target.y - target.halfHeight, target.halfWidth * 2, target.halfHeight * 2, PLATE_CORNER);
    ctx.fill();
    ctx.fillStyle = lit ? '#08172f' : '#95a5b6';
    ctx.font = 'bold 12px system-ui';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(target.value, target.x, target.y);
  }

  for (const bumper of game.bumpers) {
    if (bumper.amplitude) line(ctx, bumper.x, bumper.baseY - bumper.amplitude, bumper.x, bumper.baseY + bumper.amplitude, 5, '#39859e');
    disk(ctx, bumper.x, bumper.y, bumper.radius + 5, '#0b1a35');
    const light = bumper.glow > 0 ? '#fff8d6' : bumper.color;
    disk(ctx, bumper.x, bumper.y, bumper.radius, light);
    disk(ctx, bumper.x, bumper.y, bumper.radius - 6, '#102f52');
    ctx.fillStyle = light;
    ctx.font = 'bold 17px system-ui';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(bumper.value, bumper.x, bumper.y);
  }

  for (const flipper of game.flippers) {
    const lift = serve?.input[flipper.side];
    const angle = lift == null ? flipper.angle : flipper.rest + (flipper.raised - flipper.rest) * lift;
    const x = flipper.x + (flipper.length ?? FLIPPER_LENGTH) * Math.cos(angle);
    const y = flipper.y + (flipper.length ?? FLIPPER_LENGTH) * Math.sin(angle);
    line(ctx, flipper.x, flipper.y, x, y, 19, '#08172f');
    line(ctx, flipper.x, flipper.y, x, y, 16, flipper.motion > 0.5 ? '#ffffae' : '#f9ef43');
    if (flipper.hammer !== undefined) line(ctx, ...hammerHead(angle, x, y), 22, '#36eaff');
    disk(ctx, flipper.x, flipper.y, 4, '#126489');
  }

  for (const spinner of game.spinners) {
    for (const blade of spinnerBlades(spinner)) {
      line(ctx, ...blade, 12, spinner.speed !== 0 ? '#f9ef43' : '#8aaebd');
      line(ctx, ...blade, 3, '#e4feff');
    }
    disk(ctx, spinner.x, spinner.y, 11, '#143354');
    disk(ctx, spinner.x, spinner.y, 5, '#36eaff');
  }

  if (serve) {
    // Guide both launch inputs from the bottom of the real table, above the drain flippers.
    drawServeArrow(ctx, 124, HEIGHT - 145, serve.arrows[0]);
    drawServeArrow(ctx, 276, HEIGHT - 145, serve.arrows[1]);
  }

  if (overview) {
    const { x, y } = game.launchPoint;
    disk(ctx, x, y, 12, '#10344f');
    disk(ctx, x, y, 7, '#fff4a0');
    line(ctx, x, y - 10, x, y - 26, 3, '#fff4a0');
    line(ctx, x, y - 26, x - 5, y - 19, 3, '#fff4a0');
    line(ctx, x, y - 26, x + 5, y - 19, 3, '#fff4a0');
  }

  if (game.ball) {
    const { x, y, radius } = game.ball;
    const shine = ctx.createRadialGradient(x - 3, y - 4, 0, x, y, radius);
    shine.addColorStop(0, '#ffffff');
    shine.addColorStop(0.5, '#e5e6fa');
    shine.addColorStop(1, '#7e84ad');
    disk(ctx, x, y + 3, radius + 1, '#061228');
    disk(ctx, x, y, radius, shine);
  }
  // Report the exact crop used for this frame to the fan mixer.
  const left = (WIDTH - width / view.scale) / 2;
  return { left, right: WIDTH - left, top: view.top, bottom: view.top + height / view.scale };
}

function drawServeArrow(ctx, x, y, pending) {
  if (!pending) return;
  ctx.save();
  ctx.shadowBlur = 14;
  ctx.shadowColor = '#6ffaff';
  line(ctx, x, y + 16, x, y - 15, 5, '#8dffff');
  line(ctx, x - 10, y - 5, x, y - 15, 5, '#8dffff');
  line(ctx, x, y - 15, x + 10, y - 5, 5, '#8dffff');
  ctx.restore();
}

function line(ctx, x1, y1, x2, y2, width, color) {
  ctx.lineWidth = width;
  ctx.strokeStyle = color;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
}

function disk(ctx, x, y, radius, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(x, y, radius, 0, Math.PI * 2);
  ctx.fill();
}

// A thin path connects the markers, and the only collectible marker glows.
function drawScoreRoute(ctx, route, active) {
  if (!route.length) return;
  ctx.beginPath();
  ctx.moveTo(route[0].x, HEIGHT);
  for (const target of route) ctx.lineTo(target.x, target.y);
  ctx.lineTo(route.at(-1).x, 26);
  ctx.strokeStyle = '#d5a3ff52';
  ctx.lineWidth = 2;
  ctx.stroke();
  for (const [index, target] of route.entries()) {
    const lit = index === active;
    const { x, y, value } = target;
    if (lit) disk(ctx, x, y, ROUTE_RADIUS + 6, '#e5a2ff44');
    disk(ctx, x, y, ROUTE_RADIUS, lit ? '#f4c0ff' : '#7a5985');
    disk(ctx, x, y, ROUTE_RADIUS - 2, lit ? '#ce6cff' : '#172845');
    ctx.font = `bold ${value > 999 ? 10 : 13}px system-ui`;
    ctx.fillStyle = lit ? '#140a29' : '#ba99c5';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(value, x, y);
  }
}

// Draw the same jet cross sections used by physics, with traveling wind fronts.
export function drawFan(ctx, fan, charge, rotor, wave) {
  const { x, y } = fan;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(Math.atan2(fan.dy, fan.dx));
  if (charge > 0.01) {
    const start = jetWidths(JET_START);
    const end = jetWidths(JET_LENGTH);
    for (const band of ['fringe', 'core']) {
      const gradient = ctx.createLinearGradient(JET_START, 0, JET_LENGTH, 0);
      const isCore = band === 'core';
      const color = isCore ? '165,250,255' : '54,234,255';
      gradient.addColorStop(0, `rgba(${color},${charge * (isCore ? .55 : .16)})`);
      gradient.addColorStop(.32, `rgba(${color},${charge * (isCore ? .23 : .19)})`);
      gradient.addColorStop(.76, `rgba(${color},${charge * (isCore ? .024 : .065)})`);
      gradient.addColorStop(1, `rgba(${color},0)`);
      ctx.fillStyle = gradient;
      ctx.beginPath();
      ctx.moveTo(JET_START, -start[band]);
      ctx.lineTo(JET_LENGTH, -end[band]);
      ctx.lineTo(JET_LENGTH, end[band]);
      ctx.lineTo(JET_START, start[band]);
      ctx.closePath();
      ctx.fill();
    }
    for (let distance = 26 + wave; distance < JET_LENGTH; distance += 52) {
      const { core, fringe } = jetWidths(distance);
      const fade = charge * Math.sqrt(jetPressure(distance));
      ctx.strokeStyle = `rgba(104,242,255,${fade * .55})`;
      ctx.lineWidth = 2 + charge;
      ctx.beginPath();
      ctx.moveTo(distance - 11, -fringe * .85);
      ctx.quadraticCurveTo(distance + 12, 0, distance - 11, fringe * .85);
      ctx.stroke();
      line(ctx, distance - 7, -core * .46, distance + 5, 0, 2.5, `rgba(255,249,139,${fade})`);
      line(ctx, distance + 5, 0, distance - 7, core * .46, 2.5, `rgba(255,249,139,${fade})`);
    }
  }
  const rim = charge > .07 ? '#f9ef43' : '#42738b';
  disk(ctx, 0, 0, 20, rim);
  disk(ctx, 0, 0, 16, '#08172f');
  for (let blade = 0; blade < 4; blade += 1) {
    const angle = rotor + blade * Math.PI / 2;
    line(ctx, 5 * Math.cos(angle - .4), 5 * Math.sin(angle - .4),
      12 * Math.cos(angle), 12 * Math.sin(angle), 6, rim);
  }
  disk(ctx, 0, 0, 4, '#36eaff');
  ctx.restore();
}

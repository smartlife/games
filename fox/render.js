import { createFox } from './fox3d.js';
import { lanes, missFallTime } from './game.js';
import { travelTime } from './presentation.js';

let drawCharacter;

const railOutlines = [
  [[143, 303], [393, 362], [394, 393], [364, 407], [143, 353]],
  [[143, 421], [395, 463], [396, 490], [364, 505], [143, 459]]
];

const artwork = Object.fromEntries(
  ['room', 'egg-0', 'egg-1', 'egg-2'].map(name => {
    const image = new Image();
    image.src = new URL('./assets/' + name + '.webp', import.meta.url);
    return [name, image];
  })
);

function sprite(ctx, name, ...bounds) {
  const image = artwork[name];
  if (image.complete && image.naturalWidth) ctx.drawImage(image, ...bounds);
}

function ellipse(ctx, x, y, rx, ry, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
  ctx.fill();
}

// Composite the solid wooden chutes in front of the tail without covering
// adjacent pixels. The basket opening itself sits below each rail's front lip.
function drawForegroundRails(ctx) {
  ctx.save();
  ctx.beginPath();
  for (const outline of railOutlines) {
    for (const onRight of [false, true]) {
      const screenX = x => onRight ? 1000 - x : x;
      ctx.moveTo(screenX(outline[0][0]), outline[0][1]);
      for (const [x, y] of outline.slice(1)) ctx.lineTo(screenX(x), y);
      ctx.closePath();
    }
  }
  ctx.clip();
  sprite(ctx, 'room', 0, 0, 1000, 660);
  ctx.restore();
}

// Draw effects separately from the simulation so a tracking pause freezes the board.
export function drawBoard(ctx, round, presentation, hand, startEggs) {
  const inset = (1000 - ctx.canvas.width) / 2;
  ctx.clearRect(0, 0, ctx.canvas.width, 660);
  ctx.save();
  ctx.translate(-inset, 0);
  sprite(ctx, 'room', 0, 0, 1000, 660);
  ellipse(ctx, 500, 620, 83, 10, '#42251342');
  drawCharacter ??= createFox();
  // Commit the catch at the edge, then let the falling egg meet the paw.
  const heldAge = round.time - round.held?.caughtAt;
  const landing = heldAge < travelTime;
  drawCharacter(ctx, presentation, hand, landing ? null : round.held, () => drawForegroundRails(ctx));
  if (landing) drawLanding(ctx, round.held, heldAge, false);

  for (const egg of round.eggs) {
    const { start, end } = lanes[egg.lane];
    // On narrow screens eggs enter at the visible end of each chute.
    const entry = Math.max(0, (inset + 21 - Math.min(start[0], 1000 - start[0])) / Math.abs(end[0] - start[0]));
    const t = entry + (1 - entry) * egg.progress;
    const x = start[0] + (end[0] - start[0]) * t;
    const y = start[1] + (end[1] - start[1]) * t - 15;
    ellipse(ctx, x, y + 17, 15, 5, '#38231273');
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(t * 11 * Math.sign(end[0] - start[0]));
    sprite(ctx, 'egg-' + egg.type, -17, -23, 34, 46);
    ctx.restore();
  }
  for (const effect of round.effects) {
    const [x, y] = lanes[effect.lane].end;
    const age = round.time - effect.at;
    if (round.time >= effect.until) continue;
    if (!effect.caught) {
      drawMiss(ctx, effect, age, x, y);
      continue;
    }
    const t = (effect.until - round.time) / .52;
    if (age < travelTime) {
      drawLanding(ctx, effect, age, true);
      continue;
    }
    ctx.globalAlpha = t;
    ctx.save();
    ctx.translate(x + (500 - x) * .28 * (1 - t), y - 24 - (1 - t) * 42);
    ctx.strokeStyle = '#f4ffba';
    ctx.shadowColor = '#e6ff91';
    ctx.shadowBlur = 13;
    ctx.lineWidth = 2.8;
    ctx.stroke(new Path2D('M0 -15 C7 -15 12 -3 12 4 C12 18 -12 18 -12 4 C-12 -3 -7 -15 0 -15Z'));
    ctx.restore();
    ctx.globalAlpha = 1;
  }
  if (startEggs) drawStartEggs(ctx, startEggs);
  ctx.restore();
}

// Stand large cream eggs on the chute lips and label them with the shared count.
function drawStartEggs(ctx, eggs) {
  for (const lane of eggs) {
    const [x, y] = lanes[lane].end;
    ctx.save();
    ctx.translate(x, y - 4);
    ellipse(ctx, 0, 3, 25, 6, '#39211173');
    const shell = new Path2D('M0 -72 C15 -72 29 -43 29 -25 C29 -8 17 0 0 0 C-17 0 -29 -8 -29 -25 C-29 -43 -15 -72 0 -72Z');
    const light = ctx.createRadialGradient(-10, -52, 3, 3, -33, 40);
    light.addColorStop(0, '#fff9df');
    light.addColorStop(.72, '#f4d7a3');
    light.addColorStop(1, '#c39562');
    ctx.fillStyle = light;
    ctx.fill(shell);
    ctx.strokeStyle = '#865839';
    ctx.lineWidth = 2;
    ctx.stroke(shell);
    ctx.fillStyle = '#75452c';
    ctx.font = 'bold 30px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(eggs.size), 0, -30);
    ctx.restore();
  }
}

// Keep the egg anchored to the chute while the character finishes moving.
// The basket sits below the palm and hides the shell as it drops inside.
function drawLanding(ctx, egg, age, basket) {
  const [x, y] = lanes[egg.origin ?? egg.lane].end;
  const t = age / travelTime;
  const fall = t * t;
  const height = 46 - 10 * t;
  const width = 34 - 8 * t;
  ctx.save();
  if (basket) ctx.globalAlpha = Math.min(1, (1 - t) * 4);
  sprite(ctx, 'egg-' + egg.type, x - width / 2,
    y - 15 + (basket ? 45 : 12) * fall - height / 2, width, height);
  ctx.restore();
}

// The missed egg falls intact beside the fox, then breaks into two shell halves
// and a yolk on the floor. Keep the impact visible after the third miss.
function drawMiss(ctx, effect, age, x, y) {
  const floor = 620;
  const direction = x < 500 ? -1 : 1;
  const t = Math.min(1, age / missFallTime);
  const landing = x + direction * 83;
  if (t < 1) {
    ellipse(ctx, landing, floor + 8, 14 + t * 6, 5, '#42251370');
    ctx.save();
    ctx.translate(x + (landing - x) * t, y - 15 + (floor - y + 5) * t * t);
    ctx.rotate(direction * t * 2.5);
    sprite(ctx, 'egg-' + effect.type, -17, -23, 34, 46);
    ctx.restore();
    return;
  }
  const spread = Math.min(1, (age - missFallTime) / .22);
  ellipse(ctx, landing, floor + 7, 24, 8, '#fff0c6');
  ellipse(ctx, landing + 2, floor + 4, 10, 6, '#ffc13d');
  ctx.fillStyle = ['#fff1ce', '#a9dcf6', '#f6b6b0'][effect.type];
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(landing + side * (13 + 15 * spread), floor - 1 - 15 * Math.sin(spread * Math.PI));
    ctx.rotate(side * spread * .9);
    ctx.beginPath();
    ctx.moveTo(-12, -5);
    ctx.lineTo(-6, -1);
    ctx.lineTo(0, -7);
    ctx.lineTo(5, -2);
    ctx.lineTo(12, -5);
    ctx.quadraticCurveTo(8, 13, 0, 13);
    ctx.quadraticCurveTo(-8, 13, -12, -5);
    ctx.fill();
    ctx.restore();
  }
}

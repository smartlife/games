import { WIDTH, HEIGHT, FLIPPER_LENGTH, DEFAULT_LAUNCH, fanAxis } from './level.js';
export { WIDTH, HEIGHT, FLIPPER_LENGTH };
const RADIUS = 7;
const STEP = 1 / 240;
const MAX_SPEED = 1500;
const TIME_SCALE = 0.65;
export const JET_START = 16;
export const JET_LENGTH = 302;
// Both force and graphics use these widening cross sections perpendicular to the jet.
export function jetWidths(distance) {
  return { core: 6 + distance * 0.07, fringe: 12 + distance * 0.27 };
}

// Preserve a short, weak tail after the high-pressure part of the jet has spread out.
export function jetPressure(distance) {
  const remaining = Math.max(0, Math.min(1, (JET_LENGTH - distance) / (JET_LENGTH - JET_START)));
  return remaining * (0.16 + 0.84 * remaining ** 2);
}

export const ROUTE_RADIUS = 16;
export const PLATE_CORNER = 4;

export const rails = [
  [27, 1406, 27, 1160], [27, 1160, 15, 1050], [15, 1050, 15, 111], [15, 111, 53, 58], [53, 58, 111, 26],
  [111, 26, 289, 26], [289, 26, 347, 58], [347, 58, 387, 111],
  [387, 111, 387, 1050], [387, 1050, 373, 1160], [373, 1160, 373, 1406], [27, 1406, 124, 1468], [373, 1406, 276, 1468],
  [124, 1468, 124, 1526], [276, 1468, 276, 1526]
];

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const mix = (a, b, amount) => a + (b - a) * amount;

export class Pinball {
  constructor(level) {
    this.launchPoint = level.launch?.[0] ?? DEFAULT_LAUNCH;
    this.bumpers = level.bumpers.map(bumper => ({ color: '#36eaff', ...bumper, baseY: bumper.y, glow: 0 }));
    this.targets = level.targets.map(target => ({ ...target, readyAt: 0, touching: false }));
    this.fans = level.fans.map(fanAxis);
    this.route = level.route;
    this.air = { left: 0, right: 0 };
    this.rotor = { left: 0, right: 0 };
    this.wave = { left: 0, right: 0 };
    this.flippers = level.flippers.map(flipper => ({ ...flipper, angle: flipper.rest }));
    this.routeIndex = 0;
    this.spinners = level.spinners.map(spinner => ({ ...spinner, rest: spinner.angle, speed: 0 }));

    this.time = 0;
    this.score = 0;
    this.balls = 3;
    this.phase = 'ready';
    this.ball = null;
    this.remaining = 0;
  }

  // Start a new round or serve a remaining ball with the measured gesture power.
  launch(power = 1) {
    if (this.phase === 'next') {
      this.serve(power);
      return;
    }
    if (this.phase !== 'ready' && this.phase !== 'over') return;
    this.score = 0;
    this.balls = 3;
    for (const target of this.targets) target.readyAt = 0;
    this.routeIndex = 0;
    for (const spinner of this.spinners) {
      spinner.angle = spinner.rest;
      spinner.speed = 0;
    }

    this.air = { left: 0, right: 0 };
    this.serve(power);
  }

  serve(power = 1) {
    const launchSpeed = 24 + this.balls * 2;
    this.ball = { ...this.launchPoint, vx: launchSpeed * .9, vy: -.9 * mix(780, 1390, clamp(power, 0, 1)), radius: RADIUS };
    this.phase = 'playing';
    this.onSound?.('launch', power);
    for (const target of this.targets) target.touching = false;
  }

  // Small fixed steps keep the fast ball from crossing a rail or moving flipper in one update.
  advance(elapsed, input) {
    this.remaining += Math.min(elapsed, 0.05) * TIME_SCALE;
    while (this.remaining >= STEP) {
      this.step(input);
      this.remaining -= STEP;
    }
  }

  // Update carry-over effects and inputs even when a new ball is waiting to launch.
  step(input) {
    this.time += STEP;
    // Quick wrist impulses give the blades speed, then friction stops them after a short coast.
    for (const spinner of this.spinners) {
      spinner.angle = (spinner.angle + spinner.speed * STEP) % (2 * Math.PI);
      spinner.speed *= Math.exp(-14 * STEP);
      if (Math.abs(spinner.speed) < 0.3) spinner.speed = 0;
    }
    for (const side of Object.keys(this.air)) {
      this.rotor[side] = (this.rotor[side] + STEP * (1 + 39 * this.air[side])) % (2 * Math.PI);
      this.wave[side] = (this.wave[side] + STEP * (55 + 280 * this.air[side])) % 52;
      this.air[side] = Math.max(0, this.air[side] - STEP * 1.95);
    }
    for (const bumper of this.bumpers) {
      bumper.glow = Math.max(0, bumper.glow - STEP);
      if (bumper.amplitude) bumper.y = bumper.baseY + Math.sin(this.time * 2.3 + (bumper.phase ?? 0)) * bumper.amplitude;
    }
    for (const flipper of this.flippers) {
      const target = input[flipper.side] ?? 0;
      const motion = flipper.motion ?? 0;
      const next = motion + clamp(target - motion, -STEP * 12, STEP * 17);
      flipper.angle = mix(flipper.rest, flipper.raised, next);
      flipper.motion = next;
      flipper.power = (next - motion) / STEP;
    }

    if (!this.ball) return;

    const ball = this.ball;
    ball.vx *= Math.exp(-0.48 * STEP);
    ball.vy = Math.min(510, ball.vy + 650 * STEP);
    this.applyFans();
    const speed = Math.hypot(ball.vx, ball.vy);
    if (speed > MAX_SPEED) {
      ball.vx *= MAX_SPEED / speed;
      ball.vy *= MAX_SPEED / speed;
    }
    ball.x += ball.vx * STEP;
    ball.y += ball.vy * STEP;
    for (const rail of rails) this.hitSegment(...rail, 3, 0.57, 0, 'rail');
    for (const flipper of this.flippers) {
      const length = flipper.length ?? FLIPPER_LENGTH;
      const endX = flipper.x + length * Math.cos(flipper.angle);
      const endY = flipper.y + length * Math.sin(flipper.angle);
      const armHit = this.hitSegment(flipper.x, flipper.y, endX, endY, flipper.hammer !== undefined ? 5 : 8, 0.64);
      const headHit = flipper.hammer !== undefined && this.hitSegment(...hammerHead(flipper.angle, endX, endY), 11, 0.65);
      const hit = armHit || headHit;
      if (hit && flipper.power > 0.25 && !flipper.kicked) {
        this.onSound?.('flipper');
        ball.vy = Math.min(-260 - flipper.power * 39, ball.vy - 180 - flipper.power * 35);
        if (flipper.hammer !== undefined) {
          this.score += flipper.hammer;
          this.onSound?.('hammer');
          ball.vy = Math.min(ball.vy, -470 - flipper.power * 50);
        }
        ball.vx += Math.sign(endX - flipper.x) * 78;
        flipper.kicked = true;
      }
      if (!hit || flipper.power < 0) flipper.kicked = false;
    }
    // A hammer can sweep a ball into the narrow rail gap. Keep it inside the straight side walls.
    if (ball.y >= 111 && ball.y <= HEIGHT - 154) {
      const flare = clamp((1160 - ball.y) / 110, 0, 1);
      ball.x = clamp(ball.x, 30 - 12 * flare + ball.radius, 370 + 14 * flare - ball.radius);
    }
    for (const bumper of this.bumpers) this.hitBumper(bumper);
    for (const spinner of this.spinners) {
      for (const blade of spinnerBlades(spinner)) this.hitSegment(...blade, 6, 0.64, spinner.speed, 'spinner');
    }
    this.scoreTargets();
    this.scoreRoute();

    if (ball.y > HEIGHT + RADIUS) {
      this.ball = null;
      this.balls -= 1;
      this.phase = this.balls > 0 ? 'next' : 'over';
      this.onSound?.(this.balls ? 'drain' : 'over');
    }
  }

  // Charge is proportional to fresh upward travel and bleeds away between strokes.
  pumpFans(air) {
    // Screen Y increases downwards, so a right-hand lift needs a negative rotation.
    const impulse = (air.left - air.right) * 77;
    for (const spinner of this.spinners) {
      const carry = spinner.speed * impulse < 0 ? 0 : spinner.speed;
      spinner.speed = clamp(carry + impulse, -28, 28);
    }
    for (const side of Object.keys(this.air)) {
      this.air[side] = Math.min(1, this.air[side] + air[side] * 2.5);
    }
  }

  // Project onto the same jet axis drawn on the table. The center is strongest.
  applyFans() {
    const ball = this.ball;
    for (const fan of this.fans) {
      const x = ball.x - fan.x;
      const y = ball.y - fan.y;
      const along = x * fan.dx + y * fan.dy;
      if (along < JET_START || along > JET_LENGTH) continue;
      const across = Math.abs(x * -fan.dy + y * fan.dx);
      const { core, fringe } = jetWidths(along);
      const spread = across < core
        ? 1 - 0.42 * across / core
        : 0.58 * Math.max(0, 1 - (across - core) / (fringe - core));
      const force = this.air[fan.side] * spread * jetPressure(along) * 7800;
      const alongSpeed = ball.vx * fan.dx + ball.vy * fan.dy;
      const push = Math.min(force * STEP, Math.max(0, 790 - alongSpeed));
      ball.vx += fan.dx * push;
      ball.vy += fan.dy * push;
    }
  }

  // Test the ball against a rounded plate. During recharge the same overlap check
  // keeps a plate from becoming solid while the ball is still passing through it.
  scoreTargets() {
    const ball = this.ball;
    for (const target of this.targets) {
      const dx = ball.x - target.x;
      const dy = ball.y - target.y;
      const halfWidth = target.halfWidth - PLATE_CORNER;
      const halfHeight = target.halfHeight - PLATE_CORNER;
      const edgeX = dx - clamp(dx, -halfWidth, halfWidth);
      const edgeY = dy - clamp(dy, -halfHeight, halfHeight);
      const distance = Math.hypot(edgeX, edgeY);
      const radius = ball.radius + PLATE_CORNER;
      const wasTouching = target.touching;
      target.touching = distance < radius;
      if (!target.touching || wasTouching || this.time < target.readyAt) continue;

      // Deep overlaps can occur if a custom layout puts a plate on the launch point.
      let nx = distance > 0 ? edgeX / distance : 0;
      let ny = distance > 0 ? edgeY / distance : 0;
      let depth = radius - distance;
      if (distance === 0) {
        const gapX = halfWidth - Math.abs(dx);
        const gapY = halfHeight - Math.abs(dy);
        if (gapX < gapY) {
          nx = Math.sign(dx) || 1;
          depth += gapX;
        } else {
          ny = Math.sign(dy) || -1;
          depth += gapY;
        }
      }
      const approach = ball.vx * nx + ball.vy * ny;
      if (approach >= 0) continue;
      ball.x += nx * depth;
      ball.y += ny * depth;
      ball.vx -= 1.68 * approach * nx;
      ball.vy -= 1.68 * approach * ny;
      this.score += target.value;
      this.onSound?.('target');
      target.readyAt = this.time + target.cooldown;
    }
  }

  // Progress survives a drain. The top target wraps the route back to the bottom.
  scoreRoute() {
    const target = this.route[this.routeIndex];
    if (!target) return;
    if (Math.hypot(this.ball.x - target.x, this.ball.y - target.y) > ROUTE_RADIUS + this.ball.radius) return;
    this.score += target.value;
    this.onSound?.('route');
    this.routeIndex = (this.routeIndex + 1) % this.route.length;
  }

  // Resolve against the nearest point on the capsule, reflecting only incoming velocity.
  hitSegment(ax, ay, bx, by, radius, bounce, angularSpeed = 0, sound = 'flipper') {
    const ball = this.ball;
    const dx = bx - ax;
    const dy = by - ay;
    const fraction = clamp(((ball.x - ax) * dx + (ball.y - ay) * dy) / (dx * dx + dy * dy), 0, 1);
    const offsetX = ball.x - (ax + dx * fraction);
    const offsetY = ball.y - (ay + dy * fraction);
    const distance = Math.hypot(offsetX, offsetY);
    const gap = ball.radius + radius;
    if (distance >= gap) return false;
    const length = Math.hypot(dx, dy);
    const nx = distance > 0 ? offsetX / distance : -dy / length;
    const ny = distance > 0 ? offsetY / distance : dx / length;
    ball.x += nx * (gap - distance);
    ball.y += ny * (gap - distance);
    // A rotating blade rebounds relative to the velocity of its contact point.
    const surfaceX = -angularSpeed * dy * fraction;
    const surfaceY = angularSpeed * dx * fraction;
    const normalSpeed = (ball.vx - surfaceX) * nx + (ball.vy - surfaceY) * ny;
    if (normalSpeed < 0) {
      if (normalSpeed < -45) this.onSound?.(sound, Math.min(1, -normalSpeed / 600));
      ball.vx -= (1 + bounce) * normalSpeed * nx;
      ball.vy -= (1 + bounce) * normalSpeed * ny;
    }
    return true;
  }

  // A bumper separates the ball and fires it outward. Points count once per incoming hit.
  hitBumper(bumper) {
    const ball = this.ball;
    const dx = ball.x - bumper.x;
    const dy = ball.y - bumper.y;
    const radius = bumper.radius + ball.radius;
    const distance = Math.hypot(dx, dy);
    if (distance >= radius) return;
    const nx = distance > 0 ? dx / distance : 0;
    const ny = distance > 0 ? dy / distance : -1;
    ball.x = bumper.x + nx * radius;
    ball.y = bumper.y + ny * radius;
    const speed = ball.vx * nx + ball.vy * ny;
    if (speed >= 0) return;
    const impulse = clamp(-speed * 0.68, 210, 480) - speed;
    ball.vx += impulse * nx;
    ball.vy += impulse * ny;
    bumper.glow = 0.2;
    this.score += bumper.value;
    this.onSound?.('bumper');
  }
}

// The hammer head is perpendicular to its arm, with identical geometry for drawing and contact.
export function hammerHead(angle, x, y) {
  const dx = -Math.sin(angle) * 11;
  const dy = Math.cos(angle) * 11;
  return [x - dx, y - dy, x + dx, y + dy];
}

// The three collision segments are also the visible blade centerlines.
export function spinnerBlades({ x, y, angle, radius }) {
  return Array.from({ length: 3 }, (_, i) => {
    const direction = angle + i * Math.PI * 2 / 3;
    return [x, y, x + radius * Math.cos(direction), y + radius * Math.sin(direction)];
  });
}

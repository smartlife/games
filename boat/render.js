import { BOAT_LENGTH, COLLECTION_SECONDS, FLOWERS, OAR_LOCK, OAR_GRIP, oarGeometry } from './rowing.js';
import { FULL_TURN as tau, LEVELS, SHORE_SEGMENTS, shorePoint, shoreLimit } from './shore.js';

const bankAssets = ['oak', 'pine', 'rocks'];
export const artURL = name => new URL('./art/' + name + '.png', import.meta.url).href;

function seededRandom() {
  let seed = 89;
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function shorePath(ctx, level, offset = 0) {
  ctx.beginPath();
  for (let i = 0; i < SHORE_SEGMENTS; i += 1) {
    const point = shorePoint(i / SHORE_SEGMENTS * tau, offset, level);
    if (i === 0) ctx.moveTo(point.x, point.y);
    else ctx.lineTo(point.x, point.y);
  }
  ctx.closePath();
}

// Cache the static shore and move the viewport independently of canvas size.
// Cap zoom to preserve a boat-led view on very large displays and keep sprites visible on phones.
export function createRenderer(canvas, level = LEVELS[2]) {
  const ctx = canvas.getContext('2d');
  const landscape = { width: level.width * 1.44, height: level.height * 1.55 };
  const cacheScale = Math.min(0.5, 3900 / Math.max(landscape.width, landscape.height));
  const backdrop = document.createElement('canvas');
  // Keep the enlarged terrain cache within mobile canvas limits.
  backdrop.width = Math.ceil(landscape.width * cacheScale);
  backdrop.height = Math.ceil(landscape.height * cacheScale);
  const ground = backdrop.getContext('2d');
  ground.translate(backdrop.width / 2, backdrop.height / 2);
  ground.scale(cacheScale, cacheScale);
  const { plants, waves } = paintLandscape(ground, level, landscape);
  const camera = { x: 0, y: level.launch };
  let previousPond;

  const art = Object.fromEntries(['boat', 'weed', 'pads', ...bankAssets, 'rower-stroke', ...FLOWERS.map(flower => flower.art)].map(name => {
    const sprite = new Image();
    sprite.src = artURL(name);
    return [name, sprite];
  }));

  // Fit trimmed sprites to their world bounds, skipping items beyond the current camera crop.
  let halfWidth = 0;
  let halfHeight = 0;
  function visible(x, y, margin) {
    return Math.abs(x - camera.x) <= halfWidth + margin && Math.abs(y - camera.y) <= halfHeight + margin;
  }
  function stamp(name, x, y, width, height, rotation = 0) {
    const sprite = art[name];
    if (!sprite.naturalWidth) return;
    const scale = Math.min(width / sprite.naturalWidth, height / sprite.naturalHeight);
    const w = sprite.naturalWidth * scale;
    const h = sprite.naturalHeight * scale;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(rotation);
    ctx.drawImage(sprite, -w / 2, -h / 2, w, h);
    ctx.restore();
  }

  // The rower faces the stern (+y). Reach forward at the catch and rock
  // back during the drive. Solve two equal arm segments to each handle,
  // keeping elbows outside the ribs and folding them back at the finish.
  function drawRower(oars) {
    const [left, right] = oars.levels;
    const seat = -8.5 + (left + right) * 2.9;
    const twist = (right - left) * 0.32;
    ctx.save();
    ctx.translate(0, seat);
    ctx.rotate(Math.PI + twist);
    ctx.beginPath();
    ctx.ellipse(0, 0, 7.5, 10.5, 0, 0, tau);
    ctx.clip();
    stamp('rower-stroke', 0, -3, 41, 31);
    ctx.restore();

    for (const [index, side] of [-1, 1].entries()) {
      const { sweep } = oarGeometry(oars.levels[index]);
      const gripX = side * (OAR_LOCK.x + Math.cos(sweep) * OAR_GRIP);
      const gripY = OAR_LOCK.y + Math.sin(sweep) * OAR_GRIP;
      const shoulderX = side * 5.2 * Math.cos(twist);
      const shoulderY = seat + side * 5.2 * Math.sin(twist);
      const dx = gripX - shoulderX;
      const dy = gripY - shoulderY;
      const span = Math.hypot(dx, dy);
      const bend = Math.sqrt(Math.max(0, 7.35 ** 2 - span ** 2 / 4));
      const elbowX = shoulderX + dx / 2 + side * dy * bend / span;
      const elbowY = shoulderY + dy / 2 - side * dx * bend / span;
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#644b3e';
      ctx.lineWidth = 5.3;
      ctx.beginPath();
      ctx.moveTo(shoulderX, shoulderY);
      ctx.lineTo(elbowX, elbowY);
      ctx.lineTo(gripX, gripY);
      ctx.stroke();
      ctx.strokeStyle = '#f2e4c6';
      ctx.lineWidth = 3.8;
      ctx.beginPath();
      ctx.moveTo(shoulderX, shoulderY);
      ctx.lineTo(elbowX, elbowY);
      ctx.stroke();
      ctx.strokeStyle = '#dda67c';
      ctx.lineWidth = 3.1;
      ctx.beginPath();
      ctx.moveTo(elbowX, elbowY);
      ctx.lineTo(gripX, gripY);
      ctx.stroke();
    }
  }

  return function render(pond, oars, time, inWeeds, dt, rowing) {
    const width = canvas.clientWidth;
    const height = canvas.clientHeight;
    if (!width || !height) return;
    const density = Math.min(devicePixelRatio || 1, 2);
    const pixelWidth = Math.round(width * density);
    const pixelHeight = Math.round(height * density);
    if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }
    const zoom = Math.max(0.91, width / 1190, height / 700);
    halfWidth = width / (2 * zoom);
    halfHeight = height / (2 * zoom);
    const { boat } = pond;
    const follow = previousPond === pond ? 1 - Math.exp(-7 * dt) : 1;
    const lookAhead = Math.min(70, boat.speed * 0.36);
    camera.x += (boat.x + Math.sin(boat.angle) * lookAhead - camera.x) * follow;
    camera.y += (boat.y - Math.cos(boat.angle) * lookAhead - camera.y) * follow;
    previousPond = pond;
    ctx.setTransform(density * zoom, 0, 0, density * zoom,
      pixelWidth / 2 - camera.x * density * zoom, pixelHeight / 2 - camera.y * density * zoom);
    ctx.fillStyle = '#849260';
    ctx.fillRect(camera.x - halfWidth - 2, camera.y - halfHeight - 2, halfWidth * 2 + 4, halfHeight * 2 + 4);
    ctx.drawImage(backdrop, -backdrop.width / (2 * cacheScale), -backdrop.height / (2 * cacheScale),
      backdrop.width / cacheScale, backdrop.height / cacheScale);
    for (const plant of plants) {
      if (!visible(plant.x, plant.y, plant.size)) continue;
      const size = plant.art === 'pads' ? plant.size * 0.8 : plant.size;
      stamp(plant.art, plant.x, plant.y, size, size, plant.angle);
    }

    ctx.save();
    shorePath(ctx, level);
    ctx.clip();
    for (const [index, wave] of waves.entries()) {
      if (!visible(wave.x, wave.y, 45)) continue;
      const phase = (time * 0.28 + index * 0.37) % 1;
      ctx.strokeStyle = 'rgba(201,234,207,' + Math.sin(phase * Math.PI) * 0.33 + ')';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.ellipse(wave.x + 17 * phase, wave.y, wave.size + phase * 13, 3.5, 0, 0.13, 2.75);
      ctx.stroke();
    }
    for (const weed of pond.weeds) {
      if (visible(weed.x, weed.y, weed.radius * 1.6)) {
        stamp('weed', weed.x, weed.y, weed.radius * 2.55, weed.radius * 2.55, weed.angle);
      }
    }
    for (const flower of pond.flowers) {
      if (!visible(flower.x, flower.y, 60)) continue;
      const bob = lilyBob(flower, time);
      const size = flower.radius * 2.65;
      stamp(flower.kind.art, flower.x, flower.y + bob, size, size, flower.angle);
    }
    ctx.save();
    ctx.translate(boat.x, boat.y);
    ctx.rotate(boat.angle);
    ctx.scale(BOAT_LENGTH / 73, BOAT_LENGTH / 73);
    // Results retain the final speed and still sample replay gestures. Neither should disturb the water.
    const wakeSpeed = rowing ? boat.speed : 0;
    drawWake(ctx, wakeSpeed, time, inWeeds);
    stamp('boat', 0, 0, 44, 73);
    for (const [index, side] of [-1, 1].entries()) {
      drawOar(ctx, side, oars.levels[index], oars.immersion[index],
        rowing ? oars.thrust[index] : 0, oars.drag[index], wakeSpeed, time);
    }
    drawRower(oars);
    ctx.restore();

    // Keep the cord visible over moving blades.
    for (const flower of pond.flowers) {
      if (rowing && flower.alongside > 0) drawCord(ctx, flower, time);
    }

    for (const splash of pond.splashes) {
      ctx.globalAlpha = 1 - splash.age / 0.95;
      ctx.strokeStyle = '#fff5c4';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(splash.x, splash.y, 18 + splash.age * 55, 0, tau);
      ctx.stroke();
      ctx.fillStyle = '#fff2bc';
      ctx.font = 'bold 33px Georgia';
      ctx.textAlign = 'center';
      ctx.lineWidth = 5;
      ctx.strokeStyle = '#27473b';
      const label = '+' + splash.kind.points;
      const labelY = splash.y - 32 - splash.age * 48;
      ctx.strokeText(label, splash.x, labelY);
      ctx.fillText(label, splash.x, labelY);
    }
    ctx.restore();
  };
}

// Paint layered shallows and varied banks along the same curve used for boat collision.
function paintLandscape(ctx, level, landscape) {
  const random = seededRandom();
  const plants = [];
  const waves = [];
  const ground = ctx.createLinearGradient(-880, -610, 1050, 800);
  ground.addColorStop(0, '#a5a974');
  ground.addColorStop(0.5, '#8d9a66');
  ground.addColorStop(1, '#6c8057');
  ctx.fillStyle = ground;
  ctx.fillRect(-landscape.width / 2, -landscape.height / 2, landscape.width, landscape.height);
  for (const [offset, color] of [[43, '#96a477'], [25, '#c0ba83'], [11, '#c6c394'], [0, '#819e76']]) {
    shorePath(ctx, level, offset);
    ctx.fillStyle = color;
    ctx.fill();
  }
  const water = ctx.createRadialGradient(-320, -170, 42, 0, 0, 2340);
  water.addColorStop(0, '#488477');
  water.addColorStop(0.58, '#316c68');
  water.addColorStop(1, '#205454');
  shorePath(ctx, level, -11);
  ctx.fillStyle = water;
  ctx.fill();

  for (let i = 0; i < Math.min(240000, landscape.width * landscape.height / 180); i += 1) {
    const x = (random() - 0.5) * landscape.width;
    const y = (random() - 0.5) * landscape.height;
    ctx.fillStyle = i % 2 ? '#ffffca20' : '#152f3124';
    ctx.fillRect(x, y, 0.7 + random() * 4, 0.5 + random() * 2.1);
    if (i % 330 === 0 && Math.hypot(x, y) < shoreLimit(x, y, 30, level)) waves.push({ x, y, size: 10 + random() * 19 });
  }
  for (let i = 0; i < 710; i += 1) {
    const angle = random() * tau;
    const offset = -23 + random() * 68;
    const a = shorePoint(angle, offset, level);
    const b = shorePoint(angle + 0.006 + random() * 0.018, offset, level);
    ctx.strokeStyle = ['#e5dda183', '#597f639e', '#f7e4ac86', '#426849aa'][i % 4];
    ctx.lineWidth = 1 + random() * 2.4;
    ctx.beginPath();
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }
  for (let i = 0; i < 232; i += 1) {
    const angle = (i + random() * 0.8) / 232 * tau;
    const offset = i % 7 === 0 ? -17 : 16 + random() * 155;
    const position = shorePoint(angle, offset, level);
    plants.push({ ...position, angle, size: 48 + random() * (offset > 46 ? 124 : 45),
      art: offset < 0 ? 'pads' : offset < 46 ? 'rocks' : bankAssets[i % 2] });
  }
  plants.sort((a, b) => a.y - b.y);
  // Layer shallows, sand and grass around the collision radius. Seeded
  // shoreline details stay fixed as the camera crosses the pond.
  for (const { x, y, radius } of level.islands) {
    for (const [offset, color] of [[16, '#72a99577'], [6, '#a2b291'], [0, '#d7c993'], [-16, '#93a66b']]) {
      ctx.beginPath();
      ctx.arc(x, y, radius + offset, 0, tau);
      ctx.fillStyle = color;
      ctx.fill();
    }
    for (let i = 0; i < 28; i++) {
      const angle = i * 2.4;
      const rock = i < 12;
      const r = radius * (rock ? 0.88 + random() * 0.1 : Math.sqrt(random()) * 0.69);
      plants.push({ x: x + r * Math.cos(angle), y: y + r * Math.sin(angle),
        angle, art: rock ? 'rocks' : bankAssets[i % 2], size: (rock ? 39 : 86) + random() * 38 });
    }
  }
  return { plants, waves: waves.filter(wave => level.islands.every(island =>
    Math.hypot(wave.x - island.x, wave.y - island.y) > island.radius + 30)) };
}

// A moving stern leaves expanding arcs. Shorter streaks show resistance inside duckweed.
function drawWake(ctx, speed, time, inWeeds) {
  if (speed < 3) return;
  for (let i = 0; i < 5; i += 1) {
    const phase = (time * 1.4 + i / 5) % 1;
    ctx.strokeStyle = 'rgba(219,240,208,' + (1 - phase) * Math.min(speed / 95, 0.6) + ')';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.ellipse(0, 29 + phase * (inWeeds ? 39 : 70), 10 + phase * 31, 4 + phase * 12, 0, 0.2, Math.PI - 0.2);
    ctx.stroke();
  }
}

// Feather dry blades to a thin edge and show churn only at wet blades.
function drawOar(ctx, side, level, depth, thrust, brake, speed, time) {
  ctx.save();
  const { sweep } = oarGeometry(level);
  ctx.translate(side * OAR_LOCK.x, OAR_LOCK.y);
  ctx.scale(side, 1);
  ctx.rotate(sweep);

  if (depth > 0.15 && (speed > 6 || thrust > 0.08)) {
    const spread = (time * 15) % 6;
    const churn = Math.min(speed / 235 + thrust + brake, 1) * depth;
    ctx.strokeStyle = 'rgba(226,252,234,' + (0.2 + churn * 0.65) + ')';
    ctx.lineWidth = 1.4 + churn;
    ctx.beginPath();
    ctx.ellipse(42, 0, 12 + spread + thrust * 4, 5 + spread, 0, 0.15, tau - 0.15);
    ctx.stroke();
    if (thrust > 0.24) {
      ctx.beginPath();
      ctx.ellipse(46 + spread, 4, 14 + spread * 1.6, 7 + spread, 0, 0.4, 3.35);
      ctx.stroke();
    }
  }
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#4f392d';
  ctx.lineWidth = 4.6;
  ctx.beginPath();
  ctx.moveTo(OAR_GRIP, 0);
  ctx.lineTo(39, 0);
  ctx.stroke();
  ctx.strokeStyle = '#d4a369';
  ctx.lineWidth = 2.4;
  ctx.stroke();
  ctx.scale(1, 0.34 + 0.66 * depth);
  ctx.fillStyle = depth > 0.42 ? '#628c7e' : '#edb779';
  ctx.beginPath();
  ctx.moveTo(29, -2.5);
  ctx.quadraticCurveTo(37, -6, 47, -4.5);
  ctx.quadraticCurveTo(51, 0, 47, 4.5);
  ctx.quadraticCurveTo(37, 6, 29, 2.5);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function lilyBob(flower, time) {
  return Math.sin(time * 1.85 + flower.angle) * 2.3;
}

// Wind a pale cord clockwise from twelve. Short diagonal seams suggest
// twisted strands and the dark edge keeps the arc readable over white petals.
function drawCord(ctx, flower, time) {
  const radius = flower.radius + 9;
  const sweep = tau * flower.alongside / COLLECTION_SECONDS;
  ctx.save();
  ctx.translate(flower.x, flower.y + lilyBob(flower, time));
  drawProgressCord(ctx, radius, sweep / tau);
  ctx.restore();
}

// Share the flower's twisted cord with the start and recovery cues.
export function drawProgressCord(ctx, radius, progress) {
  const sweep = tau * progress;
  ctx.save();
  ctx.rotate(-Math.PI / 2);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.arc(0, 0, radius, 0, sweep);
  ctx.strokeStyle = '#263e3dcc';
  ctx.lineWidth = 9;
  ctx.stroke();
  ctx.strokeStyle = '#faf8ef';
  ctx.lineWidth = 6;
  ctx.stroke();
  ctx.strokeStyle = '#a8aaa2';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  for (let distance = 5; distance < sweep * radius; distance += 7) {
    ctx.rotate((distance === 5 ? 5 : 7) / radius);
    ctx.moveTo(radius - 2, -1.5);
    ctx.lineTo(radius + 2, 1.5);
  }
  ctx.stroke();
  ctx.restore();
}

const CHUNK = 32;
const RESOLUTION = 16;
const SIZE = CHUNK * RESOLUTION;
const CACHE_LIMIT = 128;

function hash(x, y, seed = 0) {
  let n = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ seed;
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function noise(x, y, scale, seed) {
  x /= scale; y /= scale;
  const ix = Math.floor(x), iy = Math.floor(y);
  const fx = x - ix, fy = y - iy;
  const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const a = hash(ix, iy, seed), b = hash(ix + 1, iy, seed);
  const c = hash(ix, iy + 1, seed), d = hash(ix + 1, iy + 1, seed);
  return (a + (b - a) * u) * (1 - v) + (c + (d - c) * u) * v;
}

// Original surface colors gain smooth world-space shading, clustered grains,
// and sparse curved grass tufts. Global coordinate hashing never wraps, so
// chunks are unique and stay identical when revisited or the camera turns.
// Only visible chunks are baked; a bounded LRU cache avoids per-frame RNG.
export class TerrainTextures {
  constructor() { this.cache = new Map(); }

  draw(ctx, surface) {
    const inverse = ctx.getTransform().inverse();
    const corners = [[0, 0], [ctx.canvas.width, 0], [0, ctx.canvas.height],
      [ctx.canvas.width, ctx.canvas.height]].map(([x, y]) => inverse.transformPoint({ x, y }));
    const minX = Math.floor(Math.min(...corners.map(p => p.x)) / CHUNK);
    const maxX = Math.floor(Math.max(...corners.map(p => p.x)) / CHUNK);
    const minY = Math.floor(Math.min(...corners.map(p => p.y)) / CHUNK);
    const maxY = Math.floor(Math.max(...corners.map(p => p.y)) / CHUNK);
    for (let y = minY; y <= maxY; y++) for (let x = minX; x <= maxX; x++) {
      const key = `${surface}:${x}:${y}`;
      let tile = this.cache.get(key);
      if (tile) this.cache.delete(key);
      else tile = this.createChunk(x, y, surface);
      this.cache.set(key, tile);
      // The gutter samples neighboring world coordinates to avoid filtering
      // seams during rotation and fractional-pixel camera movement.
      ctx.drawImage(tile, x * CHUNK - 1 / RESOLUTION, y * CHUNK - 1 / RESOLUTION,
        CHUNK + 2 / RESOLUTION, CHUNK + 2 / RESOLUTION);
    }
    while (this.cache.size > CACHE_LIMIT) this.cache.delete(this.cache.keys().next().value);
  }

  createChunk(cx, cy, surface) {
    const sand = surface === 'sand';
    const tile = document.createElement('canvas');
    tile.width = tile.height = SIZE + 2;
    const paint = tile.getContext('2d');
    const shading = document.createElement('canvas');
    shading.width = shading.height = 130;
    const shade = shading.getContext('2d');
    const data = shade.createImageData(130, 130);
    const base = sand ? [232, 212, 119] : [184, 217, 146];
    for (let py = 0; py < 130; py++) for (let px = 0; px < 130; px++) {
      const x = cx * CHUNK + (px - 0.5) / 4;
      const y = cy * CHUNK + (py - 0.5) / 4;
      // Sand combines broad drifts, smaller deposits, and fine mottling. Warped
      // coordinates break up regular noise contours without introducing tiles.
      const driftX = sand ? x + (noise(x, y, 18, 301) - 0.5) * 7 : x;
      const driftY = sand ? y + (noise(x, y, 18, 419) - 0.5) * 7 : y;
      const tone = sand
        ? (noise(driftX, driftY, 23, 71) - 0.5) * 30
          + (noise(driftX, driftY, 5.5, 927) - 0.5) * 19
          + (noise(x, y, 1.7, 823) - 0.5) * 7
        : (noise(x, y, 23, 71) - 0.5) * 13 + (noise(x, y, 4.5, 927) - 0.5) * 5;
      const dry = sand ? 0 : Math.max(0, noise(x, y, 11, 521) - 0.48) * 0.35;
      const i = (py * 130 + px) * 4;
      data.data[i] = base[0] + tone + dry * 48;
      data.data[i + 1] = base[1] + tone - dry * 5;
      data.data[i + 2] = base[2] + tone - dry * 27;
      data.data[i + 3] = 255;
    }
    shade.putImageData(data, 0, 0);
    paint.drawImage(shading, -3, -3, 520, 520);
    paint.setTransform(RESOLUTION, 0, 0, RESOLUTION, 1 - cx * SIZE, 1 - cy * SIZE);
    // Global feature cells include a margin so blades and ripples continue
    // across chunk boundaries. Positions and orientations vary independently.
    const spacing = sand ? 0.7 : 1.8;
    for (let gy = Math.floor((cy * CHUNK - 2) / spacing); gy <= (cy + 1) * CHUNK / spacing + 2; gy++) {
      for (let gx = Math.floor((cx * CHUNK - 2) / spacing); gx <= (cx + 1) * CHUNK / spacing + 2; gx++) {
        const x = (gx + hash(gx, gy, 11)) * spacing;
        const y = (gy + hash(gx, gy, 23)) * spacing;
        const r = hash(gx, gy, 37);
        const density = noise(x, y, sand ? 7 : 13, 153);
        if (r > (sand ? 0.35 + density * 0.6 : 0.10 + density * 0.58)) continue;
        paint.save(); paint.translate(x, y);
        paint.rotate(hash(gx, gy, 53) * Math.PI * 2);
        if (sand) {
          // Mix readable coarse flecks with finer grains. Independent hashes
          // vary grain size and brightness even within a single dense deposit.
          const coarse = hash(gx, gy, 89) < 0.16;
          const size = coarse ? 0.19 + hash(gx, gy, 67) * 0.16
            : 0.065 + hash(gx, gy, 67) * 0.10;
          const dark = hash(gx, gy, 97) < 0.57;
          paint.fillStyle = dark
            ? (coarse ? 'rgba(126,105,43,0.43)' : 'rgba(126,105,43,0.33)')
            : 'rgba(255,248,202,0.72)';
          paint.beginPath(); paint.ellipse(0, 0, size, size * 0.58, 0, 0, Math.PI * 2); paint.fill();
          if (coarse && dark) {
            paint.fillStyle = 'rgba(255,248,202,0.38)';
            paint.beginPath(); paint.ellipse(-size * 0.15, -size * 0.30,
              size * 0.65, size * 0.16, 0, 0, Math.PI * 2); paint.fill();
          }
          if (r < 0.055) {
            const length = 0.65 + density * 0.95;
            paint.beginPath(); paint.moveTo(-length / 2, 0);
            paint.quadraticCurveTo(0, 0.20, length / 2, 0);
            paint.strokeStyle = 'rgba(143,119,49,0.23)';
            paint.lineWidth = 0.065; paint.stroke();
            paint.beginPath(); paint.moveTo(-length / 2, -0.10);
            paint.quadraticCurveTo(0, 0.10, length / 2, -0.10);
            paint.strokeStyle = 'rgba(255,248,202,0.38)';
            paint.stroke();
          }
        } else {
          const length = 0.35 + hash(gx, gy, 79) * 0.65;
          for (let blade = 0; blade < 3; blade++) {
            const bend = (blade - 1) * 0.25;
            paint.beginPath(); paint.moveTo(bend * 0.15, 0.12);
            paint.quadraticCurveTo(bend * 0.25, -length * 0.55, bend, -length * (blade === 1 ? 1 : 0.72));
            paint.strokeStyle = blade === 1 ? 'rgba(221,235,166,0.72)' : 'rgba(99,140,73,0.47)';
            paint.lineWidth = blade === 1 ? 0.075 : 0.09;
            paint.lineCap = 'round'; paint.stroke();
          }
        }
        paint.restore();
      }
    }
    return tile;
  }
}

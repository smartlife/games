import { pads } from './game.js';

// Clockwise from the upper right. Keep chart IDs independent of geometry.
const fields = [6, 4, 2, 1, 8, 3, 5, 7].map((pad, i) => {
  const angle = (i + .5) * Math.PI / 4;
  return { pad, x: Math.sin(angle), y: -Math.cos(angle) };
});
const orbit = .675;
const bell = x => Math.exp(-x * x);

// Form a single pressed steel surface with eight oval bowls, inward dimples,
// a raised central ding and a rolled double lip. Units are shell radii.
function surface(x, y, sample) {
  const r = Math.sqrt(x * x + y * y);
  let z = .435 * Math.max(0, 1 - r * r) ** .76;
  let patina = 0;
  let trim = 0;
  if (r < .39) {
    z += .113 * Math.exp(-((r / .169) ** 3)) - .038 * bell((r - .222) / .054);
    patina = .88 * bell(r / .17);
    trim = bell((r - .295) / .003) + bell((r - .306) / .002);
  } else if (r < .955) {
    const index = (Math.floor(Math.atan2(x, -y) * 4 / Math.PI) + 8) % 8;
    const field = fields[index];
    const radial = (x * field.x + y * field.y - orbit) / .222;
    const tangent = (x * field.y - y * field.x) / .237;
    const d = Math.sqrt(radial * radial + tangent * tangent);
    const bowl = Math.exp(-(d ** 6) * 2.1);
    z += (.052 * radial - .021) * bowl - .061 * bell(d / .31) - .009 * bell((d - .93) / .09);
    patina = .43 * bowl + .49 * bell(d / .34);
    trim = .64 * bell((d - .979) / .013);
  } else {
    z += .014 * bell((r - .983) / .009) - .009 * bell((r - .963) / .005);
    trim = bell((r - .983) / .008);
  }
  sample.z = z;
  sample.patina = patina;
  sample.trim = trim;
}

// Shade the rotated surface normal with broad studio softboxes, a copper
// edge light and fine hammered grain. Only rebuild on view changes.
function shade(pixels, offset, nx, ny, nz, point, x, y) {
  const length = Math.hypot(nx, ny, nz);
  nx /= length;
  ny /= length;
  nz /= length;
  const key = bell((nx + .31) / .36) * bell((ny + .32) / .22);
  const strip = bell((nx + .46 + ny * .32) / .076) * bell((ny + .18) / .43);
  const edge = bell((nx - .49 + ny * .18) / .14) * bell((ny - .13) / .48);
  const rim = bell((nz - .55) / .105);
  const grain = Math.sin(x * 1743 + y * 3267) * 9156;
  const noise = (grain - Math.floor(grain) - .5) * 12;
  const light = .38 + .46 * nz - .35 * ny + .43 * key;
  const gold = point.patina * light + point.trim;
  const shine = key * 65 + strip * 104 + rim * 48 + noise;
  pixels[offset] = 36 * light + 126 * gold + shine + 137 * edge;
  pixels[offset + 1] = 67 * light + 69 * gold + shine + 84 * edge;
  pixels[offset + 2] = 82 * light + 11 * gold + shine + 39 * edge;
  pixels[offset + 3] = 255;
}

// Orthographic scan conversion. Walk each meridian from back to front,
// filling projected spans in depth order, including the lower shell.
export function makeShell(width, height, degrees, rotation) {
  const tilt = degrees * Math.PI / 180;
  const yaw = rotation * Math.PI / 180;
  const c = Math.cos(tilt), s = Math.sin(tilt);
  const u = Math.cos(yaw), v = Math.sin(yaw);
  const radius = Math.min(width * .481, height * .422 / Math.max(.85, c));
  const center = height * .536;
  const canvas = document.createElement('canvas');
  const size = Math.min(1200, Math.ceil(radius * 2 * devicePixelRatio));
  canvas.width = canvas.height = size;
  const context = canvas.getContext('2d');
  const image = context.createImageData(size, size);
  const point = {}, right = {}, down = {};
  const step = 2 / size;
  for (let column = 0; column < size; column++) {
    const x = (column + .5) * step - 1;
    const extent = Math.sqrt(1 - x * x);
    const bottom = Math.floor((1 + extent * Math.hypot(c, .34 * s)) / step);
    for (let row = Math.floor((1 + extent * c) / step) - 1; row <= bottom; row++) {
      shade(image.data, (row * size + column) * 4, x, extent, .16, { patina: 0, trim: 0 }, x, row);
    }
    let previous = Math.floor((1 - extent * c) / step) - 1;
    for (let y = -extent; ; y = Math.min(extent, y + step)) {
      const a = x * u + y * v, b = y * u - x * v;
      surface(a, b, point);
      surface(a + .001, b, right);
      surface(a, b + .001, down);
      const dx = (point.z - right.z) * 1000;
      const dy = (point.z - down.z) * 1000;
      const slope = dx * v + dy * u;
      const row = Math.floor((1 + y * c - point.z * s) / step);

      for (let j = previous + 1; j <= row; j++) {
        shade(image.data, (j * size + column) * 4, dx * u - dy * v,
          slope * c - s, slope * s + c, point, a, b);
      }
      previous = row;
      if (y === extent) break;
    }
  }
  context.putImageData(image, 0, 0);
  pads.forEach((pad, i) => {
    const field = fields.find(item => item.pad === i);
    const x = field ? field.x * orbit : 0;
    const y = field ? field.y * orbit : 0;
    surface(x, y, point);
    pad.x = .5 + radius * (x * u - y * v) / width;
    pad.y = (center + radius * ((x * v + y * u) * c - point.z * s)) / height;
  });
  return { canvas, radius, center };
}

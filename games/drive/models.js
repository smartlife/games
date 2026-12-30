import * as T from './vendor/three.module.min.js';

export const paints = [0xff500b, 0x21dacc, 0x9856fc, 0xffcd18];
const materials = new Map();
const cube = new T.BoxGeometry();
const tube = new T.CylinderGeometry(1, 1, 1, 24);

// Share solid materials so repeated roadside shapes can use one instanced draw.
export function mesh(parent, geometry, color, x = 0, y = 0, z = 0) {
  if (typeof color === 'number' && !materials.has(color)) {
    materials.set(color, new T.MeshLambertMaterial({ color }));
  }
  const m = new T.Mesh(geometry, materials.get(color) ?? color);
  parent.add(m);
  m.position.set(x, y, z);
  return m;
}

export function box(parent, color, x, y, z, w, h, d) {
  const m = mesh(parent, cube, color, x, y, z);
  m.scale.set(w, h, d);
  return m;
}

export function cylinder(parent, color, x, y, z, radius, height) {
  const m = mesh(parent, tube, color, x, y, z);
  m.scale.set(radius, height, radius);
  return m;
}

export function texture(w, h, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext('2d'));
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  return map;
}

// Stitch contoured transverse sections from nose to tail. Separate panels
// keep the roof, glass, flared fenders and lower valance visually distinct.
function shell(parent, paint, sections) {
  const vertices = [], indices = [];
  for (const [z, width, bottom, top, crown] of sections) {
    for (const [x, y] of [[-0.86, bottom], [-1, bottom + 0.1], [-1, top - 0.09],
      [-0.93, top], [-0.74, top + crown], [0, top + crown * 1.15],
      [0.74, top + crown], [0.93, top], [1, top - 0.09], [1, bottom + 0.1], [0.86, bottom]]) {
      vertices.push(x * width, y, z);
    }
  }
  for (let i = 11; i < vertices.length / 3; i++) {
    const j = i % 11 === 10 ? i - 10 : i + 1;
    indices.push(i - 11, i, j, j, j - 11, i - 11);
  }
  const end = vertices.length / 3 - 11;
  for (let i = 1; i < 10; i++) indices.push(0, i, i + 1, end, end + i + 1, end + i);
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return mesh(parent, geometry, paint);
}

const trim = 0x141528, metal = 0x8994a9;
const tire = new T.CylinderGeometry(0.365, 0.365, 0.34, 32);
const arch = new T.TorusGeometry(0.385, 0.035, 6, 28, Math.PI);
const rim = new T.TorusGeometry(0.255, 0.018, 6, 32);

// Steering pivots stay independent of rotating wheels and sprung bodywork.
function wheel(root, side, z, simple) {
  const pivot = new T.Group(), spin = new T.Group();
  root.add(pivot);
  pivot.position.set(side * 0.92, 0.365, z);
  pivot.add(spin);
  mesh(spin, tire, 0x10111a).rotation.z = Math.PI / 2;
  cylinder(spin, trim, side * 0.175, 0, 0, 0.264, 0.02).rotation.z = Math.PI / 2;
  mesh(spin, rim, metal, side * 0.192).rotation.y = Math.PI / 2;
  for (let i = 0; i < (simple ? 3 : 5); i++) {
    box(spin, metal, side * 0.19, 0, 0, 0.035, 0.52, 0.034).rotation.x = i * Math.PI / (simple ? 3 : 5);
  }
  cylinder(spin, trim, side * 0.21, 0, 0, 0.078, 0.04).rotation.z = Math.PI / 2;
  return { pivot, spin, front: z < 0 };
}

const contact = new T.MeshBasicMaterial({
  map: texture(128, 128, ctx => {
    const shade = ctx.createRadialGradient(64, 64, 23, 64, 64, 64);
    shade.addColorStop(0, '#100e21f5');
    shade.addColorStop(0.65, '#100e21a0');
    shade.addColorStop(1, '#100e2100');
    ctx.fillStyle = shade;
    ctx.fillRect(0, 0, 128, 128);
  }), transparent: true, depthWrite: false
});

const plate = new T.MeshBasicMaterial({map: texture(256, 64, ctx => {
  ctx.fillStyle = '#fff4cf';
  ctx.fillRect(0, 0, 256, 64);
  ctx.fillStyle = '#182138';
  ctx.font = '900 48px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('AURORA', 128, 50);
})});

// Original rear-engine sports coupe. Local forward is -Z, up is +Y.
export function makeCar(id, envMap) {
  const root = new T.Group(), body = new T.Group();
  root.add(body);
  const paint = new T.MeshPhongMaterial({color: paints[id], specular: 0xffe6ba, shininess: 50,
    envMap, combine: T.MixOperation, reflectivity: 0.19, side: T.DoubleSide});
  const glass = new T.MeshPhongMaterial({color: 0x131935, envMap, combine: T.MixOperation,
    reflectivity: 0.48, side: T.DoubleSide});
  const lights = new T.MeshBasicMaterial({color: 0xff1e32});
  const wheels = [];
  mesh(root, new T.PlaneGeometry(3.8, 6.6), contact, 0, 0.06, 0).rotation.x = -Math.PI / 2;
  shell(body, paint, [
    [-2.27,0.85,0.19,0.48,0.04], [-2,0.99,0.18,0.68,0.01],
    [-1.42,1.02,0.48,0.83,-0.06], [-0.85,0.95,0.2,0.8,0.035],
    [0.53,0.96,0.22,0.83,0.04], [1.39,1.055,0.47,0.94,-0.06],
    [1.98,1.02,0.23,0.9,0.015], [2.24,0.94,0.28,0.81,0.025]
  ]);
  shell(body, glass, [
    [-1.03,0.83,0.71,0.86,0.01], [-0.28,0.715,0.8,1.244,0.05],
    [0.52,0.72,0.8,1.26,0.045], [1.56,0.87,0.79,0.92,0.015]
  ]);
  shell(body, paint, [[-0.31,0.71,1.19,1.255,0.06],[0.22,0.73,1.21,1.285,0.055],[0.61,0.73,1.2,1.26,0.04]]);
  box(body, trim, 0, 0.22, 2.08, 1.91, 0.21, 0.36);
  box(body, trim, 0, 0.66, 2.22, 1.85, 0.25, 0.09);
  box(body, lights, 0, 0.705, 2.273, 1.69, 0.028, 0.012);
  box(body, trim, 0, 0.17, -2.07, 1.98, 0.09, 0.52);
  box(body, trim, 0, 0.33, -2.265, 1.5, 0.18, 0.04);
  box(body, plate, 0, 0.415, 2.26, 0.52, 0.135, 0.03);
  for (let i = -3; i <= 3; i++) {
    box(body, 0x0c0e1c, i * 0.15, 0.18, 2.22, 0.034, 0.16, 0.21);
  }
  for (let i = 0; i < 5; i++) {
    box(body, trim, 0, 1.18 - i * 0.055, 1.01 + i * 0.16, 1.45, 0.035, 0.095).rotation.x = 0.28;
  }
  for (const s of [-1, 1]) {
    wheels.push(wheel(root, s, -1.42, id), wheel(root, s, 1.39, id));
    for (const z of [-1.42, 1.39]) {
      mesh(body, arch, paint, s*1.057, 0.365, z).rotation.y = Math.PI/2;
    }
    box(body, trim, s * 0.947, 0.208, 0, 0.13, 0.12, 2.1);
    box(body, trim, s * 0.93, 0.53, 0.61, 0.12, 0.31, 0.52).rotation.x = -0.3;
    box(body, paint, s * 0.78, 1.09, 1.03, 0.13, 0.105, 1.26).rotation.x = 0.34;
    box(body, trim, s * 0.91, 0.92, -0.56, 0.39, 0.05, 0.08);
    box(body, paint, s * 1.1, 0.97, -0.55, 0.23, 0.115, 0.2);
    box(body, glass, s * 1.1, 0.97, -0.44, 0.19, 0.08, 0.02);
    box(body, lights, s * 0.605, 0.626, 2.276, 0.478, 0.051, 0.02);
    box(body, lights, s * 0.84, 0.665, 2.276, 0.035, 0.11, 0.02);
    box(body, 0xffffdf, s * 0.65, 0.58, -2.166, 0.41, 0.055, 0.155).rotation.x = -0.58;
    for (const x of [0.635, 0.809]) {
      cylinder(body, metal, s*x, 0.268, 2.255, 0.087, 0.17).rotation.x = Math.PI / 2;
      cylinder(body, 0x070717, s*x, 0.268, 2.346, 0.065, 0.01).rotation.x = Math.PI / 2;
    }
    box(body, trim, s * 0.65, 1, 1.92, 0.055, 0.23, 0.14).rotation.x = 0.25;
    box(body, paint, s * 1.04, 1.1, 1.99, 0.04, 0.16, 0.38);
  }
  box(body, trim, 0, 1.11, 1.97, 2.09, 0.058, 0.29).rotation.x = -0.13;
  return { root, body, wheels, lights };
}

// Follow road grade with the axles, then apply weight transfer only to the chassis.
export function poseCar(model, car, course) {
  const p = course.at(car.s, car.x);
  model.root.position.set(p.x, p.y, p.z);
  model.root.rotation.set(p.grade, -p.yaw - car.heading, 0, 'YXZ');
  model.body.rotation.set(car.pitch, 0, car.roll);
  model.body.position.y = car.lift;
  model.lights.color.set(car.pedal < 0 ? 0xff9c87 : 0xff1236);
  for (const { pivot, spin, front } of model.wheels) {
    if (front) pivot.rotation.y = -car.angle;
    spin.rotation.x = -car.s / 0.365;
  }
}

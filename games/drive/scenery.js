import * as T from './vendor/three.module.min.js';
import { box, cylinder, mesh, texture } from './models.js';

const stone = new T.DodecahedronGeometry(1);
const cone = new T.ConeGeometry(1, 1, 10);
const sail = new T.BufferGeometry();
sail.setAttribute('position', new T.Float32BufferAttribute([0,0,0, 0,0,6, 0,10,0], 3));
sail.computeVertexNormals();
const canvas = new T.MeshBasicMaterial({color: 0xfff5da, side:T.DoubleSide});
const roof = new T.ConeGeometry(1, 1, 4);
const tower = new T.CylinderGeometry(1.7, 2.7, 14, 20);
const bark = 0x845043, ivory = 0xffefce, red = 0xff3824, dark = 0x213050;
const leaf = new T.BufferGeometry();

// Fold and arch the palm frond so each side catches a different light.
function frond() {
  const points = [], faces = [];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10, w = (i % 2 ? 0.68 : 0.46) * Math.sin(t * Math.PI);
    const y = 4.6 * t - 5.5 * t * t;
    points.push(4.2*t, y-0.24, -w, 4.2*t, y, 0, 4.2*t, y-0.24, w);
    const j = i * 3;
    if (i) faces.push(j-3,j-2,j, j-2,j+1,j, j-2,j-1,j+1, j-1,j+2,j+1);
  }
  leaf.setAttribute('position', new T.Float32BufferAttribute(points,3));
  leaf.setIndex(faces);
  leaf.computeVertexNormals();
}
frond();
const greens = [0x127554, 0x369951, 0x91bd38].map(color =>
  new T.MeshLambertMaterial({color, side:T.DoubleSide}));

function palm(group) {
  for (let i = 0; i < 8; i++) {
    cylinder(group, i % 2 ? bark : 0x995339, Math.sin(i*0.4)*0.53, i+0.48, 0, 0.29-i*0.016, 1.1)
      .rotation.z = -0.22 * Math.cos(i*0.4);
  }
  for (let i = 0; i < 13; i++) {
    mesh(group, leaf, greens[i%3], 0, 7.98, 0).rotation.set(0,i*2.4,(i%3-1)*0.42,'YXZ');
  }
}

function pine(group) {
  cylinder(group, bark, 0, 1.6, 0, 0.21, 3.2);
  for (let j = 0; j < 4; j++) {
    mesh(group, cone, [0x164848,0x116052,0x197453,0x459952][j], 0, 2.7+j*1.32).scale.set(2-j*0.29,3.8,2-j*0.29);
  }
}

function villa(group, i) {
  const h = 6 + (i % 3) * 3;
  box(group, [0xffd3a3,0xfba478,0xfff7ce][i%3], 0,h/2-1,0,10,h+2,11);
  const top = mesh(group, roof, 0xc7472f, 0,h+1.4);
  top.scale.set(8.3,3,8.8);
  top.rotation.y = Math.PI / 4;
  for (let j = 1.6; j < h; j += 3) {
    for (const x of [-3,0,3]) {
      box(group, dark, x,j,5.52,1.6,1.9,0.11);
      box(group, 0x286977, -5.01,j,x,0.15,1.9,1.6);
      box(group, ivory, -5.24,j-1,x,0.86,0.18,2.2);
    }
  }
}

function lighthouse(group) {
  mesh(group,stone,0x865c58,0,-6).scale.set(12,8,11);
  mesh(group,tower,ivory,0,8);
  cylinder(group,red,0,9,0,2.25,3);
  cylinder(group,red,0,15,0,2.65,1);
  cylinder(group,dark,0,16.9,0,1.74,2.8);
  cylinder(group,0xffc031,0,17,0,1.78,1.6);
  mesh(group,cone,red,0,19.1).scale.set(2.5,2,2.5);
  for (let i = 0; i < 5; i++) box(group,dark,0,3+i*2.4,2.6-i*0.17,0.62,1,0.25);
}

function yacht(group) {
  mesh(group,stone,ivory).scale.set(1.8,1.3,7);
  cylinder(group,dark,0,6,0,0.08,12);
  mesh(group,sail,canvas,0,1.8);
  mesh(group,sail,canvas,0,1.8,-0.25).scale.set(1,0.85,-0.8);
}

// Batch repeated scenery by geometry and material to limit draw calls.
function batch(group, scene) {
  const batches = new Map();
  group.updateMatrixWorld();
  group.traverse(obj => {
    if (!obj.isMesh) return;
    const key = obj.geometry.id + '/' + obj.material.id;
    if (!batches.has(key)) batches.set(key, []);
    batches.get(key).push(obj);
  });
  for (const objects of batches.values()) {
    const first = objects[0];
    const instances = new T.InstancedMesh(first.geometry,first.material,objects.length);
    objects.forEach((o,i) => instances.setMatrixAt(i,o.matrixWorld));
    scene.add(instances);
  }
}

// Place each structure in the road's local frame, including twin bridge pylons.
export function scenery(scene, course) {
  const group = new T.Group();
  const bridgeColor=course.golden?0xffaf20:course.dusk?0x22bbcc:red;
  for (const obj of course.objects) {
    const { kind, from, to = from, spacing = 1, side, offset } = obj;
    for (let s = from, i = 0; s <= Math.min(to,course.length); s += spacing, i++) {
      const local = new T.Group();
      const span = course.at(s).half + course.shoulder + offset;
      const p = course.at(s, kind === 'bridge' ? 0 : side * span);
      local.position.set(p.x,kind === 'yacht' ? 0 : p.y-0.3,p.z);
      local.rotation.y = -p.yaw;
      group.add(local);
      if (kind === 'palm' || kind === 'pine') {
        local.scale.setScalar(0.95 + 0.25*Math.sin(i*4.1));
        local.rotation.y += i*1.7;
        if (kind === 'palm') palm(local);
        else pine(local);
      } else if (kind === 'villa') villa(local,i);
      else if (kind === 'lighthouse') lighthouse(local);
      else if (kind === 'yacht') yacht(local);
      else if (kind === 'rock') {
        const h = 11 + 6 * Math.sin(i*0.67);
        mesh(local,stone,i % 2 ? 0x966052 : 0xb7795c,0,0).scale.set(10,h,12);
        mesh(local,stone,0x688f41,0,h*0.67).scale.set(9,h*0.5,10);
      } else if (kind === 'bridge') {
        for (const k of [-1,1]) {
          box(local,bridgeColor,k*span,3,0,1.55,36,2);
          for (let j = -3; j <= 3; j++) {
            if (!j) continue;
            // Attach to the actual curved deck instead of an imaginary straight span.
            const end = s + j*6;
            const anchor = course.at(end,k*(course.at(end).half+course.shoulder+0.3));
            const base = new T.Vector3(anchor.x,anchor.y,anchor.z);
            const tip = new T.Vector3(k*span,19,0).applyQuaternion(local.quaternion).add(local.position);
            const delta = tip.clone().sub(base);
            const cable = box(group,ivory,0,0,0,0.12,delta.length(),0.12);
            cable.position.lerpVectors(base,tip,0.5);
            cable.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),delta.normalize());
          }
        }
        for (const y of [11,19]) box(local,bridgeColor,0,y,0,2*span,1.6,2);
      }
    }
  }
  // Banks of coastal hills beyond the near cliffs leave the sea side open.
  for (let i = 0; i < Math.ceil(course.length/39)+5; i++) {
    let x = i % 3 ? 246 + 81*Math.sin(i) : -550 + 75*Math.cos(i);
    const h = 38 + 68 * (0.5 + 0.5*Math.sin(4*i));
    // Keep the entire hill footprint clear of asphalt, rails and chase camera.
    const z=130-i*39;
    for (const p of course.table) {
      if (Math.abs(p.z-z)>150) continue;
      x=i%3 ? Math.max(x,p.x+145) : Math.min(x,p.x-145);
    }
    mesh(group,stone,i%2 ? 0x586389 : 0x7c7084,x,-12,z).scale.set(120,h,130);
  }
  for (const s of [39, 188, 319, 502, 673, 847, 940, 1240, 1435, 1638, 1880, 2040]) {
    for (const side of [-1,1]) {
      const p = course.at(s,(course.at(s).half + course.shoulder + 0.5)*side);
      const flag = new T.Group();
      flag.position.set(p.x,p.y,p.z);
      flag.rotation.y = -p.yaw - side*0.35;
      group.add(flag);
      cylinder(flag,dark,0,2.6,0,0.047,5.2);
      box(flag,side < 0 ? 0xff4c13 : 0x00cdc1,0,3.6,0,0.84,3.4,0.06);
      for (let j = 0; j < 3; j++) box(flag,ivory,0,4.1-j*0.34,0.034,0.845,0.15,0.02).rotation.z = -0.38;
    }
  }
  batch(group,scene);
  gantry(scene,course,27,'HORIZON  //  DRIVE');
  gantry(scene,course,course.length,'FINISH');
}

function gantry(scene,course,s,label) {
  const p = course.at(s), span = p.half + course.shoulder + 0.6;
  const frame = new T.Group();
  frame.position.set(p.x,p.y,p.z);
  frame.rotation.y = -p.yaw;
  scene.add(frame);
  for (const k of [-1,1]) {
    box(frame,dark,k*span,3.4,0,0.85,7.3,0.94);
    box(frame,red,k*span,2.5,0,0.91,4,1);
  }
  box(frame,dark,0,6.8,0,span*2+1.2,2.15,1);
  const map = texture(1024,112,ctx=>{
    ctx.fillStyle = '#11182a';
    ctx.fillRect(0,0,1024,112);
    ctx.fillStyle = '#fff9de';
    ctx.font = 'italic 1000 72px sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(label,512,82,770);
    for (let i = 0; i < 16; i++) {
      for (const x of [0,912]) if ((i+Math.floor(i/4))%2) ctx.fillRect(x+i%4*28,Math.floor(i/4)*28,28,28);
    }
  });
  mesh(frame,new T.PlaneGeometry(span*2+1,2.08),new T.MeshBasicMaterial({map}),0,6.8,0.51);
}

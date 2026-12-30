import * as T from './three.module.min.js';
import { createMotion } from './presentation.js';

const fur = 0xf58a2a, cream = 0xffedc7, cocoa = 0x743619;
const ball = new T.SphereGeometry(1, 24, 16);
const colors = new Map();


function group(parent, x = 0, y = 0, z = 0) {
  const node = new T.Group();
  parent.add(node);
  node.position.set(x, y, z);
  return node;
}

function mesh(parent, shape, color, x, y, z) {
  if (!colors.has(color)) colors.set(color, new T.MeshPhongMaterial({color, specular: 0x100b08}));
  const node = new T.Mesh(shape, colors.get(color));
  node.position.set(x, y, z);
  parent.add(node);
  return node;
}

function oval(parent, color, x, y, z, w, h, depth, angle = 0) {
  const node = mesh(parent, ball, color, x, y, z);
  node.scale.set(w, h, depth);
  node.rotation.z = angle;
  return node;
}

// Shape the silhouette by varying the width of horizontal rings.
function tapered(taper) {
  const geometry = ball.clone();
  const vertices = geometry.attributes.position;
  for (let i = 0; i < vertices.count; i++) {
    const factor = 1 - taper * vertices.getY(i);
    vertices.setX(i, vertices.getX(i) * factor);
    vertices.setZ(i, vertices.getZ(i) * factor);
  }
  geometry.computeVertexNormals();
  return geometry;
}

function curve(parent, color, radius, points) {
  const path = new T.CatmullRomCurve3(points.map(p => new T.Vector3(...p)));
  return mesh(parent, new T.TubeGeometry(path, 24, radius, 8), color, 0, 0, 0);
}

// Sample closed rings from bottom to top. Use a shared seam so the light
// wraps continuously around the muzzle, ears, vest and curved tail.
function sculpt(parent, surface, rows = 80, columns = 112) {
  const positions = [], pigments = [], indices = [];
  const paint = new T.Color();
  const tint = new T.Color();
  const blend = (color, weight) => paint.lerp(tint.set(color), T.MathUtils.clamp(weight, 0, 1));
  for (let row = 0; row <= rows; row++) {
    for (let j = 0; j < columns; j++) {
      const angle = j * 2 * Math.PI / columns;
      const point = surface(row / rows, Math.sin(angle), Math.cos(angle), paint, blend);
      positions.push(...point);
      const grain = 1 + .045*Math.sin(row*31+j*73+Math.cos(j*5+row*13)*32);
      pigments.push(paint.r*grain, paint.g*grain, paint.b*grain);
      if (row === rows) continue;
      const a = row * columns + j;
      const b = row * columns + (j + 1) % columns;
      indices.push(a, b, a+columns, b, b+columns, a+columns);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setIndex(indices);
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new T.Float32BufferAttribute(pigments, 3));
  geometry.computeVertexNormals();
  const object = new T.Mesh(geometry, new T.MeshLambertMaterial({vertexColors:true}));
  parent.add(object);
  return object;
}

const bell = x => Math.exp(-x*x);

// The cheek mask follows the sculpted nose all the way around the face.
// Soft blush and warm ear linings are part of the surface, including in profile.
function makeHead(parent) {
  const head = group(parent, 0, 270, 10);
  const ears = [], eyes = [];
  sculpt(head, (t,s,c,paint,blend) => {
    const v = 2*t-1;
    const y = 70*v;
    const ring = Math.sqrt(1-v*v);
    const x = 82*ring*s*(1-.12*v+.10*bell((v+.34)*4)*s*s+.055*bell((v+.36)*20)*s**8+.033*bell((v+.49)*24)*s**8);
    const muzzle = bell(x/28)*bell((y+19)/23)*Math.max(c,0);
    const z = 64*ring*c + 22*muzzle;
    paint.set(0xf47c20);
    blend(0xffb74b, .65*bell(x/55)*bell((y-27)/40));
    const line = -21 + 16*bell(x/22) + 5*bell((Math.abs(x)-63)/21);
    blend(0xffefcc,(line-y+1.3)/2.6 * Math.max(0,Math.min(1,(c+.45)*3)));
    blend(0xff796a,.8*bell((Math.abs(x)-48)/12)*bell((y+15)/6)*Math.max(0,c)*1.35);
    return [x,y,z];
  }, 124, 160);
  for (const side of [-1,1]) {
    const ear = group(head, side*46, 34, -10);
    ears.push(ear);
    sculpt(ear,(t,s,c,paint,blend)=>{
      const width = 33*Math.pow(1-t,.55)*(1+.23*Math.sin(Math.PI*t));
      paint.set(0xf2822b);
      blend(0x743224, (t-.76)*3);
      blend(0xffdfac, Math.min((.72-Math.abs(s))*18,(.81-t)*35,c*4));
      blend(0xf6a077, .95*bell((t-.58)/.35)*bell(s/.53)*Math.max(c,0));
      return [s*width, t*83-12, c*width*.55];
    },48,64);
    const eye=group(head,side*32,0,59);
    eye.rotation.y=side*.32;
    eyes.push(eye);
    oval(eye,0x442019,0,0,0,8.7,12,4.4);
    oval(eye,0x2c1718,0,1,1,8,10.3,4);
    oval(eye,0xfff9e9,-2.4,5,4.8,2.55,2.55,1);
    oval(eye,0xf2b379,2.5,-5,4.3,1.2,1.2,.7);
    curve(head,0xb34e1e,1.35,[[side*24,20,60],[side*28,22,59],[side*32,22.5,57],[side*37,21,55]]);
  }
  // Soft swept forelock follows the crown.
  for (const i of [-1,0,1]) {
    const tuft = mesh(head,tapered(.52),0xff982f,i*9,66,9);
    tuft.scale.set(9,12-i*2,9);
    tuft.rotation.z = -.85;
  }
  const nose = mesh(head,tapered(-.38),0x462222,0,-16,83);
  nose.scale.set(10,7,6);
  oval(head,0xb97a5b,-2.5,-13.5,88,3,1.2,1);
  curve(head,0x7b3821,1.5,[[-15,-29,73],[-9,-33,74],[0,-35,74],[9,-33,74],[15,-29,73]]);
  return {head,eyes,ears};
}

// A single flared waistcoat hugs the round belly. The V opens onto cream
// chest fur, with olive edging, a curved lower hem and two brass buttons.
function dress(body,scene) {
  sculpt(body,(t,s,c,paint,blend)=>{
    const v=2*t-1;
    const radius= Math.sqrt(1-v*v)*(1-.23*v+.19*bell((v-.69)/.24));
    const x=54*s*radius, y=124+91*v;
    paint.set(fur);
    blend(cream,(.84-Math.abs(s))*14*Math.max(c,0));
    return [x,y,44*c*radius];
  });
  sculpt(body,(t,s,c,paint,blend)=>{
    const front=Math.max(c,0);
    const edge=11*bell(s/.17)*front;
    const hem=76+edge+4*s*s;
    const top=195-53*Math.max(0,1-Math.abs(s)*1.48)*front;
    const y=hem+(top-hem)*t;
    const radius=65-22*((y-76)/114)+6*bell((y-133)/30);
    const x=radius*s;
    paint.set(0x7b9844);
    blend(0x476d38,.7*(1-t));
    blend(0x345834,Math.max(1-(y-hem)/4,1-(top-y)/5));
    blend(0x3c6232,(1-Math.abs(x+5)/2)*front);
    blend(0xbaca72,.8*bell((y-hem-6)/1.2));
    return [x,y,c*radius*.9];
  },88,128);
  for (const y of [102,128]) {
    const z=(65-22*((y-76)/114)+6*bell((y-133)/30))*.9;
    oval(body,0x624225,2,y,z,5.5,5.5,3);
    oval(body,0xffc95d,2,y+.8,z+2,4.4,4.4,2);
  }
  for(const side of [-1,1]){
    // Follow the front of the waistcoat so the pockets stay flush.
    const seam = [];
    for (const dx of [24,29,34,39,44]) {
      const y = 111 + (dx-34)**2/35;
      const r = 65-22*((y-76)/114)+6*bell((y-133)/30);
      seam.push([side*dx,y,.9*Math.sqrt(r*r-dx*dx)]);
    }
    curve(body,0x38562b,1.8,seam);
    oval(scene,fur,side*28,41,0,17,37,20,-side*.12);
    oval(scene,0x75381e,side*32,12,9,23,13,29,side*.07);
  }
}

// Bend the tail around a rising centerline and feather the pale tip.
function plume(parent) {
  sculpt(parent,(t,s,c,paint,blend)=>{
    const r=38*Math.sin(Math.PI*t)**.74*(.7+.55*t);
    const angle=t*1.05;
    paint.set(0xe8691c);
    blend(0xff9736,t);
    blend(cream, (t-.69+.027*Math.sin(s*14))*55);
    return [134*t-26*t*t-r*s*Math.sin(angle), 133*t*t+r*s*Math.cos(angle), -c*r];
  });
}

// A flared wicker bowl with alternating ribs and a rolled lip.
function makeBasket(parent) {
  const basket = group(parent);
  basket.rotation.x = .24;
  mesh(basket, new T.CylinderGeometry(49, 34, 43, 48), 0xb76527, 0, -22, 0);
  oval(basket, 0x753818, 0, 0, 0, 49, 3, 49);
  for (let i=0; i<=8; i++) {
    const rim = new T.TorusGeometry(49-i*1.8, i===0 ? 4.7 : 2.7, 8, 64);
    mesh(basket, rim, i%2 ? 0xdc8937 : 0xf7b654, 0, -i*5, 0).rotation.x = Math.PI/2;
  }
  for (let i=-6; i<=6; i++) {
    const a=i*.235;
    curve(basket, 0xc77931, 2, [36,43,51].map((r,j)=>[Math.sin(a)*r,-40+j*18,Math.cos(a)*r]));
  }
  return basket;
}

// Each paw belongs to exactly one shoulder. The two segments share a bent
// elbow. Depth lets the far arm fold in front of the chest to reach the rim.
function makeArm(parent, side) {
  // Sweep a single soft sleeve of fur along a rounded elbow. Updating
  // shared rings keeps the outside contour smooth as the elbow opens.
  const rows = 20, sides = 20;
  const arm = sculpt(parent, (t,s,c,paint,blend) => {
    paint.set(fur);
    blend(0xcc501c,t*t);
    blend(0x874021,(t-.79)*5);
    return [s,t,c];
  },rows,sides);
  const vertices = arm.geometry.attributes.position;
  arm.frustumCulled = false;
  const paw = group(parent);
  oval(paw, cocoa, 0,0,0, 17,14,14);
  for (const i of [-1,0,1]) oval(paw, 0x914921, i*8, 6-Math.abs(i)*2, 8, 6,8,7);
  const shoulder = new T.Vector3();
  const joint = new T.Vector3();
  const center = new T.Vector3();
  const tangent = new T.Vector3();
  const across = new T.Vector3();
  const normal = new T.Vector3();
  const depth = new T.Vector3(0,0,1);
  const path = new T.CatmullRomCurve3([shoulder, joint, paw.position],false,'catmullrom',.32);
  return (lean, target, basket) => {
    shoulder.set(lean+side*40, 159, 22);
    paw.position.copy(target);
    // Roll the toes around the nearest wall and relax them as the paw opens.
    const offset = target.x - basket.x;
    const contact = T.MathUtils.smoothstep(Math.abs(offset), 25, 51)
      * (1 - T.MathUtils.smoothstep(Math.abs(offset), 52, 95));
    paw.rotation.z = Math.sign(offset) * contact * 1.22;
    const back = T.MathUtils.smoothstep(basket.z - target.z, 5, 50);
    const reach = shoulder.distanceTo(target);
    const bend = Math.sqrt(Math.max(0, 76**2 - (reach/2)**2));
    joint.lerpVectors(shoulder,target,.5);
    joint.y -= bend * (.72 - .31 * back);
    joint.x += side*bend*.4;
    joint.z += bend * (.62 - .76 * back);
    for (let row=0; row<=rows; row++) {
      const t = row/rows;
      path.getPoint(t, center);
      path.getTangent(t, tangent);
      across.crossVectors(tangent,depth).normalize();
      normal.crossVectors(across,tangent);
      const radius = (16.5-4*t)*Math.min(1, Math.sqrt(10*t), Math.sqrt(14*(1-t)));
      for (let j=0; j<sides; j++) {
        const a = 2*Math.PI*j/sides;
        const u = radius*Math.sin(a), v = radius*Math.cos(a);
        vertices.setXYZ(row*sides+j,
          center.x+across.x*u+normal.x*v,
          center.y+across.y*u+normal.y*v,
          center.z+across.z*u+normal.z*v);
      }
    }
    vertices.needsUpdate = true;
    arm.geometry.computeVertexNormals();
  };
}

// Orthographic stage in board pixels, positive Y up from the fox's feet.
export function createFox() {
  const renderer = new T.WebGLRenderer({alpha:true,antialias:true, powerPreference:"low-power"});
  renderer.setSize(600,675,false);
  const camera = new T.OrthographicCamera(-200,200,430,-20,1,1200);
  camera.position.z=600;
  const scene = new T.Scene();
  scene.add(new T.HemisphereLight(0xfff5e6,0xffe1c3,1.65));
  const key = new T.DirectionalLight(0xfff4df,1.84);
  key.position.set(-3,5,4);
  scene.add(key);
  const rim = new T.DirectionalLight(0xffdea8,2.2);
  rim.position.set(3,3,-3);
  scene.add(rim);
  const tail = group(scene, 0, 45, -55);
  plume(group(tail, 28, 0, 0));
  // Isolate the tail so the board can paint wooden rails between render passes.
  tail.traverse(object => object.layers.set(1));
  for (const object of scene.children) {
    if (object.isLight) object.layers.enable(1);
  }
  const body=group(scene);
  dress(body,scene);
  const {head,eyes,ears}=makeHead(body);
  const basket=makeBasket(scene);
  const arms=[makeArm(scene,-1),makeArm(scene,1)];
  const targets=[new T.Vector3(),new T.Vector3()];
  const shells = [cream, 0xb5dbf2, 0xffbbad].map(color => new T.MeshPhongMaterial({color}));
  const cargo=mesh(scene,tapered(.18),cream,0,0,0);
  cargo.scale.set(13,18,13);
  const motion = createMotion();
  let last;
  let tailYaw = Math.PI / 2;
  return (ctx,look,hand,held,drawRails)=>{
    const now=performance.now()/1000;
    const blend=last===undefined || look.instant ? 1 : 1-Math.exp((last-now)/.14);
    last=now;
    const free = hand?.missing || !hand ? held?.lane ?? hand?.lane : hand.lane;
    const pose = motion(look.lane, free, now, look.instant);
    basket.position.fromArray(pose.basket);
    const lean = pose.lean;
    body.position.x = -lean*.13;
    body.rotation.z = -lean / 218;
    head.rotation.y=look.x*.61;
    head.rotation.x=look.y*.17;
    head.rotation.z=-look.x*.065;
    head.position.y=257+Math.sin(now*2.8)*1.8;
    // Follow the turn with a soft lag, swinging through the space behind the fox.
    const targetYaw = Math.PI * (.5 + .5 * look.x);
    tailYaw += (targetYaw - tailYaw) * blend;
    tail.rotation.y = tailYaw;
    tail.rotation.z = Math.sin(now * 2) * .055;
    const blink=Math.max(.07,Math.min(1,Math.abs(now%4.3-2)*14));
    cargo.visible=Boolean(held);
    for(let i=0;i<2;i++){
      const side=i*2-1;
      eyes[i].scale.y=look.instant ? 1 : blink;
      ears[i].rotation.z=-side*(.31+.04*Math.sin(now*3+i));
      targets[i].fromArray(pose.paws[i]);
      arms[i](lean*.6,targets[i],basket.position);
      // Keep an undeposited egg visible against the inner rim until the
      // player actually joins the wrists at basket height.
      const carrier = pose.reaching < 0 ? Number(look.lane < 2) : pose.reaching;
      if (i === carrier && held) {
        cargo.position.copy(targets[i]);
        cargo.position.y+=21;
        cargo.material = shells[held.type] ?? shells[0];

      }
    }
    camera.layers.set(1);
    renderer.render(scene,camera);
    ctx.drawImage(renderer.domElement,300,190,400,450);
    drawRails?.();
    camera.layers.set(0);
    renderer.render(scene,camera);
    ctx.drawImage(renderer.domElement,300,190,400,450);
  };
}

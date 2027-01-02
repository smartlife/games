import * as THREE from 'three';

/** Deterministic painted surfaces provide material detail without many objects.
 * The stone is a single dense, angular mesh. Mud is an irregular porous clod
 * with a handful of lobes and one tiny grass mesh, reused through pickup/flight. */
function paintedSurface(kind){
  let seed=kind==='stone'?31:97;
  const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/2**32;};
  const canvas=document.createElement('canvas');canvas.width=canvas.height=256;const c=canvas.getContext('2d');
  c.fillStyle=kind==='stone'?'#535962':'#66462f';c.fillRect(0,0,256,256);
  for(let i=0;i<1900;i++){
    const x=random()*256,y=random()*256,r=random()*(kind==='stone'?2:5)+.3;
    c.fillStyle=(kind==='stone'?['#343c46','#717b83','#a0a8a9']:['#2f291c','#8f6943','#b29257','#4c5c2d','#728044'])[Math.floor(random()*(kind==='stone'?3:5))];
    c.globalAlpha=.25+random()*.45;c.beginPath();c.ellipse(x,y,r,r*(.4+random()),random()*3,0,Math.PI*2);c.fill();
  }
  if(kind==='stone'){
    c.globalAlpha=.3;c.strokeStyle='#b8c0bc';c.lineWidth=1.5;
    for(let i=0;i<10;i++){const x=random()*256,y=random()*256;c.beginPath();c.moveTo(x,y);c.lineTo(x+random()*45-20,y+random()*40);c.stroke();}
  }
  c.globalAlpha=1;const map=new THREE.CanvasTexture(canvas);map.colorSpace=THREE.SRGBColorSpace;return map;
}
export function createStone(){
  const geometry=new THREE.IcosahedronGeometry(.15,1),p=geometry.attributes.position;
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i),f=1+.065*Math.sin(x*73+y*41+z*89);
    p.setXYZ(i,x*f*1.04,y*f*.91,z*f*.96);
  }
  geometry.computeVertexNormals();
  const mesh=new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({map:paintedSurface('stone'),color:'#a9afb5',roughness:.94,flatShading:true}));
  mesh.castShadow=true;mesh.name='HeavyStone';return mesh;
}
export function createMud(){
  const group=new THREE.Group();group.name='GrassyMudClod';
  const material=new THREE.MeshStandardMaterial({map:paintedSurface('mud'),color:'#c1a480',roughness:1,flatShading:true});
  const geometry=new THREE.IcosahedronGeometry(1,1),p=geometry.attributes.position;
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i),f=1+.13*Math.sin(x*13+y*9+z*17);
    p.setXYZ(i,x*f,y*f,z*f);
  }
  geometry.computeVertexNormals();
  for(const [x,y,z,r] of [[0,0,0,.18],[-.13,.055,.035,.085],[.11,-.08,.05,.09],[.09,.105,-.025,.075],[-.055,-.12,-.04,.065]]){
    const lobe=new THREE.Mesh(geometry,material);lobe.position.set(x,y,z);lobe.scale.set(r,r*.88,r);lobe.castShadow=true;group.add(lobe);
  }
  const vertices=[];
  for(let i=0;i<5;i++){
    const x=(i-2)*.035,y=.13+Math.sin(i*1.4)*.025;
    vertices.push(x-.009,y,.08,x+.009,y,.08,x+.018*Math.sin(i+1),y+.06+(i%2)*.035,.08);
  }
  const grass=new THREE.BufferGeometry();grass.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));grass.computeVertexNormals();
  group.add(new THREE.Mesh(grass,new THREE.MeshStandardMaterial({color:'#78864a',roughness:1,side:THREE.DoubleSide})));
  return group;
}
export function createSpear(){
 const group=new THREE.Group();group.name='Spear';
 const shaft=new THREE.Mesh(new THREE.CylinderGeometry(.025,.025,.85,8),new THREE.MeshStandardMaterial({color:'#785438',roughness:.9}));shaft.rotation.z=-Math.PI/2;group.add(shaft);
 const tip=new THREE.Mesh(new THREE.ConeGeometry(.075,.24,4),new THREE.MeshStandardMaterial({color:'#bdced1',metalness:.8,roughness:.3}));tip.rotation.z=-Math.PI/2;tip.position.x=.51;group.add(tip);return group;
}
export function createMace(){
 const group=new THREE.Group();group.name='SpikedBall';const material=new THREE.MeshStandardMaterial({color:'#8b9ca7',metalness:.85,roughness:.3});
 group.add(new THREE.Mesh(new THREE.IcosahedronGeometry(.17,1),material));
 const axes=[new THREE.Vector3(0,1,0),new THREE.Vector3(0,-1,0)];for(let i=0;i<10;i++){const a=i*Math.PI/5;axes.push(new THREE.Vector3(Math.cos(a),i%2?.45:-.45,Math.sin(a)).normalize());}
 for(const axis of axes){const spike=new THREE.Mesh(new THREE.ConeGeometry(.045,.13,5),material);spike.position.copy(axis).multiplyScalar(.21);spike.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),axis);group.add(spike);}return group;
}

/** A crooked, bark-covered throwing branch. Its pointed end follows the flight
 * direction like a spear; it does not return to the thrower. */
export function createBranch(){
 const group=new THREE.Group();group.name='ThrowingBranch';
 const bark=new THREE.MeshStandardMaterial({color:'#61422b',roughness:1,flatShading:true});
 const wood=new THREE.MeshStandardMaterial({color:'#cba16a',roughness:.95});
 const segment=(a,b,r1,r2,material)=>{
  const from=new THREE.Vector3(...a),to=new THREE.Vector3(...b),delta=to.clone().sub(from);
  const mesh=new THREE.Mesh(new THREE.CylinderGeometry(r2,r1,delta.length(),7),material);
  mesh.position.copy(from).add(to).multiplyScalar(.5);mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),delta.normalize());mesh.castShadow=true;group.add(mesh);
 };
 segment([-.58,-.05,0],[-.12,.07,0],.065,.085,bark);
 segment([-.12,.07,0],[.4,0,0],.085,.055,bark);
 segment([.4,0,0],[.63,.02,0],.055,.002,wood);
 segment([-.14,.06,0],[-.28,.29,.015],.045,.015,bark);
 segment([.19,.025,0],[.27,-.18,.025],.035,.008,bark);
 return group;
}

// Ivory star with a gold rim and ruby center matching the chieftain's crown.
export function createBoneShuriken(){
  const star=new THREE.Group();
  star.name='BoneShuriken';
  const outline=new THREE.Shape();
  for(let i=0;i<5;i++){
    const angle=i*2*Math.PI/5;
    const point=(offset,r)=>[r*Math.cos(angle+offset),r*Math.sin(angle+offset)];
    if(!i)outline.moveTo(...point(0,.095));
    outline.lineTo(...point(.22,.17));
    outline.lineTo(...point(.31,.265));
    outline.lineTo(...point(.94,.135));
    outline.lineTo(...point(2*Math.PI/5,.095));
  }
  outline.closePath();
  const facets=new THREE.ExtrudeGeometry(outline,{depth:.018,bevelThickness:.014,bevelSize:.009,bevelSegments:1});
  facets.center();
  const bone=new THREE.Mesh(facets,new THREE.MeshStandardMaterial({color:'#ffe7b3',flatShading:true}));
  bone.castShadow=true;
  const rim=new THREE.Mesh(new THREE.TorusGeometry(.068,.015,6,16),new THREE.MeshStandardMaterial({color:'#ffac22'}));
  rim.position.z=.027;
  const ruby=new THREE.Mesh(new THREE.OctahedronGeometry(.056),new THREE.MeshStandardMaterial({color:'#a41021',flatShading:true}));
  ruby.position.z=.031;
  star.add(bone,rim,ruby);
  return star;
}

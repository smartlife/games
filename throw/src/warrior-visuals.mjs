import * as THREE from 'three';
import {Yogi} from './halloween.mjs';
import {RelaxedHands} from './hand-orientation.mjs';

const COLORS={tunic:'#254e82',tunic_high:'#3f70aa',tunic_dark:'#193558',cloth:'#f4dfb1',cloth_dark:'#c9aa70',leather:'#65402b',leather_high:'#a7773d',leather_dark:'#39291f',metal:'#bccbd4',gold:'#dfb45d'};

const CHAMPION_COLORS={...COLORS,tunic:'#642738',tunic_high:'#983c50',tunic_dark:'#371d30',cloth:'#e6c88b',leather:'#302c39',leather_high:'#635367',leather_dark:'#201e28',metal:'#cbd5e1',gold:'#f1c768'};

const ICE_COLORS={...COLORS,tunic:'#387eae',tunic_high:'#9ce4f5',tunic_dark:'#173e70',cloth:'#173e70',cloth_dark:'#173e70',leather:'#d6edf7',leather_high:'#f0fcff',leather_dark:'#57859e',metal:'#c8f4ff',gold:'#8cd7f2'};

/** Level 4 wears frost-blue cloth, faceted ice pauldrons and bracers with
 * crystal spikes along both upper arms and forearms, full sleeves and trousers,
 * and a stern face texture. Only hands and head retain skin. Torso +32%, upper arms +60%, forearms +40%; no armor bonus.
 * Level 3 has a broader torso (+26%), upper arms (+52%) and forearms (+34%),
 * burgundy uniform, layered pauldrons, bracers and a three-bar gold insignia.
 * Both upgrades preserve bone lengths and camera movement.
 * Level 2 keeps the rookie's face, height and skeleton. Only vertex thickness
 * changes in bind space: torso +12%, upper arms +28%, forearms +18%. Rich blue
 * cloth, polished buckles, leather shoulder caps and brass trim mark the upgrade.
 * Owned armor remains separate equipment; appearance grants no damage reduction. */
export class WarriorVisuals {
 constructor(root,iceTemplate=null,rookieTemplate=null){
  this.root=root;this.level=1;this.entries=[];this.parts=[];this.bones={};
  root.traverse(o=>{if(o.isBone)this.bones[o.userData.name??o.name]=o;if(o.isSkinnedMesh)this.entries.push({mesh:o,geometry:o.geometry,material:o.material});});
  const bindTemplate=(template,prefix)=>{
   const meshes=[];
   template?.traverse(source=>{
    if(!source.isSkinnedMesh)return;
    const mesh=new THREE.SkinnedMesh(source.geometry,source.material.clone());
    const bones=source.skeleton.bones.map(bone=>this.bones[bone.userData.name??bone.name]);
    mesh.bind(new THREE.Skeleton(bones,source.skeleton.boneInverses.map(matrix=>matrix.clone())),source.bindMatrix);
    // Keep the villager expression clear of coarse nose/hair shadow-map artifacts.
    // Direct lighting still shades the face; it continues to cast shadows.
    mesh.name=prefix+mesh.material.name;mesh.visible=false;mesh.castShadow=true;mesh.receiveShadow=!(prefix==='RookieVillager-'&&mesh.material.name==='face');mesh.frustumCulled=false;
    this.root.add(mesh);meshes.push(mesh);
   });return meshes;
  };
  this.relaxedHands=new RelaxedHands(this.bones);
  this.iceMeshes=bindTemplate(iceTemplate,'IceChampion-');
  this.rookieMeshes=bindTemplate(rookieTemplate,'RookieVillager-');
  const leather=new THREE.MeshStandardMaterial({color:'#65402b',roughness:.72});
  const brass=new THREE.MeshStandardMaterial({color:'#dfb45d',metalness:.65,roughness:.32});
  const attach=(bone,geometry,material,position,scale=[1,1,1])=>{
   const part=new THREE.Mesh(geometry,material);part.position.set(...position);part.scale.set(...scale);part.visible=false;part.castShadow=true;part.name='WarriorLevel2';
   this.bones[bone].add(part);this.parts.push(part);return part;
  };
  for(const side of ['L','R']){
   attach('UpperArm.'+side,new THREE.SphereGeometry(.34,12,8,0,Math.PI*2,0,Math.PI*.65),leather,[0,-.08,0],[1,1,1.05]);
   const rim=attach('UpperArm.'+side,new THREE.TorusGeometry(.31,.018,6,20),brass,[0,-.23,0]);rim.rotation.x=Math.PI/2;
   const cuff=attach('Forearm.'+side,new THREE.TorusGeometry(.148,.022,6,20),brass,[0,-.34,.05]);cuff.rotation.x=Math.PI/2;
  }
  this.insignia=[-.042,.042].map(x=>attach('Chest',new THREE.BoxGeometry(.028,.14,.018),brass,[x,.08,.51]));
  const championStart=this.parts.length;
  const steel=new THREE.MeshStandardMaterial({color:'#343746',metalness:.55,roughness:.38});
  for(const side of ['L','R']){
   attach('UpperArm.'+side,new THREE.SphereGeometry(.41,16,10,0,Math.PI*2,0,Math.PI*.68),steel,[0,-.08,0],[1,.9,1.12]);
   const rim=attach('UpperArm.'+side,new THREE.TorusGeometry(.37,.028,8,24),brass,[0,-.25,0]);rim.rotation.x=Math.PI/2;
   attach('Forearm.'+side,new THREE.CylinderGeometry(.19,.17,.24,12),steel,[0,-.27,.035]);
   for(const y of [-.16,-.38]){const cuff=attach('Forearm.'+side,new THREE.TorusGeometry(.18,.023,8,20),brass,[0,y,.035]);cuff.rotation.x=Math.PI/2;}
  }
  this.championInsignia=[-.065,0,.065].map(x=>attach('Chest',new THREE.BoxGeometry(.034,.19,.026),brass,[x,.08,.58]));
  this.championParts=this.parts.slice(championStart);
  for(const part of this.championParts)part.name='WarriorLevel3';
  this.veteranParts=this.parts.slice(0,championStart);
  const iceStart=this.parts.length;
  const ice=new THREE.MeshStandardMaterial({color:'#a4e6fa',emissive:'#2c759f',emissiveIntensity:.2,metalness:.25,roughness:.22,flatShading:true});
  const frost=new THREE.MeshStandardMaterial({color:'#effcff',metalness:.35,roughness:.3});
  for(const side of ['L','R']){
   attach('UpperArm.'+side,new THREE.IcosahedronGeometry(.43,1),ice,[0,-.08,0],[1,.74,1.1]);
   for(const [x,y,z,r,h] of [[-.24,.12,0,.09,.32],[0,.2,0,.12,.48],[.24,.12,0,.09,.34],[0,.05,.27,.08,.3]]){
    const spike=attach('UpperArm.'+side,new THREE.ConeGeometry(r,h,5),ice,[x,y,z]);spike.rotation.z=-x*1.4;
   }
   attach('Forearm.'+side,new THREE.CylinderGeometry(.21,.18,.28,6),ice,[0,-.25,.035]);
   const band=attach('Forearm.'+side,new THREE.TorusGeometry(.19,.028,6,16),frost,[0,-.37,.035]);band.rotation.x=Math.PI/2;
   const shard=attach('Forearm.'+side,new THREE.ConeGeometry(.07,.3,5),ice,[0,-.17,.23]);shard.rotation.x=Math.PI/3;
  }
  // Side-facing crystals stay attached to the moving arm bones.
  for(const side of ['L','R'])for(const [bone,y,x,height] of [['UpperArm',-.29,.29,.25],['UpperArm',-.46,.25,.22],['Forearm',-.12,.23,.25],['Forearm',-.29,.22,.23],['Forearm',-.4,.19,.18]]){
   const direction=side==='L'?-1:1;
   const spike=attach(bone+'.'+side,new THREE.ConeGeometry(.07,height,5),ice,[direction*x,y,.04]);spike.rotation.z=-direction*Math.PI/2;
  }
  // Crystal fans point outward from wrists and legs, leaving palms and the
  // face clear. Every piece follows its own arm, knee, shin or foot bone.
  const crystal=(bone,position,direction,radius,height)=>{
   const spike=attach(bone,new THREE.ConeGeometry(radius,height,5),ice,position);
   spike.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),new THREE.Vector3(...direction).normalize());
   return spike;
  };
  for(const side of ['L','R']){
   const outward=side==='L'?-1:1;
   for(const z of [-.12,0,.12])crystal('Forearm.'+side,[outward*.21,-.42,z+.04],[outward,.35,z*3],.065,.3);
   for(const z of [-.18,.16])crystal('UpperArm.'+side,[outward*.31,.12,z],[outward*.6,1,z],.1,.47);
   attach('LowerLeg.'+side,new THREE.IcosahedronGeometry(1,1),ice,[0,-.26,.09],[.17,.3,.18]);
   for(const y of [-.08,-.25,-.42])crystal('LowerLeg.'+side,[outward*.2,y,.05],[outward,.3,0],.065,.28);
   crystal('LowerLeg.'+side,[0,.015,.22],[0,.4,1],.095,.3);
   crystal('LowerLeg.'+side,[0,-.28,.25],[0,.3,1],.07,.22);
   for(const y of [-.18,-.38])crystal('UpperLeg.'+side,[outward*.23,y,.025],[outward,.5,0],.075,.27);
   crystal('Foot.'+side,[outward*.17,.08,.07],[outward,.6,0],.07,.23);
  }
  this.iceInsignia=[0,Math.PI/3,-Math.PI/3].map(angle=>{const ray=attach('Chest',new THREE.BoxGeometry(.035,.25,.025),frost,[0,.08,.61]);ray.rotation.z=angle;return ray;});
  this.iceParts=this.parts.slice(iceStart);for(const part of this.iceParts)part.name='WarriorLevel4';

 }
 upgradedGeometry(mesh,original,level){
  const geometry=original.clone(),position=geometry.getAttribute('position'),joints=geometry.getAttribute('skinIndex'),weights=geometry.getAttribute('skinWeight');
  const p=new THREE.Vector3(),local=new THREE.Vector3(),delta=new THREE.Vector3(),axis=new THREE.Vector3(),radial=new THREE.Vector3();
  const frames=mesh.skeleton.bones.map((bone,i)=>{
   const name=bone.userData.name??bone.name;
   const factor=name.startsWith('UpperArm.')?(level===4?1.6:level===3?1.52:1.28):name.startsWith('Forearm.')?(level===4?1.4:level===3?1.34:1.18):['Chest','Spine'].includes(name)?(level===4?1.32:level===3?1.26:1.12):1;
   const child=bone.children.find(o=>o.isBone),direction=child?.position.clone().normalize()??new THREE.Vector3(0,1,0);
   return {factor,direction,toBone:mesh.skeleton.boneInverses[i].clone().multiply(mesh.bindMatrix),fromBone:mesh.bindMatrix.clone().invert().multiply(mesh.skeleton.boneInverses[i].clone().invert())};
  });
  for(let i=0;i<position.count;i++){
   p.fromBufferAttribute(original.getAttribute('position'),i);delta.set(0,0,0);
   for(let j=0;j<4;j++){
    const weight=weights.getComponent(i,j);if(!weight)continue;
    const frame=frames[joints.getComponent(i,j)];if(frame.factor===1)continue;
    local.copy(p).applyMatrix4(frame.toBone);axis.copy(frame.direction).multiplyScalar(local.dot(frame.direction));
    radial.copy(local).sub(axis).multiplyScalar(frame.factor-1);local.add(radial).applyMatrix4(frame.fromBone);
    delta.addScaledVector(local.sub(p),weight);
   }
   position.setXYZ(i,p.x+delta.x,p.y+delta.y,p.z+delta.z);
  }
  position.needsUpdate=true;geometry.computeVertexNormals();geometry.computeBoundingBox();geometry.computeBoundingSphere();return geometry;
 }
 /** Vertex colors dress existing skinned limb surfaces, covering elbows and knees
  * continuously as they bend instead of adding rigid tubes over the joints. */
 iceClothing(mesh,geometry,materials){
  const colors=new THREE.Float32BufferAttribute(new Float32Array(geometry.attributes.position.count*3).fill(1),3);
  const list=Array.isArray(materials)?materials:[materials],index=geometry.index,joints=geometry.attributes.skinIndex;
  for(const group of geometry.groups.length?geometry.groups:[{start:0,count:index?.count??geometry.attributes.position.count,materialIndex:0}]){
   const material=list[group.materialIndex];if(!['skin','skin_shade'].includes(material.name))continue;
   for(let i=group.start;i<group.start+group.count;i++){
    const vertex=index?index.getX(i):i,bone=mesh.skeleton.bones[joints.getX(vertex)],name=bone.userData.name??bone.name;
    const color=new THREE.Color(name.startsWith('UpperArm.')||name.startsWith('Forearm.')?ICE_COLORS.tunic:name.startsWith('UpperLeg.')||name.startsWith('LowerLeg.')?ICE_COLORS.cloth:material.color);
    colors.setXYZ(vertex,color.r,color.g,color.b);
   }
   material.color.set('#ffffff');material.vertexColors=true;
  }
  geometry.setAttribute('color',colors);
 }
 iceFace(original){
  const canvas=document.createElement('canvas');canvas.width=512;canvas.height=256;
  const c=canvas.getContext('2d');c.fillStyle='#f5c8a5';c.fillRect(0,0,512,256);
  for(const side of [-1,1]){
   const x=128+side*33;c.fillStyle='#f6f5ec';c.beginPath();c.ellipse(x,123,11,9,0,0,Math.PI*2);c.fill();
   c.fillStyle='#467887';c.beginPath();c.ellipse(x,124,5,8,0,0,Math.PI*2);c.fill();
   c.fillStyle='#243742';c.beginPath();c.ellipse(x,125,2.5,6,0,0,Math.PI*2);c.fill();
   c.strokeStyle='#463630';c.lineWidth=5;c.lineCap='round';c.beginPath();c.moveTo(x-side*11,110);c.lineTo(x+side*11,103);c.stroke();
   c.lineWidth=2;c.beginPath();c.moveTo(x-10,117);c.lineTo(x+10,117);c.stroke();
  }
  c.strokeStyle='#955e52';c.lineWidth=3;c.beginPath();c.moveTo(115,157);c.quadraticCurveTo(128,155,142,157);c.stroke();
  const map=new THREE.CanvasTexture(canvas);map.flipY=original.flipY;map.colorSpace=original.colorSpace;return map;
 }
 sync(level,armor={},time=0,game=null){
  if(level>=5&&this.yogi?.shadow!==(level===6)){
   this.yogi?.pose(false,time);
   this.yogiVariants??={};
   this.yogi=this.yogiVariants[level]??=new Yogi(this.root,this.bones,level===6);
  }
  this.yogi?.update(level>=5,time,game);
  const upgraded=[2,3,4].includes(level)&&!(level===4&&this.iceMeshes.length);
  if(this.level!==level){
   for(const entry of this.entries){
    entry.variants??={};
    if(upgraded&&!entry.variants[level]){
     const geometry=this.upgradedGeometry(entry.mesh,entry.geometry,level);
     const palette=level===4?ICE_COLORS:level===3?CHAMPION_COLORS:COLORS;
     const colorize=material=>{const copy=material.clone(),color=palette[material.name];if(color)copy.color.set(color);if(level===4&&material.name==='face'&&material.map){copy.map=this.iceFace(material.map);copy.userData.iceFace=true;}if(['gold','metal'].includes(material.name)){copy.metalness=.6;copy.roughness=.32;}return copy;};
     entry.variants[level]={geometry,material:Array.isArray(entry.material)?entry.material.map(colorize):colorize(entry.material)};
     if(level===4)this.iceClothing(entry.mesh,geometry,entry.variants[level].material);
    }
    entry.mesh.geometry=upgraded?entry.variants[level].geometry:entry.geometry;
    entry.mesh.material=upgraded?entry.variants[level].material:entry.material;
   }
   this.level=level;
  }
  for(const entry of this.entries)entry.mesh.visible=level<5&&!((level===4&&this.iceMeshes.length)||(level===1&&this.rookieMeshes.length));
  for(const mesh of this.rookieMeshes){
   const name=mesh.material.name,match=name.match(/^armor_(head|torso|legs)_(wood|metal)/);
   const visibleTier=match?Number(armor[match[1]]||0)===(match[2]==='wood'?1:2):true;
   mesh.visible=level===1&&visibleTier&&!(name.startsWith('hair')&&armor.head);
  }
  for(const mesh of this.iceMeshes){
   const material=mesh.material,name=material.name,zone=name.startsWith('armor_head')?'head':name.startsWith('armor_torso')?'torso':name.startsWith('armor_legs')?'legs':null;
   mesh.visible=level===4&&(!zone||Boolean(armor[zone]))&&!(name.startsWith('hair')&&armor.head);
   if(zone){
    material.userData.metalColor??=material.color.getHex();
    const metal=armor[zone]===2;
    material.color.setHex(metal?material.userData.metalColor:new THREE.Color(name.endsWith('_trim')?'#503723':'#966036').getHex());
    material.metalness=metal?.65:0;material.roughness=metal?.38:.92;
   }
  }
  for(const part of this.veteranParts)part.visible=level===2;
  for(const part of this.championParts)part.visible=level===3;
  for(const part of this.insignia)part.visible=level===2&&!armor.torso;
  for(const part of this.championInsignia)part.visible=level===3&&!armor.torso;
  for(const part of this.iceParts)part.visible=level===4&&!this.iceMeshes.length;
  for(const part of this.iceInsignia)part.visible=level===4&&!armor.torso&&!this.iceMeshes.length;
  this.relaxedHands.update(level===1&&this.rookieMeshes.length>0);
  this.root.userData.warriorLevel=level;
 }
 dispose(){
  for(const mesh of [...this.iceMeshes,...this.rookieMeshes]){mesh.skeleton.dispose();mesh.material.dispose();mesh.removeFromParent();}
  for(const entry of this.entries){for(const variant of Object.values(entry.variants??{})){variant.geometry.dispose();for(const material of Array.isArray(variant.material)?variant.material:[variant.material]){if(material.userData.iceFace)material.map.dispose();material.dispose();}}}
  const materials=new Set();for(const part of this.parts){part.geometry.dispose();materials.add(part.material);part.removeFromParent();}for(const material of materials)material.dispose();
 }
}

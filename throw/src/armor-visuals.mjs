import * as THREE from 'three';

/** Wooden tier-one equipment keeps the existing damage reduction.
 * Metal tier two uses the original steel/brass materials.
 * Permanent equipment is attached to animated bones, not world space.
 * Sync is idempotent: purchases toggle existing meshes without duplicating them. */
export class ArmorVisuals {
 constructor(rig){
  this.parts={head:[],torso:[],legs:[]};
  const wood=new THREE.MeshStandardMaterial({color:'#966036',metalness:0,roughness:.92});
  // Object-space grain also works on the fitted shell, which has no UV map.
  wood.onBeforeCompile=shader=>{
   shader.vertexShader='varying vec3 armorPosition;\n'+shader.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\n armorPosition = position;');
   shader.fragmentShader='varying vec3 armorPosition;\n'+shader.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
    float grain = sin(armorPosition.x * 170.0 + sin(armorPosition.y * 9.0) * 2.0 + sin(armorPosition.z * 23.0));
    diffuseColor.rgb *= 0.88 + 0.12 * grain;`);
  };
  const trim=new THREE.MeshStandardMaterial({color:'#503723',metalness:0,roughness:1});
  const steel=new THREE.MeshStandardMaterial({color:'#aab9c5',metalness:.65,roughness:.38});
  const brass=new THREE.MeshStandardMaterial({color:'#bb9558',metalness:.65,roughness:.45});
  const attach=(zone,bone,geometry,material,position,scale=[1,1,1])=>{
   const mesh=new THREE.Mesh(geometry,material);mesh.position.set(...position);mesh.scale.set(...scale);
   mesh.userData.woodMaterial=material;mesh.userData.metalMaterial=material===wood?steel:brass;
   mesh.castShadow=true;mesh.name='Armor-'+zone;mesh.visible=false;
   rig.bones[bone].add(mesh);this.parts[zone].push(mesh);return mesh;
  };
  attach('head','Head',new THREE.SphereGeometry(.54,24,12,0,Math.PI*2,0,Math.PI/2),wood,[0,.08,0],[1,1,.88]);
  const rim=attach('head','Head',new THREE.TorusGeometry(.53,.035,8,32),trim,[0,.08,0],[1,.88,1]);rim.rotation.x=Math.PI/2;
  for(const side of [-1,1])attach('head','Head',new THREE.BoxGeometry(.085,.24,.25),wood,[side*.47,-.04,.06]);
  // Thin fitted shell follows the tapered tunic; recessed sides and armholes
  // leave the cross-body arm path clear instead of projecting a flat slab.
  const rows=[[-.43,.38,.44],[-.36,.39,.44],[-.29,.39,.45],[-.10,.39,.465],[.08,.35,.485],[.23,.29,.49]];
  // Cover the raised diagonal leather strap as well as the cloth surface.
  const surfaceZ=(x,y,radius)=>{
   const t=THREE.MathUtils.clamp((.31-y)/.67,0,1);
   const dx=x-(-.35+.69*t),dy=y-(.31-.67*t);
   const strap=.34+.03*t+.095*Math.sqrt(Math.max(0,1-(dx*dx+dy*dy)/(.105**2)));
   return dx*dx+dy*dy<.105**2?Math.max(Math.sqrt(radius*radius-x*x),strap):Math.sqrt(radius*radius-x*x);
  };
  const columns=24,positions=[],indices=[];
  for(const inset of [0,.025])for(const [y,width,radius] of rows)for(let col=0;col<=columns;col++){
   const x=width*(2*col/columns-1);
   positions.push(x,y,surfaceZ(x,y,radius)-inset);
  }
  const stride=columns+1,layer=rows.length*stride;
  const quad=(a,b,c,d)=>indices.push(a,b,c,a,c,d);
  for(let row=0;row<rows.length-1;row++)for(let col=0;col<columns;col++){
   const a=row*stride+col,b=a+1,c=b+stride,d=a+stride;
   quad(a,b,c,d);quad(a+layer,d+layer,c+layer,b+layer);
  }
  for(let col=0;col<columns;col++){
   quad(col,col+layer,col+layer+1,col+1);
   const a=(rows.length-1)*stride+col;quad(a,a+1,a+1+layer,a+layer);
  }
  for(let row=0;row<rows.length-1;row++){
   const a=row*stride,b=a+stride;quad(a,b,b+layer,a+layer);
   const c=a+columns,d=b+columns;quad(c,c+layer,d+layer,d);
  }
  const shell=new THREE.BufferGeometry();
  shell.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
  shell.setIndex(indices);shell.computeVertexNormals();
  attach('torso','Chest',shell,wood,[0,0,0]);
  const hem=[];
  for(let col=0;col<=columns;col++){
   const x=.38*(2*col/columns-1);hem.push(new THREE.Vector3(x,-.425,surfaceZ(x,-.43,.44)+.005));
  }
  attach('torso','Chest',new THREE.TubeGeometry(new THREE.CatmullRomCurve3(hem),24,.018,6,false),trim,[0,0,0]);
  for(const side of ['L','R']){
   attach('legs','LowerLeg.'+side,new THREE.SphereGeometry(1,16,12),wood,[0,-.23,.10],[.17,.25,.15]);
   attach('legs','LowerLeg.'+side,new THREE.BoxGeometry(.28,.045,.06),trim,[0,-.08,.22]);
  }
 }
 sync(armor){for(const [zone,meshes] of Object.entries(this.parts))for(const mesh of meshes){mesh.visible=Boolean(armor[zone]);mesh.material=armor[zone]===2?mesh.userData.metalMaterial:mesh.userData.woodMaterial;}}
}

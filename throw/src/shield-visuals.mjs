import * as THREE from 'three';
import {SHIELD_OUTLINE} from './shield-collision.mjs';

// The handle follows the defensive palm; the shield stays upright in arena XY.
// Depth is presentation only: the same transformed outline is used for blocking.
export class ShieldVisuals {
 constructor(rig,side,scene){
  this.hand=rig.bones['Hand.'+side];
  this.root=new THREE.Group();this.root.name='DefensiveShield';scene.add(this.root);
  const shape=new THREE.Shape(SHIELD_OUTLINE.map(([x,y])=>new THREE.Vector2(x,y)));
  this.material=new THREE.MeshStandardMaterial({color:'#986331',roughness:.75,metalness:.15,emissive:'#ffd36b',emissiveIntensity:0,side:THREE.DoubleSide});
  const face=new THREE.Mesh(new THREE.ExtrudeGeometry(shape,{depth:.08,bevelEnabled:false}),this.material);this.root.add(face);
  const rim=new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(SHIELD_OUTLINE.map(([x,y])=>new THREE.Vector3(x,y,.09))),new THREE.LineBasicMaterial({color:'#ebc47e'}));this.root.add(rim);
  const boss=new THREE.Mesh(new THREE.SphereGeometry(.105,16,8),new THREE.MeshStandardMaterial({color:'#bda573',metalness:.7,roughness:.3}));boss.scale.set(.6,.6,.5);boss.position.z=.1;this.root.add(boss);
  this.flashUntil=-Infinity;this.palm=new THREE.Vector3();
 }
 update(now,visible){
  this.root.visible=visible;if(!visible)return;
  this.hand.updateWorldMatrix(true,false);this.hand.localToWorld(this.palm.set(0,-.08,.06));
  this.root.position.copy(this.palm);this.root.position.z=1;
  this.root.rotation.set(0,0,0);
  this.material.emissiveIntensity=Math.max(0,(this.flashUntil-now)/450)*2.8;
  this.root.updateMatrixWorld(true);
 }
 polygon(){return this.root.visible?SHIELD_OUTLINE.map(([x,y])=>{const p=this.root.localToWorld(new THREE.Vector3(x,y,0));return {x:p.x,y:p.y};}):null;}
 flash(now){this.flashUntil=now+450;}
}

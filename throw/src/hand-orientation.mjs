import * as THREE from 'three';

/** Relaxed villager hands: thumbs forward with arms down, up with arms out,
 * and backward with arms overhead. Roll follows the forearm in torso space;
 * mirrored hands use opposite axial rotations. No elbow/wrist positions change. */
export class RelaxedHands {
 constructor(bones){
  this.bones=bones;this.rest={};this.axes={};this.bind={};
  for(const side of ['L','R']){
   this.rest[side]=bones['Hand.'+side].quaternion.clone();
   this.axes[side]=bones['Hand.'+side].position.clone().normalize();
   this.bind[side]=this.axes[side].clone();
  }
  this.inverse=new THREE.Quaternion();this.roll=new THREE.Quaternion();
  this.wrist=new THREE.Vector3();this.elbow=new THREE.Vector3();
 }
 update(enabled=true){
  const b=this.bones;b.Spine.updateWorldMatrix(true,false);b.Spine.getWorldQuaternion(this.inverse).invert();
  for(const side of ['L','R']){
   const hand=b['Hand.'+side];
   if(!enabled){hand.quaternion.copy(this.rest[side]);hand.updateWorldMatrix(false,true);continue;}
   hand.getWorldPosition(this.wrist);b['Forearm.'+side].getWorldPosition(this.elbow);
   const current=this.wrist.sub(this.elbow).applyQuaternion(this.inverse),bind=this.bind[side],sign=side==='L'?-1:1;
   let elevation=sign*Math.atan2(bind.x*current.y-bind.y*current.x,bind.x*current.x+bind.y*current.y);
   if(elevation < -Math.PI/2)elevation+=2*Math.PI;
   elevation=THREE.MathUtils.clamp(elevation,0,Math.PI);
   this.roll.setFromAxisAngle(this.axes[side],-sign*elevation);
   hand.quaternion.copy(this.rest[side]).multiply(this.roll);hand.updateWorldMatrix(false,true);
  }
 }
}

import * as THREE from 'three';
import {constrainArm,constrainTorso} from './arm-constraints.mjs?v=20261106-human-prior';

/** Shared by the camera demo and correspondence tests: aim actual GLB joints
 * in world space, then smooth locally. Missing segments hold for 450 ms before
 * returning to their bind rotations; valid segments continue independently. */
export class RookieRetargeter {
  constructor(root){
    this.root=root;this.bones={};this.rest={};this.seen={};
    root.traverse(o=>{if(o.isBone)this.bones[o.userData.name??o.name]=o;});
    for(const name of ['Spine','Shoulder.L','Shoulder.R',...['L','R'].flatMap(s=>
      ['UpperArm','Forearm','Hand','UpperLeg','LowerLeg','Foot'].map(n=>n+'.'+s))]){
      if(!this.bones[name])throw Error('GLB bone missing: '+name);
      this.rest[name]=this.bones[name].quaternion.clone();
    }
    const offset=name=>this.bones[name].position.length();
    this.lengths={torso:.92,
      shoulderWidth:this.bones['Shoulder.L'].position.distanceTo(this.bones['Shoulder.R'].position),
      upperArm:(offset('Forearm.L')+offset('Forearm.R'))/2,
      forearm:(offset('Hand.L')+offset('Hand.R'))/2,
      thigh:(offset('LowerLeg.L')+offset('LowerLeg.R'))/2,
      shin:(offset('Foot.L')+offset('Foot.R'))/2};
    this.parentQ=new THREE.Quaternion();this.targetQ=new THREE.Quaternion();
    this.localDir=new THREE.Vector3();this.restDir=new THREE.Vector3();
    this.up=new THREE.Vector3(0,1,0);this.constraintStatus={L:[],R:[]};this.flexionAxes={L:[0,0,1],R:[0,0,1]};
  }
  aim(name,offset,target,dt,now){
    const bone=this.bones[name];
    if(!Array.isArray(target)||target.length!==3||!target.every(Number.isFinite)||!Number.isFinite(Math.hypot(...target))||Math.hypot(...target)<1e-8)target=null;
    if(target)this.seen[name]=now;
    if(target){
      bone.parent.updateWorldMatrix(true,false);
      bone.parent.getWorldQuaternion(this.parentQ).invert();
      this.localDir.set(...target).normalize().applyQuaternion(this.parentQ);
      this.restDir.copy(offset).normalize();
      this.targetQ.setFromUnitVectors(this.restDir,this.localDir);
    }else if(now-(this.seen[name]??-Infinity)<450)return;
    else this.targetQ.copy(this.rest[name]);
    bone.quaternion.slerp(this.targetQ,1-Math.exp(-dt/(target?.095:.32)));
    bone.updateMatrixWorld(true);
  }
  update(pose,dt,now){
    dt=Number.isFinite(dt)?Math.max(0,Math.min(dt,.06)):0;
    now=Number.isFinite(now)?now:(this.lastTime??0);this.lastTime=now;
    this.aim('Spine',this.up,constrainTorso(pose?.torso),dt,now);
    for(const side of ['L','R']){
      const arms=pose?.arms?.[side],legs=pose?.legs?.[side];
      const b=this.bones;
      this.aim('UpperArm.'+side,b['Forearm.'+side].position,arms?.upper,dt,now);
      this.aim('Forearm.'+side,b['Hand.'+side].position,arms?.lower,dt,now);
      this.aim('UpperLeg.'+side,b['LowerLeg.'+side].position,legs?.thigh,dt,now);
      this.aim('LowerLeg.'+side,b['Foot.'+side].position,legs?.shin,dt,now);
    }
    this.root.updateMatrixWorld(true);
    this.enforceArmLimits(pose);
  }
  orientNow(name,offset,target){
    const bone=this.bones[name];
    bone.parent.updateWorldMatrix(true,false);
    bone.parent.getWorldQuaternion(this.parentQ).invert();
    this.localDir.copy(target).normalize().applyQuaternion(this.parentQ);
    this.restDir.copy(offset).normalize();
    bone.quaternion.setFromUnitVectors(this.restDir,this.localDir);
    bone.updateMatrixWorld(true);
  }
  enforceArmLimits(pose){
    // Inspect the actual post-smoothing skeleton, in the actual moving torso
    // frame. Safety also runs during hold, return to bind and recovery.
    const origin=this.bones.Spine.getWorldPosition(new THREE.Vector3());
    const bodyQ=this.bones.Spine.getWorldQuaternion(new THREE.Quaternion());
    const inverse=bodyQ.clone().invert();
    for(const side of ['L','R']){
      if(pose?.arms?.[side]?.upper)this.flexionAxes[side]=pose.arms[side].flexionAxis??[0,0,1];
      const [s,e,w]=this.armPoints(side);
      const shoulder=s.clone().sub(origin).applyQuaternion(inverse).toArray();
      const upper=e.clone().sub(s).applyQuaternion(inverse).toArray();
      const lower=w.clone().sub(e).applyQuaternion(inverse).toArray();
      const safe=constrainArm({upper,lower},{side,shoulder,
        upperLength:this.lengths.upperArm,lowerLength:this.lengths.forearm,flexionAxis:this.flexionAxes[side]});
      this.constraintStatus[side]=[...new Set([...(pose?.arms?.[side]?.reasons??[]),...safe.reasons])];
      if(safe.constrained){
        this.orientNow('UpperArm.'+side,this.bones['Forearm.'+side].position,new THREE.Vector3(...safe.upper).applyQuaternion(bodyQ));
        this.orientNow('Forearm.'+side,this.bones['Hand.'+side].position,new THREE.Vector3(...safe.lower).applyQuaternion(bodyQ));
      }
    }
    this.root.updateMatrixWorld(true);
  }
  armPoints(side){
    return ['UpperArm','Forearm','Hand'].map(n=>this.bones[n+'.'+side].getWorldPosition(new THREE.Vector3()));
  }
}

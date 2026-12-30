import {humanLengths} from './human-proportions.mjs?v=20261106-human-prior';
import {constrainArm,constrainTorso} from './arm-constraints.mjs?v=20261106-human-prior';

/**
 * Reconstructs *directions* of puppet bones from 2D MediaPipe landmarks.
 * Camera is assumed frontal and approximately orthographic over the player.
 * Source lengths come from a human prior; only the final retarget uses GLB lengths.
 * 2D alone has a ±depth ambiguity. Optional MediaPipe world landmarks act only
 * as a noisy sign prior; length constraints always determine depth magnitude.
 */
export const IDS = Object.freeze({
  leftShoulder:11,rightShoulder:12,leftElbow:13,rightElbow:14,
  leftWrist:15,rightWrist:16,leftHip:23,rightHip:24,
  leftKnee:25,rightKnee:26,leftAnkle:27,rightAnkle:28
});

/** MediaPipe always estimates a full pose. Discard knees, ankles, heels and
 * toes for the live game's upper-body input, retaining stable landmark IDs.
 * Hips remain available for torso scale/lean. The source arrays are untouched.
 */
export function upperBodyLandmarks(landmarks){
  return landmarks?.map((point,index)=>index<25?point:null)??null;
}

const clamp=(x,a,b)=>Math.min(b,Math.max(a,x));
const norm=v=>Math.hypot(...v);
const normalized=v=>{const d=norm(v);return d>1e-8?v.map(x=>x/d):[0,-1,0]};
const dot=(a,b)=>a.reduce((sum,x,i)=>sum+x*b[i],0);
export function limitBend(upper, lower, degrees){
  const u=normalized(upper),v=normalized(lower);
  const angle=Math.acos(clamp(dot(u,v),-1,1));
  const max=degrees*Math.PI/180;
  if(angle<=max+1e-6)return lower;
  const raw=v.map((x,i)=>x-u[i]*Math.cos(angle));
  const fallback=Math.abs(u[0])<.9?[1,0,0]:[0,0,1];
  const projection=dot(u,fallback);
  const orth=normalized(norm(raw)>1e-6?raw:fallback.map((x,i)=>x-projection*u[i]));
  const size=norm(lower);
  return u.map((x,i)=>size*(x*Math.cos(max)+orth[i]*Math.sin(max)));
}
export function projectedLength(vector){return Math.hypot(vector[0],vector[1]);}

/** Positive means the forearm bends toward the character's front (+Z),
 * measured perpendicular to the upper arm rather than by wrist Z alone. */
export function forwardElbowBend(upper,lower){
  const u=normalized(upper),v=normalized(lower);
  return v[2]-dot(u,v)*u[2];
}

/** Shared conservative front-view constraints. The complete arm is checked
 * against shoulder, elbow and body limits; previous poses are never authority
 * for retaining an unsafe depth branch. */
export function anatomicalArm(upper,lower,previous=null,side='L',gesture=null){
  if(!upper)return {upper:null,lower:null};
  const result=constrainArm({upper,lower:lower??[0,-.48,.095]},
    {side,upperLength:norm(upper),lowerLength:lower?norm(lower):.49,previous,...(gesture??{})});
  if(!lower)result.lower=null;
  return result;
}

export class PoseReconstructor {
  constructor(lengths={},options={}){
    this.trackLegs=options.trackLegs??true;
    this.lengths={torso:.92,shoulderWidth:1.22,upperArm:.58,forearm:.49,thigh:.56,shin:.53,...lengths};
    this.humanLengths={...humanLengths(),...(options.sourceLengths??{})};
    for(const [key,value] of Object.entries(this.humanLengths))if(!Number.isFinite(value)||value<=0)throw Error('Invalid source length: '+key);
    this.scale=null;
    this.signs={};
    this.candidates={};this.armPoses={};
  }
  reset(){this.scale=null;this.signs={};this.candidates={};this.armPoses={};}
  valid(landmarks,index){
    const p=landmarks?.[index];
    return p && Number.isFinite(p.x)&&Number.isFinite(p.y) &&
      p.x>-0.35&&p.x<1.35&&p.y>-0.35&&p.y<1.35&&
      (p.visibility??1)>=.45&&(p.presence??1)>=.45;
  }
  midpoint(landmarks,a,b){
    if(!this.valid(landmarks,a)||!this.valid(landmarks,b))return null;
    const u=landmarks[a],v=landmarks[b];
    return {x:(u.x+v.x)/2,y:(u.y+v.y)/2,
      visibility:Math.min(u.visibility??1,v.visibility??1)};
  }
  // Image is mirrored in the preview, so MediaPipe anatomical L matches GLB L (-X).
  xy(parent,child,aspect){
    return [-(child.x-parent.x)*aspect*this.scale,
            -(child.y-parent.y)*this.scale];
  }
  segment(key,a,b,L,aspect,world,preference=1){
    if(!a||!b)return null;
    let [dx,dy]=this.xy(a,b,aspect);
    const r=Math.hypot(dx,dy);
    if(r>L){const k=L/r;dx*=k;dy*=k;}
    const dz=Math.sqrt(Math.max(0,L*L-dx*dx-dy*dy));
    let sign=this.signs[key]??preference;
    const wi=a._worldIndex;
    const wj=b._worldIndex;
    if(world && wi!==undefined && wj!==undefined){
      const wa=world[wi],wb=world[wj];
      if(wa&&wb&&Number.isFinite(wa.z)&&Number.isFinite(wb.z)&&
         (wa.visibility??1)>.55&&(wb.visibility??1)>.55){
        const d=wa.z-wb.z; // smaller MediaPipe z means closer to the camera
        if(Math.abs(d)>.045){
          const desired=Math.sign(d);
          if(desired!==sign){
            const c=this.candidates[key];
            const count=c?.sign===desired?c.count+1:1;
            this.candidates[key]={sign:desired,count};
            // Preserve continuity when the depth hypotheses are ambiguous.
            if(count>=5 && (dz<.14*L || count>=12))sign=desired;
          } else this.candidates[key]=null;
        } else this.candidates[key]=null;
      }
    }
    this.signs[key]=sign;
    return [dx,dy,sign*dz];
  }
  solve(landmarks,width,height,worldLandmarks=null){
    if(!Number.isFinite(width)||!Number.isFinite(height)||width<=0||height<=0)return null;
    const aspect=width/height;
    const hip=this.midpoint(landmarks,IDS.leftHip,IDS.rightHip);
    const shoulder=this.midpoint(landmarks,IDS.leftShoulder,IDS.rightShoulder);
    if(!shoulder)return null;
    const screenTorso=hip?Math.hypot((hip.x-shoulder.x)*aspect,hip.y-shoulder.y):0;
    const leftShoulder=landmarks[IDS.leftShoulder],rightShoulder=landmarks[IDS.rightShoulder];
    const screenShoulders=Math.hypot((leftShoulder.x-rightShoulder.x)*aspect,leftShoulder.y-rightShoulder.y);
    // Upper-body framing must still drive arms when hips are outside the image.
    const scaleSource=screenTorso>=.055?'torso':'shoulders';
    if(scaleSource==='shoulders'&&screenShoulders<.055)return null;
    const observed=scaleSource==='torso'?this.humanLengths.torso/screenTorso:this.humanLengths.shoulderWidth/screenShoulders;
    if(this.scale===null)this.scale=observed;
    else this.scale+=.035*(clamp(observed,this.scale*.90,this.scale*1.10)-this.scale);
    const tagged=(p,index)=> p?{...p,_worldIndex:index}:null;
    let torso=this.segment('torso',hip,shoulder,this.humanLengths.torso,aspect,null,1);
    const retarget=(v,key)=>v?v.map(x=>x*this.lengths[key]/this.humanLengths[key]):null;
    torso=constrainTorso(retarget(torso,'torso'));
    const output={torso,sourceArms:{},arms:{},legs:{},scale:this.scale,scaleSource,humanLengths:{...this.humanLengths}};
    for(const [side,shoulderId,elbowId,wristId,hipId,kneeId,ankleId] of [
      ['L',11,13,15,23,25,27],['R',12,14,16,24,26,28]
    ]){
      const point=index=>this.valid(landmarks,index)?tagged(landmarks[index],index):null;
      const s=point(shoulderId),e=point(elbowId),w=point(wristId);
      let upper=this.segment('armUpper'+side,s,e,this.humanLengths.upperArm,aspect,worldLandmarks,1);
      let lower=upper?this.segment('armLower'+side,e,w,this.humanLengths.forearm,aspect,worldLandmarks,1):null;
      // Human/model proportions and perspective can make a visible forearm
      // exceed the GLB length. Clamping then erases all inferred depth. For a
      // bent arm in this inconsistent case, reserve forward depth explicitly,
      // retaining the observed 2D direction and the GLB length. This is an
      // anatomical prior, not depth measured from the image.
      if(upper&&lower&&Math.hypot(...this.xy(e,w,aspect))>this.humanLengths.forearm*1.05){
        const uxy=Math.hypot(upper[0],upper[1]),lxy=Math.hypot(lower[0],lower[1]);
        if(uxy>1e-6&&lxy>1e-6){
          const bend=Math.acos(clamp((upper[0]*lower[0]+upper[1]*lower[1])/(uxy*lxy),-1,1))*180/Math.PI;
          const fraction=.55*clamp((bend-35)/85,0,1);
          if(fraction>0){
            const L=this.humanLengths.forearm,z=L*fraction,k=Math.sqrt(L*L-z*z)/lxy;
            lower=[lower[0]*k,lower[1]*k,z];
          }
        }
      }
      output.sourceArms[side]={upper:upper?[...upper]:null,lower:lower?[...lower]:null};
      upper=retarget(upper,'upperArm');lower=retarget(lower,'forearm');
      let gesture=null;
      if(s&&e&&w){
        const other=point(side==='L'?12:11);
        if(other){
          const axis=[(other.x-s.x)*aspect,other.y-s.y];
          const offset=[(w.x-s.x)*aspect,w.y-s.y];
          const progress=dot(axis,offset)/dot(axis,axis);
          const t=clamp((progress-.3)/.3,0,1),blend=t*t*(3-2*t);
          if(blend>0){
            let target=this.xy(s,w,aspect).map(x=>x*this.lengths.shoulderWidth/this.humanLengths.shoulderWidth);
            const reach=this.lengths.upperArm+this.lengths.forearm,d=Math.hypot(...target);
            if(d>reach)target=target.map(x=>x*reach/d);
            // Shoulder swivel changes the elbow flexion plane for an adducted
            // arm. A fixed world-forward pole incorrectly rejects chest reaches.
            gesture={targetWrist:target,reachWeight:blend,
              flexionAxis:[(side==='L'?1:-1)*blend,0,1-.25*blend]};
          }
        }
      }
      const arm=anatomicalArm(upper,lower,this.armPoses[side],side,gesture);
      if(arm.upper&&arm.lower){
        this.armPoses[side]=arm;
        // Human depth history must not be overwritten by game-rig corrections.
      }
      output.arms[side]=arm;
      output.legs[side]={thigh:null,shin:null};
      if(this.trackLegs){
        const h=point(hipId),k=point(kneeId),a=point(ankleId);
        const thigh=this.segment('thigh'+side,h,k,this.humanLengths.thigh,aspect,worldLandmarks,1);
        let shin=thigh?this.segment('shin'+side,k,a,this.humanLengths.shin,aspect,worldLandmarks,-1):null;
        if(shin)shin=limitBend(thigh,shin,135);
        output.legs[side]={thigh:retarget(thigh,'thigh'),shin:retarget(shin,'shin')};
      }
    }
    return output;
  }
}

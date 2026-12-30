/** Conservative limits for this frontal, fixed-position rookie prototype.
 * Coordinates follow the torso: +Y up, +Z front, origin at bind Spine.
 * These are game constraints, not universal medical ranges. The safety envelope
 * includes limb clearance and is an approximation of the stylized mesh. */
export const ARM_LIMITS=Object.freeze({maxElbowDegrees:150,maxElevationDegrees:175,maxTorsoDegrees:20,epsilon:1e-6});
export const BODY_ENVELOPES=Object.freeze([
 {name:'torso',center:[0,.34,0],radii:[.57,.65,.44]},
 {name:'pelvis',center:[0,-.13,.02],radii:[.55,.40,.43]},
 {name:'head',center:[0,1.29,.07],radii:[.62,.66,.57]}
]);
const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
const add=(a,b)=>a.map((x,i)=>x+b[i]);
const sub=(a,b)=>a.map((x,i)=>x-b[i]);
const mul=(a,k)=>a.map(x=>x*k);
const length=a=>Math.hypot(...a);
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const unit=(a,fallback=[0,-1,0])=>{const L=length(a);return Number.isFinite(L)&&L>1e-9?mul(a,1/L):[...fallback];};
const finite=a=>Array.isArray(a)&&a.length===3&&a.every(Number.isFinite);

/** Analytic centerline/envelope test: no discrete samples can miss an entry. */
export function segmentEnvelopeValue(a,b,envelope){
 const p=a.map((x,i)=>(x-envelope.center[i])/envelope.radii[i]);
 const d=b.map((x,i)=>(x-a[i])/envelope.radii[i]);
 const t=dot(d,d)>1e-16?clamp(-dot(p,d)/dot(d,d),0,1):0;
 return dot(add(p,mul(d,t)),add(p,mul(d,t)));
}
export function armViolations(arm,shoulder,upperLength,lowerLength,flexionAxis=[0,0,1]){
 const errors=[];
 if(!finite(arm?.upper)||!finite(arm?.lower))return ['non-finite'];
 const U=length(arm.upper),F=length(arm.lower),u=unit(arm.upper),v=unit(arm.lower);
 const elbow=add(shoulder,arm.upper),wrist=add(elbow,arm.lower),eps=ARM_LIMITS.epsilon;
 if(Math.abs(U-upperLength)>eps||Math.abs(F-lowerLength)>eps)errors.push('bone-length');
 if(u[2]<-eps||elbow[2]<-eps)errors.push('shoulder-behind-body');
 if(wrist[2]<-eps)errors.push('wrist-behind-body');
 const cosine=clamp(dot(u,v),-1,1);
 if(Math.acos(cosine)>ARM_LIMITS.maxElbowDegrees*Math.PI/180+eps)errors.push('elbow-fold');
 if(dot(v,flexionAxis)-cosine*dot(u,flexionAxis)<-eps)errors.push('reverse-elbow');
 if(u[1]>-Math.cos(ARM_LIMITS.maxElevationDegrees*Math.PI/180)+eps)errors.push('shoulder-elevation');
 for(const hull of BODY_ENVELOPES){
  if(segmentEnvelopeValue(shoulder,elbow,hull)<1-eps||segmentEnvelopeValue(elbow,wrist,hull)<1-eps)errors.push(hull.name+'-intersection');
 }
 return errors;
}

function upperDirection(raw,side){
 let u=unit(raw);
 // Depth signs are ambiguous in 2D. Never use the rear shoulder branch.
 u[2]=Math.abs(u[2]);
 const maxY=-Math.cos(ARM_LIMITS.maxElevationDegrees*Math.PI/180);
 if(u[1]>maxY){
  let horizontal=unit([u[0],0,u[2]],[side==='L'?-1:1,0,0]);
  u=[horizontal[0]*Math.sqrt(1-maxY*maxY),maxY,horizontal[2]*Math.sqrt(1-maxY*maxY)];
 }
 return u;
}
function elbowDirection(u,raw,flexionAxis){
 const v=unit(raw),cosine=clamp(dot(u,v),-1,1);
 let angle=Math.min(Math.acos(cosine),ARM_LIMITS.maxElbowDegrees*Math.PI/180);
 let tangent=sub(v,mul(u,cosine));
 const front=sub(flexionAxis,mul(u,dot(u,flexionAxis)));
 if(length(tangent)<1e-8)tangent=length(front)>1e-8?front:sub([0,-1,0],mul(u,-u[1]));
 tangent=unit(tangent);
 if(length(front)>1e-8){
  const f=unit(front),back=dot(tangent,f);
  if(back<0)tangent=sub(tangent,mul(f,2*back));
 }
 return unit(add(mul(u,Math.cos(angle)),mul(tangent,Math.sin(angle))));
}

/** Reject invalid torso vectors and limit lean around upright. */
export function constrainTorso(torso){
 if(!finite(torso)||!Number.isFinite(length(torso))||length(torso)<1e-8)return null;
 const L=length(torso),max=ARM_LIMITS.maxTorsoDegrees*Math.PI/180;
 if(torso[1]<=0)return [0,L,0];
 if(torso[1]>=L*Math.cos(max))return [...torso];
 const r=Math.hypot(torso[0],torso[2]),k=L*Math.sin(max)/r;
 return [torso[0]*k,L*Math.cos(max),torso[2]*k];
}

/** Project a complete arm into the allowed set. Valid inputs are unchanged.
 * When a collision prevents direct projection, deterministic nearby candidates
 * are scored against the requested pose. A safe side-down pose is always
 * included for the fixed rookie shoulder anchors. No invalid candidate is used.
 * previous is a preference only and cannot override any constraint. */
export function constrainArm(arm,{side='L',shoulder=[side==='L'?-.61:.61,.70,0],upperLength=.58,lowerLength=.49,previous=null,flexionAxis=[0,0,1],targetWrist=null,reachWeight=1}={}){
 flexionAxis=unit(flexionAxis,[0,0,1]);
 const fallback={upper:[side==='L'?-.05:.05,-1,.12],lower:[side==='L'?-.05:.05,-1,.16]};
 const rawU=finite(arm?.upper)&&length(arm.upper)>1e-8?arm.upper:fallback.upper;
 const rawV=finite(arm?.lower)&&length(arm.lower)>1e-8?arm.lower:fallback.lower;
 const request={upper:mul(unit(rawU),upperLength),lower:mul(unit(rawV),lowerLength)};
 const originalErrors=armViolations(request,shoulder,upperLength,lowerLength,flexionAxis);
 if(!finite(arm?.upper)||!finite(arm?.lower)||!Number.isFinite(length(arm.upper))||!Number.isFinite(length(arm.lower)))originalErrors.push('invalid-input');
 if(!originalErrors.length&&!targetWrist)return {...request,constrained:false,reasons:[],flexionAxis};
 const desiredU=upperDirection(rawU,side),desiredV=unit(rawV),out=side==='L'?-1:1;
 const make=(u,v)=>({upper:mul(u,upperLength),lower:mul(elbowDirection(u,v,flexionAxis),lowerLength)});
 let best=null,bestScore=Infinity;
 function consider(u,v){
  const candidate=make(u,v);
  if(armViolations(candidate,shoulder,upperLength,lowerLength,flexionAxis).length)return;
  let score=2*(1-dot(unit(request.upper),u))+(1-dot(unit(request.lower),unit(candidate.lower)));
  if(targetWrist){
    const reach=upperLength+lowerLength;
    const error=(candidate.upper[0]+candidate.lower[0]-targetWrist[0])**2+(candidate.upper[1]+candidate.lower[1]-targetWrist[1])**2;
    score=reachWeight*16*error/(reach*reach)+.15*score;
  }
  if(previous?.upper&&previous?.lower)score+=.04*(2-dot(unit(previous.upper),u)-dot(unit(previous.lower),unit(candidate.lower)));
  if(score<bestScore){best=candidate;bestScore=score;}
 }
 const direct=make(desiredU,desiredV);
 if(!targetWrist&&!armViolations(direct,shoulder,upperLength,lowerLength,flexionAxis).length){
  return {...direct,constrained:true,reasons:originalErrors,flexionAxis};
 }
 const anchors=[[0,0,1],[-out*.6,0,.8],[-out*.4,-.2,.9],[out*.3,-.8,.52],[out,0,.05],[out*.7,.7,.2],[out*.05,-1,.12]];
 const upperCandidates=[desiredU];
 for(const anchor of anchors)for(const t of [.25,.5,.75,1])upperCandidates.push(upperDirection(add(mul(desiredU,1-t),mul(unit(anchor),t)),side));
 const lowerCandidates=[desiredV,[0,0,1],[0,-1,.1],[out,0,.3],[0,1,.5]];
 // With a cross-body goal, candidates must include shoulder adduction and
 // forearm directions toward the observed wrist, not only outward/forward poses.
 if(targetWrist){
  for(const x of [.2,.3,.4,.5,.65,.8])for(const y of [0,desiredU[1]*.4]){
    upperCandidates.push(upperDirection([-out*x,y,Math.sqrt(Math.max(.01,1-x*x-y*y))],side));
  }
 }
 for(const u of upperCandidates){
  const elbow=add(shoulder,mul(u,upperLength));
  if(BODY_ENVELOPES.some(h=>segmentEnvelopeValue(shoulder,elbow,h)<1-ARM_LIMITS.epsilon))continue;
  for(const v of lowerCandidates)consider(u,v);
  if(targetWrist)for(const depth of [-.15,0,.15,.3,.5]){
    consider(u,[targetWrist[0]-u[0]*upperLength,targetWrist[1]-u[1]*upperLength,depth]);
  }
 }
 if(!best)throw Error('No safe arm pose for the configured shoulder/envelopes');
 return {...best,constrained:true,reasons:[...originalErrors,...(targetWrist?['cross-body-fit']:[])],flexionAxis};
}

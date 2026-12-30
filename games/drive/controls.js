import { readBody } from '../../engine/upperBody.js';
import { lineTilt, wheelInput } from '../../engine/steering.js';
import { clamp } from './course.js';

const hips=['left_hip','right_hip'];
export const CONTROL_POINTS=['left_shoulder','right_shoulder','left_wrist','right_wrist',...hips];

// Project both wrists onto the torso axis. Shoulder width is only a horizontal
// framing guide. It never sets the pedal scale or substitutes for missing hips.
export function samplePose(pose,width,height) {
  const keypoints=(pose?.keypoints??[]).filter(p=>
    p.x>=0 && p.x<width && p.y>=0 && p.y<height && p.score>=0.3);
  const {body,missing}=readBody({keypoints});
  const pelvis=hips.map(name=>keypoints.find(p=>p.name===name));
  hips.forEach((name,i)=>{ if (!pelvis[i]) missing.push(name); });
  if (!body) return {missing};
  const [l,r]=body.reference.shoulders;
  const span=body.reference.width, cx=(l.x+r.x)/2, cy=(l.y+r.y)/2;
  const zone={left:cx-span,right:cx+span,centerY:cy};
  if (missing.length) return {missing,zone,fits:false,usable:false};
  const dx=(pelvis[0].x+pelvis[1].x)/2-cx;
  const dy=(pelvis[0].y+pelvis[1].y)/2-cy;
  if (dy<12) return {missing:hips,zone,fits:false};
  const axis=p=>((p.x-cx)*dx+(p.y-cy)*dy)/(dx*dx+dy*dy);
  const [a,b]=body.wrists;
  const left=axis(a),right=axis(b),heightBelow=(left+right)/2;
  const fits=zone.left>0 && zone.right<width && cy>=0.25*dy;
  const {steering}=wheelInput(lineTilt(a,b)+lineTilt(l,r));
  const pedal=heightBelow<=0.30+1e-9 ? 1 : clamp((0.46-heightBelow)/0.16,0,1)-clamp((heightBelow-0.65)/(0.90-0.65),0,1);
  // Limit asymmetric poses so a normal turn cannot trigger confirmation.
  const liftHeight=Math.max(heightBelow,Math.max(left,right)-0.22);
  const dropHeight=Math.min(heightBelow,Math.min(left,right)+0.17);
  return {missing,wrists:[a,b],steering,pedal,heightBelow,zone,fits,usable:fits,
    lift:clamp((0.48-liftHeight)/0.18,0,1),
    drop:clamp((dropHeight-0.52)/0.16,0,1),
    raised:liftHeight<=0.30,lowered:dropHeight>=0.68};
}

// Keep individual measured points through small confidence dips. Extrapolation
// is forbidden for menu actions and for the initial framing check.
export function tracker() {
  const cache = new Map();
  return (pose,w,h,time,playing) => {
    const held = [];
    const points = [];
    const raw = pose?.keypoints ?? [];
    for (const name of CONTROL_POINTS) {
      const point = raw.find(p=>p.name===name);
      const old = cache.get(name);
      const recent = old && time-old.time<=200 && old.w===w && old.h===h;
      if (point && point.score >= (recent ? 0.22 : 0.3) &&
          point.x>=0 && point.x<w && point.y>=0 && point.y<h) {
        const accepted = {...point,score:Math.max(point.score,0.3)};
        cache.set(name,{point:accepted,time,w,h});
        points.push(accepted);
      } else if (playing && recent && raw.length) {
        held.push(name);
        points.push(old.point);
      }
    }
    return {...samplePose({keypoints:points},w,h),held};
  };
}

// A lift drives the approach. Lowering during a run aborts it and consumes
// that gesture so it cannot also navigate back. A new lift starts from rest.
export class ChoiceHold {
  constructor() {
    this.turned=false;
    this.reset();
  }
  reset(blocked=null) {
    this.choice=null;
    this.blocked=blocked;
    this.approach=0;
    this.reverse=0;
    this.direction=0;
    this.cancel();
  }
  cancel() {
    this.action=null;
    this.progress=0;
  }
  // Interpolate between camera samples, but only a fresh sample can commit.
  animate(time,dt) {
    this.reverse=this.action==='back'?clamp((time-this.since)/750,0,1):Math.max(0,this.reverse-dt*3);
    if (this.action==='go') {
      const t=clamp((time-this.since)/900,0,1);
      this.approach=t*t;
    } else {
      this.approach=Math.max(0,this.approach-dt*2.5);
    }
  }
  // Change one lane per deliberate tilt. Holding across center must leave
  // enough time to level the hands. Two-sign screens have no middle lane.
  steer(value,time,binary) {
    const direction=Math.abs(value)>0.26?Math.sign(value):0;
    if (direction!==this.direction) {
      this.direction=direction;
      this.shiftAt=time+260;
    }
    if (!direction || time<this.shiftAt) return;
    this.turned=true;
    const lane=this.choice==='left'?-1:this.choice==='right'?1:0;
    const next=binary?direction:clamp(lane+direction,-1,1);
    this.choice=next<0?'left':next>0?'right':null;
    this.shiftAt=time+650;
  }
  update(input,time,stage='menu') {
    // Hysteresis keeps small wrist jitter from cancelling an approach.
    const up=input.raised || (this.action==='go' && input.lift>0.64);
    const down=input.lowered || (this.action==='back' && input.drop>0.64);
    const action=down && stage!=='menu'?'back':up?'go':null;
    // Require a real release between screens. Noise around the lift
    // threshold must never confirm the next screen with the same gesture.
    if (this.blocked==='go' && input.heightBelow>=0.39) this.blocked=null;
    if (this.blocked==='back' && input.heightBelow<=0.59) this.blocked=null;
    if (this.action==='go' && action!=='go') {
      if (stage!=='settings' && stage!=='levels') this.choice=null;
      this.blocked=action;
      this.cancel();
      return;
    }
    if (this.approach>0 && action==='back' && !this.action) this.blocked='back';
    this.steer(action?0:input.steering,time,stage==='settings'||stage==='result');
    if (!action || this.blocked) {
      this.cancel();
      return;
    }
    if (action!==this.action) {
      this.since=time;
      this.action=action;
    }
    this.progress=clamp((time-this.since)/(action==='go'?900:750),0,1);
    if (this.progress===1) {
      this.blocked=action;
      const selection=action==='back'?'back':this.choice||'center';
      this.cancel();
      return selection;
    }
  }
}

import { KNEE_THROTTLE, MIN_KP_SCORE } from './config.js';
import { KneeCycles } from './kneeCycles.js';
import { KneePulsePower } from './kneeCyclePower.js';
import { KneeTorsoScale } from './kneeTorsoScale.js';

const SIDES = ['left', 'right'];
const clamp = value => Math.max(0, Math.min(1, value));
const newGap = () => ({ previous: null, pending: [] });

/**
 * Complete up/turn/down/return cycles deliver A/T² for T seconds after
 * confirmation, always at full weight. Opposite-knee ascent can finish a valid return. Recover gaps only when their <=0.5 s right endpoint is observed.
 * Average the uncapped sum over 0.5 s, then clamp once. No extra throttle EMA.
 * Update the torso EMA per video sample; use its current value at cycle completion.
 * Match a shallow return on the ascent; crop a deep return only if A/T improves.
 * There is no return-closure tolerance and no delivery before confirmation.
 */
export class KneeThrottle {
  constructor(options = {}) {
    this.config = { keypointScore: MIN_KP_SCORE, ...KNEE_THROTTLE, ...options };
    this.detector = new KneeCycles({ score: this.config.keypointScore, ...options.cycleOptions });
    this.power = new KneePulsePower(this.config);
    this.torsoScale = new KneeTorsoScale(this.config);
    this.reset();
  }

  reset() {
    this.detector.reset();this.power.reset();this.torsoScale.reset();this.gaps=SIDES.map(newGap);
    this.time=0;this.lastTime=null;this.value=0;
  }

  validPoint(point, aspect) {
    return point && Number.isFinite(point.x) && Number.isFinite(point.y)
      && point.x>=0 && point.x<=aspect && point.y>=0 && point.y<=1
      && (point.score===undefined || point.score>=this.config.keypointScore);
  }

  sampleLeg(side,frame,events) {
    const gap=this.gaps[side],state=this.detector.legs[side],currentTime=frame.time;
    let latest=null,lastAccepted=null;
    const feed=sample=>{
      const result=this.detector.sample(state,sample.point,sample.time,this.torsoScale.value,sample.aspect);
      latest=result;
      if(result.candidate?.accepted && result.event){
        lastAccepted=result;
        events.push({side,cycle:result.candidate,detectedAt:sample.time,confirmedAt:currentTime});
      }
    };
    const flush=()=>{for(const pending of gap.pending)feed({...pending,point:null});gap.pending=[];};
    const valid=this.validPoint(frame.point,frame.aspect);
    if(!valid){
      if(gap.previous && currentTime-gap.previous.time<=this.config.maxInterpolationGap+1e-9){
        gap.pending.push({...frame,point:null});
      }else{
        flush();feed({...frame,point:null});gap.previous=null;
      }
      return {visible:false,speed:null,direction:null,stage:state.stage,event:null,
        pendingGap:gap.pending.length>0};
    }
    if(gap.pending.length){
      const previous=gap.previous,duration=previous?currentTime-previous.time:Infinity;
      if(previous && duration>0 && duration<=this.config.maxInterpolationGap+1e-9){
        for(const pending of gap.pending){
          const fraction=(pending.time-previous.time)/duration;
          feed({...pending,point:{x:previous.point.x+(frame.point.x-previous.point.x)*fraction,
            y:previous.point.y+(frame.point.y-previous.point.y)*fraction,interpolated:true}});
        }
        gap.pending=[];
      }else flush();
    }
    feed(frame);gap.previous=frame;
    // An event recovered inside the gap belongs to this arrival frame's diagnostics.
    return lastAccepted ? {...latest,event:lastAccepted.event,candidate:lastAccepted.candidate,
      recoveredCycle:lastAccepted!==latest} : latest;
  }

  update(points,dt,torsoLength,{sampleTime=null,aspectRatio=4/3}={}) {
    const validDt=Number.isFinite(dt)&&dt>0;
    const time=Number.isFinite(sampleTime)?sampleTime:this.time+(validDt?dt:0);
    const validTime=Number.isFinite(sampleTime)||validDt;
    const backwards=this.lastTime!==null&&time<=this.lastTime;
    if(!validTime||backwards){
      this.reset();this.time=this.lastTime=Number.isFinite(time)?time:0;
      return {acceleration:0,target:0,speed:0,rawPower:0,averagedRawPower:0,events:[],diagnostics:Object.fromEntries(SIDES.map(side=>[side,
        {visible:false,speed:0,velocity:0,pedal:0,target:0,combinedPedal:0,reason:'invalid-time',direction:null,stage:'idle'}]))};
    }
    this.time=this.lastTime=time;
    const events=[];
    const previousScale=this.torsoScale.value;
    const scale=this.torsoScale.update(torsoLength,time);
    if(previousScale!==null&&scale!==previousScale)this.detector.rescale(previousScale/scale);
    const legs=SIDES.map((side,i)=>this.sampleLeg(i,{point:points?.[side+'_knee'],time,
      aspect:aspectRatio},events));
    this.detector.finishPaired(legs,time);
    for(let side=0;side<2;side++)if(legs[side].candidate?.completionTrigger==='opposite-up'){
      events.push({side,cycle:legs[side].candidate,detectedAt:time,confirmedAt:time});
    }
    for(const event of events){
      // All observations are in the current EMA's units: one completed-cycle ratio.
      event.cycle.rawExcursion=event.cycle.amplitude*scale;
      event.cycle.torsoLength=scale;event.cycle.observedTorsoLength=torsoLength;
    }
    const power=this.power.update(time,events);this.value=power.value;
    const diagnostics=Object.fromEntries(SIDES.map((side,i)=>[side,{
      ...legs[i],velocity:legs[i].speed??0,speed:legs[i].speed??0,
      target:power.legs[i],pedal:power.legs[i],combinedTarget:clamp(power.raw),
      combinedPedal:power.value,rawCombinedPower:power.raw,averagedRawPower:power.averagedRaw,cycleCount:this.detector.legs[i].cycles,
      reason:legs[i].candidate?.reason??(legs[i].pendingGap?'pending-gap':legs[i].visible?'tracking-cycle':'missing-observation'),
      torsoLength:this.torsoScale.value,observedTorsoLength:torsoLength,torsoUpdatedAt:this.torsoScale.updatedAt,
      dtSeconds:dt
    }]));
    return {acceleration:power.value,target:clamp(power.raw),rawPower:power.raw,averagedRawPower:power.averagedRaw,torsoLength:this.torsoScale.value,observedTorsoLength:torsoLength,
      speed:legs.reduce((sum,l)=>sum+Math.abs(l.speed??0),0),events:power.events,diagnostics};
  }
}

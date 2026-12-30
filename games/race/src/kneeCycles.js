import { KNEE_CYCLES } from './config.js';
import { selectCycleWindow } from './kneeCycleWindow.js';

// Complete-cycle detector shared by the game and the archived-data tools.
const leg = () => ({ previous: null, position: 0, history: [], stage: 'idle', bottom: 0,
  top: 0, start: 0, last: null, cycles: 0 });
export class KneeCycles {
  constructor(options = {}) { this.config = { ...KNEE_CYCLES, ...options }; this.reset(); }
  reset() { this.legs = [leg(), leg()]; this.time = null; }
  // Change only units, preserving camera-space geometry and phase continuity.
  rescale(factor) {
    for(const state of this.legs){
      for(const key of ['position','bottom','top','lower'])if(Number.isFinite(state[key]))state[key]*=factor;
      for(const point of state.observations??[])point.y*=factor;
      for(const point of state.history)point.y*=factor;
    }
  }
  sample(state, point, time, scale, aspect) {
    const c = this.config;
    const visible = point && Number.isFinite(point.x) && Number.isFinite(point.y)
      && point.x >= 0 && point.x <= aspect && point.y >= 0 && point.y <= 1
      && (point.score === undefined || point.score >= c.score) && Number.isFinite(scale) && scale > 0;
    const previous = state.previous;
    const missed = !visible || !previous || time - previous.time > c.maxGap;
    if (time - state.start > c.maxPeriod && state.stage !== 'idle') state.stage = 'idle';
    state.observations ??= [];
    state.segment ??= 0;
    if (missed) state.segment++;
    state.previous = visible ? { y: point.y, time } : null;
    if (missed) {
      if (visible) state.observations.push({t:time,y:state.position,segment:state.segment,interpolated:!!point.interpolated});
      state.history = [];
      return { visible: !!visible, speed: null, direction: null, stage: state.stage, event: null };
    }
    state.position += (point.y - previous.y) / scale;
    state.observations.push({t:time,y:state.position,segment:state.segment,interpolated:!!point.interpolated});
    while (state.observations.length && state.observations[0].t < time-c.maxPeriod-Math.max(c.window,c.slowWindow)) state.observations.shift();
    state.history.push({ t: time, y: state.position });
    const retainedWindow=c.directionMode==='single'?c.window:Math.max(c.window,c.slowWindow);
    while(state.history.length>2&&state.history[1].t<=time-retainedWindow)state.history.shift();
    const slope=window=>{
      let history=state.history;
      if(window===0)history=history.slice(-2);
      else {let first=0;while(first+1<history.length-1&&history[first+1].t<=time-window)first++;history=history.slice(first);}
      if(history.length<2||time-history[0].t<window-1e-6)return null;
      const mt=history.reduce((n,p)=>n+p.t,0)/history.length,my=history.reduce((n,p)=>n+p.y,0)/history.length;
      let numerator=0,denominator=0;
      for(const p of history){numerator+=(p.t-mt)*(p.y-my);denominator+=(p.t-mt)**2;}
      return denominator>0?numerator/denominator:0;
    };
    const fastSpeed=slope(c.window),slowSpeed=c.directionMode==='single'?null:slope(c.slowWindow);
    const classify=speed=>speed===null?null:speed < -c.speedThreshold?-1:speed>c.speedThreshold?1:0;
    const fastDirection=classify(fastSpeed),slowDirection=classify(slowSpeed);
    let speed=fastSpeed,direction=fastDirection,selectedWindow=c.window;
    if(c.directionMode==='any-strongest'&&slowDirection&&(!fastDirection||Math.abs(slowSpeed)>Math.abs(fastSpeed))
      ||c.directionMode==='fast-first'&&!fastDirection&&slowDirection){speed=slowSpeed;direction=slowDirection;selectedWindow=c.slowWindow;}
    if(direction===null)return{visible:true,speed:null,direction:null,stage:state.stage,event:null,fastSpeed,slowSpeed,selectedWindow};
    // Position/extrema anchoring uses the fast window even if the slow vote fills a rest blip.
    let first=0;while(first+1<state.history.length-1&&state.history[first+1].t<=time-c.window)first++;
    const history=c.window===0?state.history.slice(-2):state.history.slice(first);
    const y=state.position; let event=null, candidate=null;
    const beginRise=()=>{
      const bottom=history.reduce((a,b)=>b.y>a.y?b:a);
      state.stage='up';state.bottom=bottom.y;state.top=y;state.start=bottom.t;
    };
    if (state.stage === 'idle' && direction < 0) {
      beginRise();
    }
    if (state.stage === 'up') {
      state.top=Math.min(state.top,y);
      if (direction>=0) state.stage=state.bottom-state.top>=c.minAmplitude?'top':'idle';
    }
    if (state.stage === 'top') {
      state.top=Math.min(state.top,y);
      if (direction<0) beginRise();
      else if (direction>0) { state.stage='down'; state.lower=y; }
    }
    if (state.stage === 'down') {
      state.lower=Math.max(state.lower,y);
      // A connected descent may complete at its earlier start-height crossing.
      // Confirm only now, and only if cropping improves the pulse integral.
      if(direction>0&&y>=state.bottom&&state.lower-state.top>=c.minAmplitude){
        const probe=validateCycle(state.observations,state.start,time,c);
        if(probe.accepted&&probe.powerWindow?.selection==='matched-start-height'){
          candidate=probe;candidate.completionTrigger='own-height-crossing';
          event={time,period:probe.period,amplitude:probe.amplitude,frequency:1/probe.period};
          state.stage='bottom';state.last=event;state.cycles++;
        }
      }
      if (!event && direction<=0 && state.lower-state.top>=c.minAmplitude) {
        state.stage='bottom';
        const period=time-state.start, amplitude=Math.min(state.bottom-state.top,state.lower-state.top);
        if (period>=c.minPeriod && period<=c.maxPeriod) {
          event={ time, period, amplitude, frequency: 1/period };
          candidate=validateCycle(state.observations,time-period,time,c);
          if (candidate.accepted) {
            candidate.completionTrigger='own-turn';
            event={...event,amplitude:candidate.amplitude,period:candidate.period,
              frequency:1/candidate.period};
            state.last=event; state.cycles++;
          } else event=null;
        }
      } else if(!event&&direction<0) {
        // A short failed return must not swallow the following real lift.
        beginRise();
      }
    }
    if (state.stage === 'bottom') {
      state.lower=Math.max(state.lower,y);
      if (direction<0) beginRise();
    }
    let upperHold=null;
    if(c.maxTopHoldRatio>0&&['up','top','down'].includes(state.stage)&&state.bottom-state.top>=c.minAmplitude){
      const samples=state.observations.filter(p=>p.t>=state.start-1e-9);
      const band=state.top+.15*(state.bottom-state.top);
      if(samples.length>1&&y<=band){
        let first=samples.length-1;while(first>0&&samples[first-1].y<=band)first--;
        let entered=samples[first].t;
        if(first>0){const a=samples[first-1],b=samples[first];entered=a.t+(band-a.y)/(b.y-a.y)*(b.t-a.t);}
        const peakIndex=samples.reduce((best,p,i)=>p.y<samples[best].y?i:best,0);
        let movingUp=0;
        for(let i=1;i<=peakIndex;i++){const a=samples[i-1],b=samples[i],dt=b.t-a.t;if(a.segment===b.segment&&dt>0&&dt<=c.maxGap&&(b.y-a.y)/dt < -c.speedThreshold)movingUp+=dt;}
        const allowance=time-previous.time;
        const budget=c.maxTopHoldRatio*2*Math.max(c.minMovingTime,movingUp)+allowance;
        upperHold={elapsed:time-entered,budget,movingUp,estimatedDown:movingUp};
        if(upperHold.elapsed>budget){
          candidate={accepted:false,reason:'upper-hold-timeout',startTime:state.start,endTime:time,topHold:upperHold.elapsed,topHoldBudget:budget};
          state.stage='idle';state.last=null;upperHold.timedOut=true;
        }
      }
    }
    return { visible: true, speed, direction, stage: state.stage, event, candidate,fastSpeed,slowSpeed,selectedWindow,upperHold };
  }
  finishPaired(legs,time) {
    if(!this.config.oppositeUpCompletion)return legs;
    for(let side=0;side<2;side++){
      const state=this.legs[side],other=this.legs[1-side],current=legs[side],opposite=legs[1-side];
      if(!current?.visible||!opposite?.visible||current.event||state.stage!=='down'
        ||opposite.direction!==-1||other.stage!=='up'
        ||state.previous?.time!==time||other.previous?.time!==time)continue;
      const candidate=validateCycle(state.observations,state.start,time,this.config);
      if(!candidate.accepted){current.oppositeProbeReason=candidate.reason;continue;}
      candidate.completionTrigger='opposite-up';candidate.oppositeConfirmedAt=time;
      const event={time,period:candidate.period,amplitude:candidate.amplitude,frequency:1/candidate.period};
      state.stage='bottom';state.lower=state.position;state.last=event;state.cycles++;
      legs[side]={...current,stage:'bottom',event,candidate};
    }
    return legs;
  }
  update(points,time,scale,aspect=4/3) {
    if (!Number.isFinite(time)) { this.reset(); return {legs:[],events:[]}; }
    if (this.time!==null && time<=this.time) this.reset();
    this.time=time;
    const legs=['left','right'].map((side,i)=>this.sample(this.legs[i],points[side+'_knee'],time,scale,aspect));
    this.finishPaired(legs,time);
    return {legs,events:legs.map(l=>l.event)};
  }
}

// Validate the observed turn/shape, then select supported equal-height boundaries.
// The original extrema retain dwell checks; cropped boundaries need not be at rest.
export function validateCycle(observations,start,end,c=KNEE_CYCLES) {
  const all=observations.filter(p=>p.t>=start-c.window-1e-6&&p.t<=end);
  const reject=(reason,extra={})=>({accepted:false,reason,...extra});
  if(all.length<6)return reject('insufficient-points');
  const peak=all.reduce((a,b)=>b.y<a.y?b:a);
  const before=all.filter(p=>p.t<peak.t),after=all.filter(p=>p.t>peak.t);
  if(!before.length||!after.length)return reject('missing-half');
  const bottom0=before.reduce((a,b)=>b.y>a.y?b:a),bottom1=after.reduce((a,b)=>b.y>a.y?b:a);
  const points=all.filter(p=>p.t>=bottom0.t&&p.t<=bottom1.t);
  const period=bottom1.t-bottom0.t,amplitude=((bottom0.y+bottom1.y)/2-peak.y);
  if(period<c.minPeriod||period>c.maxPeriod)return reject('period',{period});
  if(amplitude<c.minAmplitude)return reject('amplitude',{period,amplitude});
  const closure=Math.abs(bottom1.y-bottom0.y)/amplitude;
  const up=(peak.t-bottom0.t)/period,down=(bottom1.t-peak.t)/period;
  // At 30 Hz phase boundaries are only localized to approximately one frame.
  const intervals=points.slice(1).map((p,i)=>p.t-points[i].t).sort((a,b)=>a-b);
  const frame=intervals[Math.floor(intervals.length/2)];
  const band=peak.y+.15*amplitude;
  const peakIndex=points.indexOf(peak);let left=peakIndex,right=peakIndex;
  while(left>0&&points[left-1].y<=band)left--;
  while(right+1<points.length&&points[right+1].y<=band)right++;
  const crossing=(a,b)=>a.t+(band-a.y)/(b.y-a.y)*(b.t-a.t);
  const topEnter=left>0?crossing(points[left-1],points[left]):points[left].t;
  const topLeave=right+1<points.length?crossing(points[right],points[right+1]):points[right].t;
  const topHold=Math.max(0,topLeave-topEnter);
  const details={period,amplitude,closure,up,down,frame,topHold,topEnter,topLeave,startTime:bottom0.t,turnTime:peak.t,endTime:bottom1.t};
  if(Math.min(bottom0.y,bottom1.y)-peak.y<c.minAmplitude)return reject('return-amplitude',details);
  if(Math.abs(up-.5)>c.halfPhaseTolerance+frame/period)return reject('half-duration',details);
  const peakSpeed=Math.PI*amplitude/period,stopSpeed=c.stopSpeedFraction*peakSpeed;
  const expectedStop=period*Math.asin(c.stopSpeedFraction)/Math.PI;
  let topStop=0,bottomStop=0,covered=0,error=0,symmetricError=0,weight=0,upMovingTime=0,downMovingTime=0;
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i],dt=b.t-a.t;
    if(a.segment!==b.segment||dt>c.maxGap)continue;
    covered+=dt;
    const signedSpeed=(b.y-a.y)/dt;
    if(b.t<=peak.t+1e-9&&signedSpeed < -c.speedThreshold)upMovingTime+=dt;
    if(a.t>=peak.t-1e-9&&signedSpeed > c.speedThreshold)downMovingTime+=dt;
    const mid=(a.y+b.y)/2,speed=Math.abs(b.y-a.y)/dt;
    if(speed<=stopSpeed){
      if(mid<=peak.y+.15*amplitude)topStop+=dt;
      if(mid>=Math.min(bottom0.y,bottom1.y)-.15*amplitude)bottomStop+=dt;
    }
    const t=(a.t+b.t)/2;
    const symmetric=bottom0.y-amplitude*(1-Math.cos(2*Math.PI*(t-bottom0.t)/period))/2;
    // Allowed rise/fall durations may differ; fit each half to its measured extrema.
    const from=t<=peak.t?bottom0:peak,to=t<=peak.t?peak:bottom1;
    const fraction=(t-from.t)/(to.t-from.t);
    const expected=from.y+(to.y-from.y)*(1-Math.cos(Math.PI*fraction))/2;
    error+=(mid-expected)**2*dt;symmetricError+=(mid-symmetric)**2*dt;weight+=dt;
  }
  const coverage=covered/period,shapeError=weight?Math.sqrt(error/weight)/amplitude:Infinity;
  const supportTop=points.filter(p=>p.y<=peak.y+.15*amplitude).length;
  const supportBottom=points.filter(p=>p.y>=Math.min(bottom0.y,bottom1.y)-.15*amplitude).length;
  const observedTop=points.filter(p=>!p.interpolated&&p.y<=peak.y+.15*amplitude).length;
  const observedBottom=points.filter(p=>!p.interpolated&&p.y>=Math.min(bottom0.y,bottom1.y)-.15*amplitude).length;
  Object.assign(details,{coverage,topStop,bottomStop,expectedStop,shapeError,symmetricShapeError:weight?Math.sqrt(symmetricError/weight)/amplitude:Infinity,supportTop,supportBottom,observedTop,observedBottom,upMovingTime,downMovingTime,topHoldRatio:topHold/(upMovingTime+downMovingTime)});
  if(upMovingTime<(c.minMovingTime??0)||downMovingTime<(c.minMovingTime??0))return reject('moving-half-too-short',details);
  if(c.maxTopHoldRatio>0&&topHold>c.maxTopHoldRatio*(upMovingTime+downMovingTime)+frame)return reject('upper-hold-too-long',details);
  if(coverage<c.minCoverage)return reject('missing-coverage',details);
  // Bounded recovered samples count exactly like other input after reacquisition.
  const frameAllowance=(c.dwellFrameTolerance??0)*frame;
  if(frameAllowance>0&&(!supportTop||!supportBottom))return reject('unsupported-extremum',details);
  if(topStop+frameAllowance<c.stopDurationFraction*expectedStop)return reject('no-top-dwell',details);
  if(bottomStop+frameAllowance<c.stopDurationFraction*expectedStop)return reject('no-bottom-dwell',details);
  if(shapeError>c.maxShapeError)return reject('not-sinusoidal',details);
  const candidate={accepted:true,reason:'accepted',...details};
  const powerWindow=selectCycleWindow(candidate,all,c);
  if(!powerWindow)return reject('matched-window',details);
  return {...candidate,powerWindow};
}

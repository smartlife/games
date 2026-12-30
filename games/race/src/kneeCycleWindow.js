import { KNEE_CYCLES } from './config.js';

/**
 * A shallow return must match its endpoint on the ascent; no closure tolerance.
 * A deeper return may match the original start height on the descent, but only
 * when the uncapped pulse integral improves. Power is A/T² for T, hence area A/T.
 * Crossings use connected samples only; confirmation remains at the arrival time.
 */
export function selectCycleWindow(cycle, observations, config=KNEE_CYCLES) {
  const original={startTime:cycle.startTime,endTime:cycle.endTime,amplitude:cycle.amplitude,
    period:cycle.period,rawArea:cycle.amplitude/cycle.period,selection:'original'};
  if(!cycle.accepted)return original;
  const points=observations.filter(p=>p.t>=cycle.startTime-1e-9&&p.t<=cycle.endTime+1e-9);
  const apex=points.find(p=>Math.abs(p.t-cycle.turnTime)<1e-9);
  const start=points.find(p=>Math.abs(p.t-cycle.startTime)<1e-9);
  const end=points.find(p=>Math.abs(p.t-cycle.endTime)<1e-9);
  if(!apex||!start||!end)return null;
  const shallow=end.y<start.y-1e-12;
  let best=shallow?null:original;
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i];
    if(a.segment!==b.segment||b.t-a.t>config.maxGap||b.t<=a.t)continue;
    let startTime=start.t,endTime=end.t,amplitude,selection;
    if(shallow){
      if(b.t>apex.t||a.y<=b.y||a.y<end.y||b.y>end.y)continue;
      startTime=a.t+(a.y-end.y)/(a.y-b.y)*(b.t-a.t);
      amplitude=end.y-apex.y;selection='matched-end-height';
    }else{
      if(a.t<apex.t||a.y>=b.y||a.y>start.y||b.y<start.y)continue;
      endTime=a.t+(start.y-a.y)/(b.y-a.y)*(b.t-a.t);
      amplitude=start.y-apex.y;selection='matched-start-height';
    }
    const period=endTime-startTime;
    if(amplitude<config.minAmplitude-1e-12||period<config.minPeriod-1e-9||period>config.maxPeriod+1e-9)continue;
    const rawArea=amplitude/period;
    if(!best||rawArea>best.rawArea+1e-12)best={startTime,endTime,amplitude,period,rawArea,
      selection,crossingInterpolated:!!(a.interpolated||b.interpolated)};
  }
  return best;
}

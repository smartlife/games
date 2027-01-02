import { KNEE_THROTTLE } from './config.js';

/** One confirmed cycle schedules an immutable rectangular delivery pulse. */
export function createCyclePulse(event, { exponent = 2 } = {}, id = 0) {
  const { side, cycle, detectedAt, confirmedAt } = event;
  const window=cycle.powerWindow??cycle;
  const { amplitude, period, startTime, endTime } = window;
  if (![amplitude,period,startTime,endTime,detectedAt,confirmedAt].every(Number.isFinite)
      || amplitude <= 0 || period <= 0 || confirmedAt < detectedAt || detectedAt < endTime - 1e-9)
    throw Error('Invalid confirmed cycle');
  return { id,side,cycleStart:startTime,cycleEnd:endTime,turnTime:cycle.turnTime,detectedAt,confirmedAt,
    start:confirmedAt,end:confirmedAt+period,amplitude,rawExcursion:Number.isFinite(cycle.torsoLength)?amplitude*cycle.torsoLength:cycle.rawExcursion,
    windowSelection:window.selection??'original',originalStart:cycle.startTime,originalEnd:cycle.endTime,originalPeriod:cycle.period,originalAmplitude:cycle.amplitude,originalRawArea:cycle.amplitude/cycle.period,
    torsoLength:cycle.torsoLength,observedTorsoLength:cycle.observedTorsoLength,
    period,frequency:1/period,weight:1,completionTrigger:cycle.completionTrigger??'own-turn',
    exponent,rawHeight:amplitude/period**exponent,rawArea:amplitude/period**(exponent-1) };
}

/** Exact trailing time mean of uncapped rectangular pulses; unseen history is zero. */
export function meanPulsePower(pulses,time,window,gain=1) {
  return pulses.reduce((sum,p)=>sum+p.rawHeight*Math.max(0,
    Math.min(time,p.end)-Math.max(time-window,p.start)),0)*gain/window;
}

/** Bounded pulse history. Average the summed power before the single final cap. */
export class KneePulsePower {
  constructor(config) { this.config=config;this.reset(); }
  reset() { this.pulses=[];this.count=0; }
  update(time,events=[]) {
    const added=[];
    events.sort((a,b)=>a.confirmedAt-b.confirmedAt||a.side-b.side||a.detectedAt-b.detectedAt);
    for(const event of events){
      const pulse=createCyclePulse(event,{exponent:this.config.powerExponent},this.count++);
      this.pulses.push(pulse);added.push(pulse);
    }
    const window=this.config.powerMeanWindow??KNEE_THROTTLE.powerMeanWindow;
    this.pulses=this.pulses.filter(p=>p.end+window>time);
    const gain=(this.config.powerMultiplier??1)/this.config.fullPower;
    const legs=[0,1].map(side=>this.pulses.filter(p=>p.side===side&&p.start<=time&&p.end>time)
      .reduce((sum,p)=>sum+p.rawHeight,0)*gain);
    const raw=legs[0]+legs[1];
    const averagedRaw=meanPulsePower(this.pulses,time,window,gain);
    return {value:Math.min(1,averagedRaw),raw,averagedRaw,legs,events:added};
  }
}

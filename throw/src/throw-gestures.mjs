/** Pure arena-XY gesture recognition. Times are milliseconds, distances are model units.
 * Hold near the target to grab; release only after a sustained, fast sweep in the configured inward direction.
 * Missing input clears evidence immediately; a longer gap cancels a held object.
 */
export const THROW_CONFIG=Object.freeze({grabRadius:.23,grabHoldMs:350,windowMs:220,
  minTravel:.38,minSpeed:1.8,minDurationMs:70,maxGapMs:160,cancelAfterMs:650,smoothingMs:35,direction:1});
export class ThrowGestures {
  constructor(config={}){this.config={...THROW_CONFIG,...config};this.reset();}
  reset(){this.held=false;this.nearSince=null;this.pickupDurationMs=null;this.samples=[];this.lastTime=null;this.point=null;this.progress=0;}
  update(point,time,target,grabPoint=null){
    const c=this.config;
    const gap=this.lastTime===null?Infinity:time-this.lastTime;
    if(!point||!Number.isFinite(point.x)||!Number.isFinite(point.y)){
      this.samples=[];this.nearSince=null;this.progress=0;this.point=null;
      if(this.held&&gap>c.cancelAfterMs){this.reset();return {type:'cancel'};}
      return null;
    }
    if(gap<=0)return null;
    if(gap>c.maxGapMs){this.samples=[];this.nearSince=null;this.point=null;}
    if(this.held&&gap>c.cancelAfterMs){this.reset();return {type:'cancel'};}
    const a=this.point?1-Math.exp(-gap/c.smoothingMs):1;
    this.point={x:(this.point?.x??point.x)+a*(point.x-(this.point?.x??point.x)),
      y:(this.point?.y??point.y)+a*(point.y-(this.point?.y??point.y))};
    this.lastTime=time;
    if(!this.held){
      const proximity=grabPoint??this.point;
      const dx=Math.abs(proximity.x-target.x)/(c.grabRadiusX??c.grabRadius),dy=Math.abs(proximity.y-target.y)/(c.grabRadiusY??c.grabRadius);
      if((c.rectangularPickup?Math.max(dx,dy):Math.hypot(dx,dy))>1){this.nearSince=null;this.progress=0;return null;}
      // Lock the remaining cooldown into this hold so feedback advances smoothly.
      if(this.nearSince===null){this.nearSince=time;this.pickupDurationMs=c.grabHoldMs+Math.max(0,(c.grabDelayUntil??0)-time);}
      this.progress=Math.min(1,(time-this.nearSince)/this.pickupDurationMs);
      if(this.progress<1)return null;
      this.held=true;this.samples=[{...this.point,time}];return {type:'grab',point:this.point};
    }
    this.samples.push({...this.point,time});
    this.samples=this.samples.filter(p=>time-p.time<=c.windowMs);
    for(const start of this.samples){
      const elapsed=time-start.time,dx=this.point.x-start.x,dy=this.point.y-start.y;
      if(elapsed>=c.minDurationMs&&dx*c.direction>=c.minTravel&&dx*c.direction/(elapsed/1000)>=c.minSpeed){
        const event={type:'throw',point:{...this.point},velocity:{x:dx/(elapsed/1000),y:dy/(elapsed/1000)}};
        this.reset();return event;
      }
    }
    return null;
  }
}

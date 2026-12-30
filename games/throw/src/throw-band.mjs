import {normalQuantile,NORMAL_95} from './normal-distribution.mjs';
/** Shared 5th/95th height cross-sections for both modes. The center traces the deterministic intended impulse, never a sampled outcome.
 * Turns supplies normal
 * speed/angle parameters; Speed supplies deterministic blended velocity samples.
 * The renderer and release fade are independent of the selected mode. */
export function throwBandSections(launch,distance=5,steps=64){
  const {origin,centerSpeed,centerAngle,speedHalfWidth,angleHalfWidth,gravity,direction}=launch;
  const height=(x,speed,angle)=>{
    speed=Math.max(.5,speed);
    const t=x/Math.max(.1,speed*Math.cos(angle));
    return origin.y+speed*Math.sin(angle)*t-.5*gravity*t*t;
  };
  const quantiles=Array.from({length:21},(_,i)=>normalQuantile((i+.5)/21)/NORMAL_95);
  const velocities=launch.velocities??quantiles.flatMap(s=>quantiles.map(a=>{
    const speed=Math.max(.5,centerSpeed+speedHalfWidth*s),angle=centerAngle+angleHalfWidth*a;
    return {x:direction*speed*Math.cos(angle),y:speed*Math.sin(angle)};
  }));
  return Array.from({length:steps+1},(_,i)=>{
    const x=distance*i/steps,heights=[];
    for(const velocity of velocities){
      const t=x/Math.max(.1,velocity.x*direction);
      heights.push(origin.y+velocity.y*t-.5*gravity*t*t);
    }
    heights.sort((a,b)=>a-b);
    const centerTime=launch.centerVelocity?x/Math.max(.1,launch.centerVelocity.x*direction):0;
    const center=launch.centerVelocity
      ?origin.y+launch.centerVelocity.y*centerTime-.5*gravity*centerTime*centerTime
      :height(x,centerSpeed,centerAngle);
    return {x:origin.x+direction*x,low:heights[22],high:heights[418],center};
  });
}
export function throwBandOpacity(age){
  const smooth=t=>t*t*(3-2*t);
  return age<0||age>=.83?0:age<.07?smooth(age/.07):1-smooth((age-.07)/.76);
}

import {normalQuantile,NORMAL_95} from './normal-distribution.mjs';
import {ThrowPractice} from './throw-practice.mjs?v=20261107-hands2';

/** A deterministic band center blends gesture speed/elevation with the nominal launch.
 * Higher influence narrows the random spread. Speed and angle are then sampled
 * independently from normal distributions around the center; collisions alone decide damage.
 * Speed blends 80% gesture velocity with 20% ballistic velocity, with the same
 * accuracy progression narrowing its random speed and target-height ranges.
 * Zero influence preserves the original trigger-only practice variant.
 */
export const DUEL_CONFIG=Object.freeze({health:100,gravity:5.5,targetX:2.6,
  speed:6.5,speedSpread:.09,aimHeight:1.95,heightSpread:1.8,rockRadius:.12,
  gestureWeight:0,gestureInfluence:0,bandSpeedSpread:.18,bandAngleSpread:.24,
  direction:1,uniformHeight:false,launchOrigin:null,originInfluence:0,maxOriginOffset:.15,
  groundHeight:.12,respawnMs:700,maxFlightSeconds:5});
export const ZONE_DAMAGE=Object.freeze({head:50,torso:30,legs:10,miss:0});

/** First segment/ellipse overlap in arena XY, inflated by the projectile radius.
 * Ellipses may rotate to follow bones; this is a gameplay envelope, not mesh
 * triangle collision. The swept query prevents tunnelling at low frame rates. */
export function firstZoneHit(from,to,zones,radius=DUEL_CONFIG.rockRadius){
  let first=null;
  for(const zone of zones){
    const angle=zone.angle??0,c=Math.cos(angle),s=Math.sin(angle);
    const local=p=>({x:(p.x-zone.x)*c+(p.y-zone.y)*s,y:-(p.x-zone.x)*s+(p.y-zone.y)*c});
    const a=local(from),b=local(to),rx=zone.rx+radius,ry=zone.ry+radius;
    if(!(rx>0&&ry>0))continue;
    const dx=(b.x-a.x)/rx,dy=(b.y-a.y)/ry,x=a.x/rx,y=a.y/ry;
    const A=dx*dx+dy*dy,B=2*(x*dx+y*dy),C=x*x+y*y-1;
    let t=null;
    if(C<=0)t=0;
    else if(A>1e-14){const discriminant=B*B-4*A*C;
      if(discriminant>=0){const root=(-B-Math.sqrt(discriminant))/(2*A);if(root>=0&&root<=1)t=root;}}
    if(t===null||first&&t>=first.t)continue;
    const position={x:from.x+(to.x-from.x)*t,y:from.y+(to.y-from.y)*t};
    const q=local(position),nx=q.x/(rx*rx),ny=q.y/(ry*ry),length=Math.hypot(nx,ny)||1;
    first={zone:zone.zone,shielded:Boolean(zone.shielded),t,position,point:{x:position.x-radius*(nx*c-ny*s)/length,y:position.y-radius*(nx*s+ny*c)/length}};
  }
  return first;
}

export class RandomThrowDuel extends ThrowPractice {
  constructor({random=Math.random,config={}}={}){
    super();this.config={...DUEL_CONFIG,...config};this.random=random;
    this.health=this.config.health;this.finished=false;this.lastImpact=null;this.flightAge=0;
  }
  reset(){
    // Capture/model changes may reset a stone, but cannot revive a defeated troll.
    if(this.finished)return;
    super.reset();this.lastLaunch=null;this.flightAge=0;this.releaseOffset={x:0,y:0};
  }
  restart(){
    this.health=this.config.health;this.finished=false;this.lastImpact=null;this.count=0;this.pickupReadyAt=0;this.reset();
  }
  input(point,now,grip=null){
    if(this.finished)return;
    const previous=this.state;
    super.input(point,now,grip);
    if(previous!=='flying'&&this.state==='flying'){
      const gesture={...this.velocity};
      const c=this.config,weight=Math.min(.5,Math.max(0,c.gestureInfluence));
      const bandScale=1+2*(.5-weight);
      // Keep the original Speed spread for level-1 warriors.
      const speedScale=c.gestureWeight&&weight>0?bandScale/1.8:1;
      const speedSpread=c.speedSpread*speedScale,heightSpread=c.heightSpread*speedScale;
      const speed=c.speed*(1+(this.random()*2-1)*speedSpread);
      const palm={...this.position},gestureVelocity={...this.velocity};
      // Turns keeps a small bounded release-position offset; Speed uses the palm.
      // frame bounds hand influence to the release point, never the sampled target.
      if(c.launchOrigin){
        const bounded=value=>Math.max(-c.maxOriginOffset,Math.min(c.maxOriginOffset,value*c.originInfluence));
        this.position={x:c.launchOrigin.x+bounded(palm.x-c.launchOrigin.x),y:c.launchOrigin.y+bounded(palm.y-c.launchOrigin.y)};
      }
      this.releaseOffset={x:palm.x-this.position.x,y:palm.y-this.position.y};
      const spread=c.uniformHeight?this.random()*2-1:this.random()+this.random()-1;
      const aimY=c.aimHeight+spread*heightSpread;
      const flightTime=Math.max(.2,Math.abs(c.targetX-this.position.x)/speed);
      this.lastLaunch={aimY,randomSpread:spread,flightTime};
      this.velocity={x:c.direction*speed,y:(aimY-this.position.y+.5*c.gravity*flightTime*flightTime)/flightTime};
      if(c.gestureWeight){
        // Blend actual gesture velocity with randomized ballistic velocity.
        const w=c.gestureWeight;
        this.velocity={x:w*gestureVelocity.x+(1-w)*this.velocity.x,y:w*gestureVelocity.y+(1-w)*this.velocity.y};
        // Describe the same conditional distribution used by Speed physics.
        // Deterministic quantiles do not consume gameplay random draws.
        const velocities=[];
        for(let i=0;i<21;i++)for(let j=0;j<21;j++){
          const randomSpeed=c.speed*(1+((i+.5)/21*2-1)*speedSpread);
          const q=(j+.5)/21;
          const spread=c.uniformHeight?q*2-1:q<.5?Math.sqrt(2*q)-1:1-Math.sqrt(2*(1-q));
          const targetY=c.aimHeight+spread*heightSpread;
          const time=Math.max(.2,Math.abs(c.targetX-this.position.x)/randomSpeed);
          velocities.push({x:w*gestureVelocity.x+(1-w)*c.direction*randomSpeed,
            y:w*gestureVelocity.y+(1-w)*(targetY-this.position.y+.5*c.gravity*time*time)/time});
        }
        const nominalTime=Math.max(.2,Math.abs(c.targetX-this.position.x)/c.speed);
        const centerVelocity={x:w*gestureVelocity.x+(1-w)*c.direction*c.speed,
          y:w*gestureVelocity.y+(1-w)*(c.aimHeight-this.position.y+.5*c.gravity*nominalTime*nominalTime)/nominalTime};
        this.lastLaunch={...this.lastLaunch,velocities,centerVelocity};
      }else if(weight>0){
        const nominalTime=Math.max(.2,Math.abs(c.targetX-this.position.x)/c.speed);
        const nominalY=(c.aimHeight-this.position.y+.5*c.gravity*nominalTime*nominalTime)/nominalTime;
        const randomSpeed=Math.hypot(c.speed,nominalY);
        const randomAngle=Math.atan2(nominalY,c.speed);
        const gestureSpeed=Math.max(2,Math.min(12,Math.hypot(gesture.x,gesture.y)));
        const gestureAngle=Math.atan2(gesture.y,Math.abs(gesture.x));
        const centerSpeed=randomSpeed*(1-weight)+gestureSpeed*weight;
        const centerAngle=randomAngle*(1-weight)+gestureAngle*weight;
        // Early levels widen the noise; randomness never shifts the intended center.
        const speedHalfWidth=centerSpeed*c.bandSpeedSpread*bandScale,angleHalfWidth=c.bandAngleSpread*bandScale;
        const sampledSpeed=Math.max(.5,centerSpeed+normalQuantile(this.random())*speedHalfWidth/NORMAL_95);
        const sampledAngle=centerAngle+normalQuantile(this.random())*angleHalfWidth/NORMAL_95;
        this.velocity={x:c.direction*sampledSpeed*Math.cos(sampledAngle),y:sampledSpeed*Math.sin(sampledAngle)};
        this.lastLaunch={...this.lastLaunch,origin:{...this.position},centerSpeed,centerAngle,
          speedHalfWidth,angleHalfWidth,gravity:c.gravity,direction:c.direction,influence:weight};
      }
      // Both modes expose one launch contract to the shared band renderer.
      this.lastLaunch={...this.lastLaunch,origin:{...this.position},gravity:c.gravity,direction:c.direction};
      this.flightAge=0;
    }
  }
  resolve(zone,now,point){
    const damage=(this.config.damage??ZONE_DAMAGE)[zone]??0;
    this.health=Math.max(0,this.health-damage);
    this.lastImpact={id:this.count,zone,damage,point:{...point},health:this.health,time:now,direction:Math.sign(this.velocity.x)||1};
    this.gestures.reset();this.velocity={x:0,y:0};
    this.finished=this.health<=0;
    this.state=this.finished?'finished':'landed';this.landedAt=now;
    // Speed pickup starts immediately; its hold includes the remaining recovery.
    if(!this.finished&&this.config.immediatePickup){
      this.pickupReadyAt=now+this.config.respawnMs;this.reset();
    }
  }
  step(dt,now,zones=[]){
    if(this.finished||!Number.isFinite(dt)||dt<=0)return;
    if(this.state==='flying'){
      // Subdivide the parabola before swept collision; at most 1/120 s per chord.
      let remaining=Math.min(dt,.25);
      while(remaining>1e-9&&this.state==='flying'){
        const h=Math.min(remaining,1/120),a={...this.position},v=this.velocity,c=this.config;
        const b={x:a.x+v.x*h,y:a.y+v.y*h-.5*c.gravity*h*h};
        const hit=firstZoneHit(a,b,zones,c.rockRadius);
        // Ground contact competes with body contact along the same chord.
        const ground=b.y<=c.groundHeight?(a.y<=c.groundHeight?0:(a.y-c.groundHeight)/(a.y-b.y)):Infinity;
        if(hit&&hit.t<=ground){this.position=hit.position;this.resolve(hit.zone,now,hit.point);}
        else if(ground<=1){this.position={x:a.x+(b.x-a.x)*ground,y:c.groundHeight};this.resolve('miss',now,this.position);}
        else{this.position=b;this.velocity.y-=c.gravity*h;}
        this.flightAge+=h;remaining-=h;
        if(this.state==='flying'&&(this.flightAge>=c.maxFlightSeconds||(this.position.x-c.targetX)*c.direction>3))this.resolve('miss',now,this.position);
      }
    }
    if(this.state==='landed'&&now-this.landedAt>=this.config.respawnMs)this.reset();
  }
}

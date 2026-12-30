import {ThrowGestures} from './throw-gestures.mjs?v=20261107-hands2';
/** A single reusable rock: waiting -> held -> flying -> landed -> waiting.
 * All state and gravity use XY only. Rendering and pose inference are adapters.
 */
export class ThrowPractice {
  constructor(){this.spawn={x:-2.7,y:2.25};this.gestures=new ThrowGestures();this.count=0;this.reset();}
  reset(){this.gestures.reset();this.state='waiting';this.position={...this.spawn};this.velocity={x:0,y:0};this.landedAt=null;this.releaseSpeed=null;}
  input(point,now,grip=null){
    if(!['waiting','held'].includes(this.state))return;
    const event=this.gestures.update(point,now,this.spawn,grip);
    if(event?.type==='cancel'){this.reset();return;}
    if(event?.type==='grab')this.state='held';
    if(this.state==='held'&&point)this.position={...(grip??this.gestures.point)};
    if(event?.type==='throw'){
      this.releaseSpeed=Math.abs(event.velocity.x);
      this.state='flying';this.position={...(grip??event.point)};
      this.velocity={x:Math.max(-9,Math.min(9,event.velocity.x*1.6)),y:Math.max(-5,Math.min(8,event.velocity.y*1.6))};
      this.count++;
    }
  }
  step(dt,now){
    if(this.state==='flying'){
      this.position.x+=this.velocity.x*dt;
      this.position.y+=this.velocity.y*dt-.5*5.5*dt*dt;this.velocity.y-=5.5*dt;
      if(this.position.y<=.12){this.position.y=.12;this.state='landed';this.landedAt=now;}
    }
    if(this.state==='landed'&&now-this.landedAt>=700)this.reset();
  }
}

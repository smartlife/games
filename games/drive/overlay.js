import { paceNote } from './race.js';
import { transmission } from './motor.js';
export { framing } from './framing.js';
import { paints } from './models.js';

const orange = '#ff7232', mint = '#59ffda', ink = '#0c1934e6';

function circle(ctx,x,y,r,color,width = 0,fraction = 1) {
  ctx.beginPath();
  ctx.arc(x,y,r,-Math.PI/2,Math.PI*(fraction*2-0.5));
  if (width) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  } else {
    ctx.fillStyle = color;
    ctx.fill();
  }
}

function line(ctx,color,width,...points) {
  ctx.beginPath();
  for (const [x,y] of points) ctx.lineTo(x,y);
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
}

function label(ctx,text,x,y,size,color = 'white') {
  ctx.font = 'italic 900 '+size+'px Arial,sans-serif';
  ctx.textAlign = 'center';
  ctx.fillStyle = color;
  ctx.fillText(text,x,y);
}

// The two halves of the transparent instrument atlas share the same scale.
// Draw the wheel about its hub in the camera and gesture demonstration.
const art = typeof Image==='undefined' ? null : new Image();
if (art) art.src = new URL('./instruments.png',import.meta.url).href;
function sprite(ctx,dial,r) {
  if (!art?.naturalWidth) return;
  ctx.drawImage(art,dial?887:0,0,887,887,-r,-r,2*r,2*r);
}

// Feather the mirrored inset on a separate layer so transparent edges
// reveal the road. The wheel stays sharp and follows the measured wrists.
let inset;
function hands(ctx,video,input,wheel,lock=wheel) {
  const vw=video.videoWidth,vh=video.videoHeight;
  if (!vw || !vh) return;
  const scale=Math.min(innerWidth*0.34/vw,innerHeight*0.29/vh,280/vw);
  const w=Math.round(vw*scale),h=Math.round(vh*scale),x=14,y=innerHeight-h-56;
  inset??=document.createElement('canvas');
  if (inset.width!==w || inset.height!==h) {
    inset.width=w;
    inset.height=h;
  }
  const c=inset.getContext('2d');
  c.clearRect(0,0,w,h);
  c.save();
  c.beginPath();
  c.roundRect(0,0,w,h,Math.min(w,h)*0.18);
  c.clip();
  c.translate(w,0);
  c.scale(-1,1);
  c.drawImage(video,0,0,w,h);
  c.restore();
  // Use screen coordinates after mirroring. A steady wash at full lock
  // shares the inset's edge feather and stays behind the wheel.
  if (Math.abs(lock)>=1) {
    c.save();
    c.globalCompositeOperation='source-atop';
    c.translate(lock<0?0:w,h/2);
    c.scale(w*0.36,h*0.72);
    const glow=c.createRadialGradient(0,0,0,0,0,1);
    glow.addColorStop(0,'#fff9baff');
    glow.addColorStop(0.2,'#ffcf28cf');
    glow.addColorStop(0.52,'#ffac0068');
    glow.addColorStop(1,'#ffac0000');
    c.fillStyle=glow;
    c.fillRect(-1,-1,2,2);
    c.restore();
  }
  c.save();
  c.globalCompositeOperation='destination-in';
  for(const [dx,dy] of [[w,0],[0,h]]) {
    const fade=c.createLinearGradient(0,0,dx,dy);
    for(const n of [0,0.065,0.935,1]) fade.addColorStop(n,n===0||n===1?'transparent':'black');
    c.fillStyle=fade;
    c.fillRect(0,0,w,h);
  }
  c.restore();
  const [a,b]=input.wrists.map(p=>[w-p.x*scale,p.y*scale]);
  const r=Math.min(w*0.31,Math.max(14,Math.hypot(a[0]-b[0],a[1]-b[1])/2));
  c.save();
  c.translate((a[0]+b[0])/2,(a[1]+b[1])/2);
  c.rotate(wheel*1.92);
  sprite(c,false,r*1.1);
  c.restore();
  ctx.save();
  ctx.shadowColor='#04102688';
  ctx.shadowBlur=14;
  ctx.shadowOffsetY=5;
  ctx.drawImage(inset,x,y);
  ctx.restore();
}

const guide=typeof Image==='undefined'?null:new Image();
if (guide) guide.src=new URL('./guide.png',import.meta.url).href;

// A still driver keeps the hands easy to compare. Only the arrows pulse.
function demonstration(ctx,x,y,size,t,action,progress) {
  ctx.save();
  ctx.translate(x,y);
  ctx.scale(size,size);
  circle(ctx,0,0,0.46,ink);
  if (guide?.naturalWidth) ctx.drawImage(guide,-0.46,-0.46,0.92,0.92);
  for (const k of [-1,1]) {
    ctx.save();
    ctx.translate(k*0.38,0.075);
    if (action==='TURN') ctx.rotate(k*Math.sin(t*2.6)>0?Math.PI:0);
    else if (action==='GAS') ctx.rotate(Math.PI);
    for (const a of [-0.05,0.055]) {
      const d=a+0.025*Math.sin(5*t);
      const points=[[-0.063,d],[0,d+0.05],[0.063,d]];
      line(ctx,ink,0.077,...points);
      line(ctx,mint,0.038,...points);
    }
    ctx.restore();
  }
  if(progress) circle(ctx,0,0,0.48,mint,0.025,progress);
  ctx.restore();
}

function turnSign(ctx,note,w,h) {
  const size=Math.min(w*0.17,h*0.16);
  ctx.save();
  ctx.translate(w-size*0.72,h*0.22);
  ctx.scale(size*note.direction,size);
  ctx.shadowColor=note.brake?'#ff1422':'#05163288';
  ctx.shadowBlur=size*0.22;
  ctx.fillStyle=note.brake?'#ed152b':ink;
  ctx.beginPath();
  ctx.roundRect(-0.5,-0.5,1,1,0.21);
  ctx.fill();
  ctx.shadowBlur=0;
  ctx.strokeStyle=note.brake?'white':'#a2f6ed';
  ctx.lineWidth=0.028;
  ctx.stroke();
  ctx.lineWidth=0.125;
  ctx.lineJoin='round';
  ctx.beginPath();
  ctx.moveTo(-0.22,0.33);
  ctx.lineTo(-0.22,0.04);
  ctx.quadraticCurveTo(-0.22,-0.16,-0.02,-0.16);
  ctx.lineTo(0.24,-0.16);
  ctx.moveTo(0.09,-0.35);
  ctx.lineTo(0.3,-0.16);
  ctx.lineTo(0.09,0.035);
  ctx.stroke();
  ctx.restore();
}

export function dashboard(ctx,video,input,race,countdown,time,hold) {
  const { course,player } = race;
  const w = innerWidth, h = innerHeight;
  const top = h*0.029, left = w*0.03;
  const progress = s=>left+s/course.length*(w-2*left);
  line(ctx,ink,7,[left,top],[w-left,top]);
  line(ctx,orange,6,[left,top],[progress(player.s),top]);
  for (const car of [...race.cars].reverse()) {
    circle(ctx,progress(car.s),top,car.id ? 5 : 8,'#'+paints[car.id].toString(16).padStart(6,'0'));
    circle(ctx,progress(car.s),top,car.id ? 5 : 8,'white',1.5);
  }
  dial(ctx,player,input);
  hands(ctx,video,input,player.steer,player.lock);
  const note=!countdown && paceNote(race,race.brakeCue);
  race.brakeCue=!!note?.brake;
  if (note) turnSign(ctx,note,w,h);
  if (countdown && hold && input.drop) travel(ctx,input,hold,w,h);
}

// The outer rev counter shares RPM with the motor. Split bottom arcs
// show proportional brake and throttle pressure around the gear readout.
export function dial(ctx,car,input) {
  const r=Math.min(132,innerHeight*0.162,innerWidth*0.185);
  const {rpm,gear}=transmission(car.speed,input.pedal);
  ctx.save();
  ctx.translate(innerWidth-r-14,innerHeight-r-18);
  ctx.scale(r/100,r/100);
  ctx.shadowColor='#070918bb';
  ctx.shadowBlur=12;
  sprite(ctx,true,100);
  ctx.shadowBlur=0;
  function arc(radius,a,b,color,width) {
    ctx.beginPath();
    ctx.arc(0,0,radius,a*Math.PI,b*Math.PI);
    ctx.strokeStyle=color;
    ctx.lineWidth=width;
    ctx.stroke();
  }
  ctx.lineCap='butt';
  const end=0.81+1.38*rpm/7000;
  for(let i=0;i<70;i++) {
    const a=0.81+i*1.38/70;
    const lit=i<rpm/100;
    const tint=i>=58?'#ff4928':i>=49?'#ffb542':'#57efff';
    arc(70,a,a+0.015,lit?tint:'#344155',i%10===0?12:7);
  }
  for(let i=0;i<=7;i++){
    const a=(0.81+i*1.38/7)*Math.PI;
    label(ctx,i,56*Math.cos(a),56*Math.sin(a)+4,11,i>5?'#ff8751':'white');
  }
  ctx.save();
  ctx.rotate(end*Math.PI);
  ctx.fillStyle='#ff5628';
  ctx.shadowColor='#ff4013';
  ctx.shadowBlur=6;
  ctx.beginPath();
  ctx.moveTo(77,0);
  ctx.lineTo(45,-2.2);
  ctx.lineTo(45,2.2);
  ctx.fill();
  ctx.restore();
  label(ctx,Math.round(car.speed*3.6),0,11,42);
  label(ctx,'KM/H',0,24,9,'#b8cedd');
  label(ctx,'RPM × 1000',0,-26,7,'#a7c6db');
  // Separate the pedal from RPM. Full power lights the entire stack red.
  const power=Math.abs(input.pedal);
  const color=input.pedal<0?'#4bdcff':power>=0.999?'#ff193a':'#ffb12b';
  ctx.fillStyle=ink;
  ctx.beginPath();
  ctx.roundRect(-139,-80,36,160,9);
  ctx.fill();
  for(let i=0;i<12;i++) {
    const on=power*12>i;
    ctx.fillStyle=on?color:'#3b4c63';
    ctx.shadowColor=color;
    ctx.shadowBlur=on && power>=0.999?12:0;
    ctx.fillRect(-134,52-i*11,26,8);
  }
  ctx.shadowBlur=0;
  label(ctx,input.pedal<0?'BRK':'GAS',-121,73,10,'white');
  label(ctx,gear,0,53,19,orange);
  ctx.restore();
}

// Show distance to the hand-height threshold immediately. Once reached,
// chevrons fill in the direction of travel for the duration of the hold.
function travel(ctx,input,hold,w,h) {
  const back=hold.action==='back'||(!hold.action && input.drop>0);
  const effort=back?input.drop:input.lift;
  if (hold.blocked || (!effort && !hold.action)) return;
  const unit=Math.min(w*0.046,h*0.055);
  ctx.save();
  ctx.translate(w/2,h*0.866);
  if (!back) ctx.rotate(Math.PI);
  ctx.scale(unit,unit);
  ctx.fillStyle=ink;
  ctx.beginPath();
  ctx.roundRect(-0.71,-1.78,1.42,3.55,0.58);
  ctx.fill();
  const color=back?'#ffa360':mint;
  for(let i=0;i<5;i++) {
    const y=-1.38+i*0.61;
    const lit=hold.action?i<=hold.progress*5:i<effort*5;
    line(ctx,lit?color:'#556580',0.16,[-0.36,y],[0,y+0.22],[0.36,y]);
  }
  ctx.restore();
}

// Racing signs identify destinations. Steering latches a lane while the
// animated wheel demonstrates turning, lifting to confirm and lowering to exit.
export function lobby(ctx,video,input,hold,stage,t,difficulty,title,courses,selectedSide) {
  const w=innerWidth,h=innerHeight,u=Math.min(w,h);
  const side=selectedSide ?? (hold.choice==='left'?-1:hold.choice==='right'?1:0);
  const signs=stage==='result'?['REPLAY','REPLAY','MENU']:['⚙','SOLO','RIVALS'];
  const run=(hold.approach||0)-0.55*(hold.reverse||0);
  const b=Math.min(w*0.27,h*0.31)*(1+run*0.22);
  const y=h*((w<h?0.274:0.36)+run*(w<h?0.18:0.135));
  ctx.save();
  ctx.shadowColor='#061528aa';
  ctx.shadowBlur=12;
  if(stage==='result') label(ctx,title.toUpperCase(),w/2,h*0.105,u*0.055);
  for(const k of [-1,0,1]) {
    if((stage==='result'||stage==='settings') && !k) continue;
    const active=side===k || (stage==='result' && !side && k===-1);
    // Bring the selected gate onto the projected lane as the camera follows.
    const x=w/2+k*b*(stage==='settings'?0.63:1.14)*(active?1-0.32*run:1);
    ctx.save();
    ctx.translate(x,y);
    if (active) ctx.scale(1+run*0.11,1+run*0.11);
    else ctx.globalAlpha=1-0.8*Math.max(0,run);
    ctx.transform(1,0,-0.12,1,0,0);
    ctx.fillStyle=active?orange:ink;
    ctx.fillRect(-b/2,-b*0.19,b,b*0.38);
    ctx.shadowBlur=0;
    ctx.fillStyle=active?'#ffdea1':'#76dacd';
    ctx.fillRect(-b/2,b*0.17,b,b*0.024);
    if(active && hold.action==='go' && hold.progress) {
      ctx.fillStyle=mint;
      ctx.fillRect(-b/2,b*0.13,b*hold.progress,b*0.064);
    }
    if(stage==='levels') {
      const route=courses[k+1];
      label(ctx,'0'+(k+2),-b*0.31,b*0.065,b*0.19);
      const points=[];
      for(let j=0;j<=90;j++) {
        const p=route.at(route.length*j/90);
        points.push([b*(-0.13+0.56*j/90),b*(-0.08-p.x*0.00044)]);
      }
      line(ctx,'#fff6df',b*0.019,...points);
      label(ctx,(route.length/1000).toFixed(2)+' km',b*0.15,b*0.12,b*0.075);
    } else if(stage==='settings') {
      for(let j=0;j<k+2;j++) {
        const offset=(j-(k+1)/2)*b*0.18;
        line(ctx,'white',b*0.043,[offset-b*0.04,-b*0.075],[offset+b*0.04,0],[offset-b*0.04,b*0.075]);
      }
    } else if (stage==='menu' && k!==-1) {
      // One coupe versus a pack. Keep the choice legible without words.
      ctx.scale(b,b);
      for (const offset of (k===0?[0]:[-0.245,0.245,0])) {
        ctx.save();
        ctx.translate(offset,offset?-0.034:0.012);
        if (offset) ctx.scale(0.72,0.72);
        ctx.fillStyle='#fff6df';
        ctx.beginPath();
        ctx.roundRect(-0.157,-0.04,0.314,0.115,0.025);
        ctx.fill();
        line(ctx,'#fff6df',0.024,[-0.13,-0.034],[-0.085,-0.106],[0.085,-0.106],[0.13,-0.034]);
        for (const side of [-1,1]) {
          ctx.fillRect(side*0.117-0.025,0.066,0.05,0.036);
          ctx.fillStyle=active?'#bc3718':'#172642';
          ctx.fillRect(side*0.096-0.037,-0.01,0.074,0.025);
          ctx.fillStyle='#fff6df';
        }
        ctx.restore();
      }
    } else label(ctx,signs[k+1],0,b*0.055,stage==='menu'?b*0.26:b*0.153);
    if(stage==='settings' && difficulty===(k>0?1:0)) circle(ctx,0,-b*0.13,b*0.025,mint);
    ctx.restore();
  }
  ctx.restore();
  hands(ctx,video,input,input.steering);
  const r=Math.min(w*0.112,h*0.102);
  const x=w-r-22,cy=h-r-42;

  // The start screen has no parent. Steering teaches forward confirmation
  // even when turning leaves one wrist near the brake threshold.
  if (stage!=='menu' || input.lift>0 || hold.action==='go') travel(ctx,input,hold,w,h);
  const action=stage==='menu' ? (hold.turned || hold.action==='go'?'GAS':'TURN')
    : hold.action==='back'||input.drop>0.25?'BRAKE'
    : hold.action==='go'||input.lift>0.6||hold.turned?'GAS':'TURN';
  demonstration(ctx,x,cy,r*2,t,action,hold.progress);
}

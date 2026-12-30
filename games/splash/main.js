import { setupCamera } from '../../engine/upperBodyCamera.js';
import { titles } from './art.js';
const CONTROL_POINTS = ['left_wrist','right_wrist'];

let zoneTime = 0;
import { drawUpperBodyGuide } from '../../engine/framing.js';
import { createPoseTrace } from '../../engine/poseTrace.js';
import { painting, stamp } from './paint.js';

const find = selector => document.querySelector(selector);
const preview = find('video'), canvas = find('canvas'), ctx = canvas.getContext('2d');
const panel = find('aside'), model = find('select');
const key = 'cv-games.splash.model';
try { if (localStorage.getItem(key) === 'Lightning') model.value = 'Lightning'; } catch {}
const trace = createPoseTrace('splash');
let state = 'loading', message, last = -Infinity, stable, missing = CONTROL_POINTS;
let index = Math.floor(Math.random()*titles.length), page = painting(index,innerWidth/innerHeight);
let hands = [], tool = 0, color = 0, brush, hold, elapsed = 0, previous = 0;
let size, radius, targets, drift = 0;

function clear() {
  hands = [];
  hold = stable = undefined;
}

function select() {
  brush = stamp(tool, page.colors[color]);
}

// Independent random choices give each new group its own starting look.
function startGroup() {
  zoneTime = drift = 0;
  hold = undefined;
  color = Math.floor(Math.random()*page.colors.length);
  tool = Math.floor(Math.random()*icons.length);
  select();
  positionTools();
}

// Use the same coordinates for rendering and hit testing. Freeze motion
// during a dwell so players never need to chase an option to confirm it.
function positionTools() {
  const t = Math.min(1,Math.max(0,(drift-1200)/3400));
  const ease = t*t*(3-2*t);
  const inset = innerWidth*.235*(1-ease) + radius*1.45*ease;
  targets = Array.from({length:8},(_,id) => ({
    id, x:id<4 ? inset : innerWidth-inset,
    y:innerHeight*(.205+(id%4)*.196+.09*Math.sin(drift/1450)*(id<4?1:-1))
  }));
}

function layout() {
  canvas.width = innerWidth;
  canvas.height = innerHeight;
  size = Math.min(innerWidth, innerHeight);
  radius = size*.062;
  positionTools();
  clear();
}
layout();
window.addEventListener('resize',layout);

// Project raw wrist pixels through the same cover crop and mirror as the video.
function project({x,y}) {
  const scale = Math.max(innerWidth/preview.videoWidth,innerHeight/preview.videoHeight);
  return { x:innerWidth/2+(preview.videoWidth/2-x)*scale,
    y:innerHeight/2+(y-preview.videoHeight/2)*scale };
}

function local(p) {
  return {x:p.x*page.width/innerWidth, y:p.y*page.height/innerHeight};
}

function buttons() {
  return state === 'result' ? [
    {x:radius*1.55,y:innerHeight*.52,id:8,label:'↻  Next'},
    {x:innerWidth-radius*1.55,y:innerHeight*.52,id:9,label:'⌂  Menu'}
  ] : targets;
}

// A dwell captures both hands to avoid stray strokes while changing paint.
function control(old, time) {
  for (const [i,p] of hands.entries()) {
    if (!p) continue;
    const hit = buttons().find(t => Math.hypot(p.x-t.x,p.y-t.y)<radius*1.3);
    if (!hit) continue;
    if (hold?.id !== hit.id || hold.i !== i) hold = {id:hit.id,i,start:time};
    if (time-hold.start >= 650 && !hold.done) {
      hold.done = true;
      if (hit.id === 9) location.assign('../../');
      else if (hit.id === 8) {
        index = (index+1)%titles.length;
        page = painting(index,innerWidth/innerHeight);
        state = 'ready';
        clear();
      } else {
        if (hit.id < 4) color = hit.id;
        else tool = hit.id-4;
        select();
      }
    }
    return 'select';
  }
  const released = hold;
  hold = undefined;
  if (released || state !== 'play') return 'idle';
  let moved = false;
  hands.forEach((p,i) => {
    if (!p || !old[i]) return;
    const a = local(old[i]), b = local(p);
    if (Math.hypot(a.x-b.x,a.y-b.y)<4) return;
    page.stroke(a,b,brush,tool);
    moved = true;
  });
  return moved ? 'paint' : 'idle';
}

// Keep left and right slots stable so a returning wrist never joins the other stroke.
function readBody(pose) {
  const wrists = CONTROL_POINTS.map(name => pose?.keypoints?.find(p => p.name===name && p.score>=.3));
  return { wrists, missing: CONTROL_POINTS.filter((_,i)=>!wrists[i]) };
}

// Count only visible play time. Losing the last hand freezes the current page.
function tick(dt) {
  if (!hands.length || !panel.hidden) return;
  if (state === 'reveal') {
    elapsed += dt;
    if (elapsed >= 1000) state = 'result';
  } else if (state === 'play') {
    zoneTime += dt;
    if (!hold || hold.done) {
      drift += dt;
      positionTools();
    }
    if (zoneTime < page.duration) return;
    page.advance();
    zoneTime = 0;
    hold = undefined;
    if (page.colors) startGroup();
    else {
      state = 'reveal';
      elapsed = 0;
    }
  }
}

// Require fresh, continuous samples for countdowns, selections and strokes.
function onSample(sample,time,points=[]) {
  if (state === 'loading') state = 'ready';
  missing = sample.missing;
  if (time-last>450 || missing.length===2 || !panel.hidden) clear();
  last = time;
  let action = 'paused';
  if (missing.length<2 && panel.hidden) {
    stable ??= time;
    const old = hands;
    hands = sample.wrists.map(p=>p && project(p));
    if (state === 'ready' && time-stable>=3000) {
      state = 'play';
      startGroup();
    } else if (time-stable>=350 && ['play','result'].includes(state)) action = control(old,time);
  }
  trace.record({time,state,index,zone:page.order[page.step],progress:zoneTime/page.duration,
    tool,color,action,hands,hold:hold && {...hold},missing,source:model.value,
    video:[preview.videoWidth,preview.videoHeight],viewport:[innerWidth,innerHeight],
    points:points.map(({name,x,y,score})=>[name,x,y,score])});
  if (!panel.hidden) find('p').textContent = state+' · '+(missing.join(', ') || 'Tracking');
}

const dark = '#292042', yellow = '#fff269';
function circle(x,y,r,fill,edge='white',width=3) {
  ctx.beginPath();
  ctx.arc(x,y,r,0,Math.PI*2);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = edge;
  ctx.lineWidth = width;
  ctx.stroke();
}

function label(text,x,y,font,fill='white') {
  ctx.font = '900 '+font+'px system-ui';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineWidth = 5;
  ctx.strokeStyle = dark;
  ctx.lineJoin = 'round';
  ctx.strokeText(text,x,y,innerWidth*.94);
  ctx.fillStyle = fill;
  ctx.fillText(text,x,y,innerWidth*.94);
}

// Show the actual brush texture and an expanding ring during dwell.
function controls(now) {
  for (const {id,x,y,label:title} of buttons()) {
    const selected = id<4 ? color===id : tool===id-4;
    circle(x,y,radius,id<4?page.colors[id]:dark,selected?yellow:'white',selected?6:2);
    if (title) label(title,x,y,radius*.46);
    else if (id>=4) ctx.drawImage(icons[id-4],x-radius*.85,y-radius*.85,radius*1.7,radius*1.7);
    if (hold?.id===id) {
      ctx.beginPath();
      ctx.arc(x,y,radius*1.16,-Math.PI/2,-Math.PI/2+Math.PI*2*Math.min(1,(now-hold.start)/650));
      ctx.strokeStyle = yellow;
      ctx.lineWidth = 5;
      ctx.stroke();
    }
  }
}
const icons = [0,1,2,3].map(i=>stamp(i,'#ff9caf'));

// Crossfade the two opaque pages over one second of tracked play.
function draw(now) {
  requestAnimationFrame(draw);
  const dt = Math.min(100,now-previous);
  previous = now;
  if (now-last>450) clear();
  ctx.clearRect(0,0,innerWidth,innerHeight);
  const mid = innerWidth/2;
  if (['loading','error'].includes(state)) {
    label('Splash Surprise',mid,innerHeight*.4,size*.09,yellow);
    label(message,mid,innerHeight*.54,Math.max(17,size*.04));
    return;
  }
  tick(dt);
  if (state==='ready') {
    drawUpperBodyGuide(ctx,innerWidth,innerHeight,now-last>450?CONTROL_POINTS:missing);
    label('Splash Surprise',mid,innerHeight*.1,size*.075,yellow);
    if (hands.length) label(Math.max(1,3-Math.floor((now-stable)/1000)),mid,innerHeight*.48,size*.19);
  } else {
    const show = (layer,alpha) => {
      ctx.globalAlpha = alpha;
      ctx.drawImage(layer.canvas,0,0,innerWidth,innerHeight);
      ctx.globalAlpha = 1;
    };

    show(page.messy,state === "play" ? .72 : 1);
    if (state==='play') {
      show(page.gaps,.17);
      show(page.hint,.95);
      label('✦  '+(page.step+1)+' / '+page.order.length+'   ·   '+Math.ceil((page.duration-zoneTime)/1000)+'s',mid,radius*.9,radius*.74);
      ctx.fillStyle = dark;
      ctx.fillRect(0,innerHeight-10,innerWidth,10);
      ctx.fillStyle = yellow;
      ctx.fillRect(0,innerHeight-10,innerWidth*zoneTime/page.duration,10);
      label(hands.length ? '←  ✋  →' : 'Ⅱ  ✋',mid+size*.08*Math.sin(now/450),innerHeight-radius*.9,radius*.58);
    } else {
      show(page.print,Math.min(1,elapsed/1000));
      if (state==='result') label(titles[index],mid,radius*.9,radius*.84,yellow);
    }
    if (state!=='reveal') controls(now);
  }
  hands.forEach(p=>p && circle(p.x,p.y,radius*.39,page.colors?.[color]||yellow,dark,4));
}

find('#debug').onclick = () => { panel.hidden = !panel.hidden; clear(); };
find('#download').onclick = () => trace.download(performance.now());
model.onchange = () => {
  try { localStorage.setItem(key,model.value); } catch {}
  location.reload();
};
find('#retry').onclick = () => location.reload();
setupCamera({preview,readBody,onSample,initialModelType:'SINGLEPOSE_'+model.value.toUpperCase(),
  onLoading(text) { message=text; },
  onError(text) { state='error'; message=text; find('#retry').hidden=false; }
});
requestAnimationFrame(draw);

import { setupCamera } from '../../engine/upperBodyCamera.js';
import { createPoseTrace } from '../../engine/poseTrace.js';
import { CONTROL_POINTS, tracker, ChoiceHold } from './controls.js';
import { loadCourse } from './course.js';
import { createRace, step, STEP, position } from './race.js';
import { createWorld } from './world.js';
import { dashboard, lobby, framing } from './overlay.js';
import { Motor } from './motor.js';

const $ = id => document.getElementById(id);
const video = $('feed'), canvas = $('overlay'), ctx = canvas.getContext('2d');
const header = document.querySelector('header');
const key = 'cv-games.drive.movenet';
const model = $('model'), panel = $('panel'), motor = new Motor();
const trace = createPoseTrace('drive',{game:'Horizon Drive'});
let courses, withRivals;
const hold = new ChoiceHold();
const track = tracker();
let fitted = false, guide, fitProgress = 0, difficulty = 0, menuRace;
let course, render, race, input, stage = 'menu', countdown = 0;
let loading, cameraError, sceneError, readySince, lastSample = -Infinity, lastFrame = 0;
let balance = 0, samples = 0, pause = true;

let preference = new URLSearchParams(location.search).get('model');
if (!preference) {
  try { preference = localStorage.getItem(key) ?? localStorage.getItem('cv-games.riviera.movenet'); } catch { /* Storage is optional. */ }
}
model.value = preference === 'lightning' ? 'lightning' : 'thunder';
model.onchange = () => {
  const url = new URL(location.href);
  try {
    localStorage.setItem(key,model.value);
    url.searchParams.delete('model');
  } catch {
    url.searchParams.set('model',model.value);
  }
  location.replace(url);
};
$('retry').onclick = () => location.reload();
$('download').onclick = () => trace.download(performance.now());
$('audio').onclick = () => motor.enable();
$('debug').onclick = () => {
  panel.hidden = !panel.hidden;
  $('debug').setAttribute('aria-expanded',String(!panel.hidden));
  clearInput();
};
document.addEventListener('visibilitychange',clearInput);

// Invalidate every continuous and held gesture across interruptions.
function clearInput() {
  readySince = null;
  fitProgress = 0;
  input = null;
  pause = true;
  balance = 0;
  hold.reset();
  if (race) {
    race.wheel.value = 0;
    race.player.steer = race.player.pedal = 0;
  }
  motor.update(null,false);
}

// Keep reverse available on every branch, including the start countdown.
function navigate(selection) {
  const back = selection==='back';
  if (stage==='countdown') {
    if (back) {
      stage='levels';
      hold.reset('back');
      hold.choice=['left',null,'right'][courses.indexOf(course)];
    }
    return;
  }
  if (stage==='settings' && !back) {
    difficulty = selection==='right' ? 1 : 0;
  } else if (stage==='menu' && !back) {
    withRivals=selection==='right';
    stage=selection==='left'?'settings':'levels';
    hold.reset('go');
    hold.choice=stage==='settings'?(difficulty?'right':'left'):['left',null,'right'][courses.indexOf(course)];
    return;
  } else if (stage==='levels' && !back) {
    course=courses[selection==='right'?2:selection==='left'?0:1];
    return start(withRivals);
  } else if (stage==='result' && !back && selection!=='right') {
    return start(race.cars.length>1);
  }
  stage='menu';
  hold.reset(back?'back':'go');
}

function start(rivals) {
  race = createRace(course,rivals,difficulty);
  stage = 'countdown';
  countdown = 3;
  hold.reset('go');
  motor.enable();
}

// Only fresh inferences count towards a hold. A debug or tracking break
// always requires stable reacquisition before the race clock runs again.
function observe(sample,time,raw = []) {
  loading = null;
  guide = sample;
  // One continuous green second completes setup, regardless of wrist height.
  const outside = pause ? !sample.fits : stage!=='race' && !sample.usable;
  if (outside || time-lastSample > 500 || sample.missing.length || !panel.hidden || document.hidden) clearInput();
  lastSample = time;
  samples++;
  if (!outside && !sample.missing.length && panel.hidden && !document.hidden && render) {
    readySince ??= time;
    input = sample;
    const wasPaused = pause;
    fitProgress = Math.min(1,(time-readySince)/(fitted ? 450 : 1000));
    pause = fitProgress<1;
    if (!pause && wasPaused) {
      if (!fitted) motor.enable();
      fitted=true;
      const lane=hold.choice;
      hold.reset(sample.lowered?'back':sample.raised && stage!=='menu'?'go':null);
      if (stage==="settings" || stage==="levels") hold.choice=lane;
    }
    if (!pause && stage!=='race') {
      const selection = hold.update(input,time,stage);
      if (selection) navigate(selection);
    }
  }
  missing = sample.missing;
  trace.record({
    time, model:model.value, video:[video.videoWidth,video.videoHeight], viewport:[innerWidth,innerHeight],
    keypoints:raw.map(p=>[p.name,p.x,p.y,p.score]), stage, pause, debug:!panel.hidden, missing, held:sample.held, fits:sample.fits, fitted, difficulty,
    level:race?.course.name, choice:hold.choice, action:hold.action, lift:sample.lift, drop:sample.drop, progress:hold.progress, height:sample.heightBelow,
    pedal:pause ? 0 : sample.pedal, steering:pause ? 0 : sample.steering,
    x:race?.player.x,side:race?.player.side,heading:race?.player.heading,angle:race?.player.angle,lock:race?.player.lock,
    wheelsOff:race?.player.wheelsOff,dirt:race?.player.dirt,assist:race?.player.assist,rail:race?.player.rail,
    acceleration:race?.player.acceleration,lateral:race?.player.lateral,impact:race?.player.impact,
    appliedSteering:race?.player.steer, speed:race?.player.speed, distance:race?.player.s
  });
}

let missing = CONTROL_POINTS;
clearInput();
setupCamera({
  preview:video, fullFrame:true, initialModelType:'SINGLEPOSE_'+model.value.toUpperCase(),
  readBody: pose=>track(pose,video.videoWidth,video.videoHeight,performance.now(),stage==='race' && !pause),
  onLoading:message=>{ loading = message; cameraError = null; },
  onError:message=>{ cameraError = message; clearInput(); },
  onSample:observe
});

const requested=new URLSearchParams(location.search).get('level') || 'cape';
const ids=['cape','strait','summit'];
if (!ids.includes(requested)) ids[0]=requested;
Promise.all(ids.map(id=>loadCourse('?level='+encodeURIComponent(id)))).then(data=>{
  courses=data;
  course = courses[ids.indexOf(requested)];
  menuRace = race = createRace(course,false);
  render = createWorld($('scene'),course);
  render(race,1,0);
}).catch(error=>{
  console.error(error);
  sceneError = 'Unable to load course. Check WebGL and reload.';
});

function clock(t) {
  const ticks = Math.round(t*100);
  return Math.floor(ticks/6000)+':'+(ticks%6000/100).toFixed(2).padStart(5,'0');
}

// Countdown and physics use active time only. Bound catch-up after a slow frame.
function advance(dt) {
  if (stage === 'countdown') {
    if (hold.action==='back') return;
    countdown = Math.max(0,countdown-dt);
    if (!countdown) stage = 'race';
  } else if (stage === 'race') {
    balance += dt;
    while (balance >= STEP) {
      step(race,input);
      balance -= STEP;
    }
    if (race.player.time !== null) {
      stage = 'result';
      hold.reset(input.raised?'go':input.lowered?'back':null);
    }
  }
}

function instruments() {
  const { player,cars } = race;
  $('place').textContent = cars.length === 1 ? 'SOLO' : position(race)+' / '+cars.length;
  $('clock').textContent = clock(race.elapsed);
  $('muted').hidden = motor.ctx?.state === 'running';
  $('count').textContent = countdown ? Math.ceil(countdown) : '';
}

// The mirrored camera takes over the entire screen for framing and recovery.
// Keep the last race frame intact while tracking catches up.
function frame(time) {
  const dt = Math.min(0.15,(time-lastFrame)/1000);
  lastFrame = time;
  if (time-lastSample > 500) {
    missing = CONTROL_POINTS;
    guide = null;
    if (input) clearInput();
  }
  if (!pause && !sceneError) advance(dt);
  const driving = !pause && !sceneError && (stage === 'race' || stage === 'countdown');
  const error = sceneError || cameraError;
  const message = error || loading || (!render ? 'Loading course…' : '');
  const camera = pause && !driving && !error && video.readyState >= 2;
  document.body.classList.toggle('camera',camera);
  $('notice').hidden = !error;
  $('message').textContent = message;
  $('retry').hidden = !error;
  $('retry').textContent = sceneError ? 'Reload' : 'Retry camera';
  $('hud').hidden = !driving;
  $('count').hidden = !driving || !countdown;
  header.hidden = true;
  if (course && !driving) $('route').textContent = stage === 'result'
    ? 'Finish  ·  '+(race.cars.length > 1 ? position(race)+' / 4  ·  ' : '')+clock(race.elapsed)
    : course.name+'  ·  '+(course.length/1000).toFixed(2)+' km';
  if (canvas.width !== innerWidth || canvas.height !== innerHeight) {
    if (!driving && render && stage === 'menu') render(race,1,0);
    canvas.width = innerWidth;
    canvas.height = innerHeight;
  }
  ctx.clearRect(0,0,innerWidth,innerHeight);
  ctx.lineCap = 'round';
  if (message && !error) {
    ctx.save();
    ctx.translate(innerWidth/2,innerHeight*0.86);
    ctx.rotate(time/230);
    ctx.beginPath();
    ctx.arc(0,0,18,0,4.65);
    ctx.lineWidth=5;
    ctx.strokeStyle=loading?.startsWith('Starting')?'#ff7232':'#59ffda';
    ctx.stroke();
    ctx.restore();
  }
  if (driving) {
    render(race,Math.max(0,(countdown-0.5)/2.5)**2,time/1000);
    instruments();
    dashboard(ctx,video,input,race,countdown,time/1000,hold);
  } else if (!message && panel.hidden) {
    if (pause) framing(ctx,video,guide,missing,fitProgress,fitted,time/1000);
    else {
      hold.animate(time,dt);
      const level=stage==='levels';
      const side=hold.choice==='left'?-1:hold.choice==='right'?1:0;
      if (level) menuRace.course=courses[side+1];
      const car = menuRace.player;
      // The camera follows part of the approach so the car meets the sign.
      const run=hold.approach;
      const lane=stage==='settings'?1.85:3.25;
      const targetX=side*(1.4+(lane-1.4)*run)*(1-hold.reverse);
      car.x+=(targetX-car.x)*(1-Math.exp(-dt*(run?12:5)));
      car.s = 9*run-3.6*hold.reverse**2;
      car.speed = hold.action==='go'?11*Math.sqrt(run):0;
      car.pitch = hold.action==='go'?-0.045:run?0.045:0;
      car.steer = input.steering;
      car.angle = input.steering*0.48;
      car.pedal = hold.action==='go'?1:run||hold.reverse?-1:0;
      render(menuRace,0,time/1000,true);
      lobby(ctx,video,input,hold,stage,time/1000,difficulty,$('route').textContent,courses,side);
    }
  }
  const inMenu=!driving && !pause && !message && panel.hidden;
  motor.update(inMenu?menuRace.player:race?.player,driving||inMenu,inMenu);
  if (!panel.hidden) {
    $('stats').textContent = stage+' · '+samples+' samples\n'+(missing.join(', ') || 'Tracking ready');
    $('audio').textContent = motor.ctx?.state === 'running' ? 'Audio enabled' : 'Enable audio';
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

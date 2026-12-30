import { pads, strike, hitWindow } from '../game.js';
import { songs } from '../songs.js';

const get = id => document.getElementById(id);
const canvas = get('stage');
const ctx = canvas.getContext('2d');
const seek = get('seek');
const colors = ['#79edd4', '#ffa398'];
let frames = [];
let start;
let index = 0;

// Use the recorded cursors, field positions and game clock. Replay only
// gesture decisions, without inventing camera samples during gaps.
function replay(data) {
  const states = [{}, {}];
  let previous;
  for (const f of data) {
    if (!Array.isArray(f.points) || f.hands?.length !== 2 || f.pads?.length !== 9 ||
        !f.viewport?.every(Number.isFinite) || !Number.isFinite(f.time)) throw Error();
    Object.assign(pads, f.pads);
    const active = !f.debug && !f.hidden && ['free', 'rhythm'].includes(f.screen);
    if (!active || previous?.screen !== f.screen || f.time - previous?.time > 160 ||
        String(previous?.viewport) !== String(f.viewport)) states.forEach(hand => strike(hand, null));
    const chart = songs.find(song => song.title === f.song)?.chart;
    f.beat = chart?.find(note => Math.abs(note.time - f.playTime) <= hitWindow);
    f.hands.forEach((hand, i) => {
      const state = states[i];
      hand.replay = active ? strike(state, hand.point, f.time, ...f.viewport, f.radius, f.beat?.pad, f.screen === 'free') : -1;
      hand.recovered = hand.replay >= 0 && state.lock.recovered;
      hand.pending = !!state.landing;
    });
    previous = f;
  }
}

function circle(x, y, r, color, fill = true) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = ctx.strokeStyle = color;
  if (fill) ctx.fill();
  else ctx.stroke();
}

// Fit the entire mirrored camera and outline the viewport crop. Raw points
// and the recorded cursor use different coordinate systems.
function draw() {
  const f = frames[index];
  if (!f) return;
  seek.value = index;
  const [w, h] = f.viewport;
  const [cw, ch] = f.camera;
  const cover = Math.max(w / cw, h / ch);
  const width = cw * cover, height = ch * cover;
  canvas.width = canvas.clientWidth * devicePixelRatio;
  canvas.height = canvas.clientHeight * devicePixelRatio;
  const scale = Math.min(canvas.width / width, canvas.height / height);
  ctx.translate((canvas.width - w * scale) / 2, (canvas.height - h * scale) / 2);
  ctx.scale(scale, scale);
  ctx.lineWidth = 2 / scale;
  ctx.fillStyle = '#183238';
  ctx.fillRect(0, 0, w, h);
  ctx.strokeStyle = '#44636a';
  ctx.strokeRect(0, 0, w, h);
  ctx.font = '600 ' + Math.max(18, f.radius * .29) + 'px system-ui';
  ctx.textAlign = 'center';
  f.pads.forEach((p, i) => {
    const color = f.beat?.pad === i ? '#ffd489' : '#80999b';
    circle(p.x*w, p.y*h, f.radius, color, false);
    ctx.fillText(p.label, p.x*w, p.y*h);
  });
  const joints = [];
  for (const [name, x, y] of f.points) {
    const [id, , joint] = name.split('_');
    (joints[id] ??= [])[joint] = [w/2 + (cw/2-x)*cover, h/2 + (y-ch/2)*cover];
  }
  joints.forEach((points, id) => {
    const slot = f.hands.findIndex(hand => hand.point?.detection === id);
    const color = colors[slot] ?? '#b2bcbc';
    ctx.strokeStyle = color;
    for (const chain of [[0,1,2,3,4],[0,5,6,7,8],[5,9,10,11,12],[9,13,14,15,16],[13,17,18,19,20],[17,0]]) {
      ctx.beginPath();
      for (const j of chain) if (points[j]) ctx.lineTo(...points[j]);
      ctx.stroke();
    }
    points.forEach(p => circle(...p, 3 / scale, color));
  });
  const note = pad => f.pads[pad]?.label ?? '—';
  f.hands.forEach((hand, i) => {
    if (hand.point) circle(hand.point.x*w, hand.point.y*h, 8 / scale, colors[i]);
    const box = get(i ? 'right' : 'left');
    box.style.color = colors[i];
    const state = !hand.point ? 'No cursor' : hand.strike?.sharp ? 'Sharp stop' : hand.strike?.edge ? 'Edge strike' : hand.strike ? 'Strike' : hand.release ? pads[hand.release.pad].label + ' release' : hand.centerRelease ? 'D3 release'
      : hand.locked != null ? 'Locked' : hand.armed ? 'Approach' : 'Idle';
    box.textContent = [i ? 'Right' : 'Left', note(hand.pad), state,
      'Recorded ' + note(hand.strike?.pad), 'Replay ' + note(hand.replay),
      hand.recovered ? 'Recovered' : hand.pending ? 'Checking stop' : ''].filter(Boolean).join(' · ');
  });
  get('info').textContent = [
    'Frame ' + (index+1) + ' / ' + frames.length, ((f.time-frames[0].time)/1000).toFixed(3) + ' s',
    f.song ?? f.screen, f.song && (f.playTime/1000).toFixed(3) + ' s',
    f.beat && 'Target ' + note(f.beat.pad) + ' · ' + Math.round(f.playTime-f.beat.time) + ' ms',
    joints.length + ' hands', f.debug && 'Debug'
  ].filter(Boolean).join('  ·  ');
}

function pause() {
  start = null;
  get('play').textContent = 'Play';
}

function jump(value) {
  pause();
  index = Math.max(0, Math.min(frames.length-1, Number(value)));
  draw();
}

// Index beats and strikes so a long track can be inspected without playing
// through setup or manually searching for a missing strike.
async function load(file) {
  if (!file) return;
  pause();
  try {
    const data = JSON.parse(await file.text());
    if (data.format !== 'handpan-pose-v1' || !data.frames?.length) throw Error();
    replay(data.frames);
    frames = data.frames;
    seek.max = frames.length-1;
    const events = get('events');
    events.replaceChildren(new Option('Jump to event', ''));
    frames.forEach((f, i) => {
      const label = pad => f.pads[pad].label;
      const add = text => events.add(new Option(((f.time-frames[0].time)/1000).toFixed(2) + ' s · ' + text, i));
      if (f.beat && f.playTime >= f.beat.time && frames[i-1]?.playTime < f.beat.time) add('Target ' + label(f.beat.pad));
      for (const hand of f.hands) {
        if (hand.strike) add('Recorded ' + label(hand.strike.pad));
        if (hand.recovered) add('Recovered ' + label(hand.replay));
      }
    });
    jump(Math.max(0, frames.findIndex(f => f.screen === 'rhythm' || f.screen === 'free')));
  } catch {
    get('info').textContent = 'Could not read this file. Choose a Handpan debug JSON.';
  }
}

function tick(now) {
  if (!start) return;
  const time = start.time + (now-start.now)*Number(get('rate').value);
  while (frames[index+1]?.time <= time) index++;
  draw();
  if (index === frames.length-1) pause();
  else requestAnimationFrame(tick);
}
get('play').onclick = () => {
  if (!frames.length || start) return pause();
  if (index === frames.length-1) index = 0;
  start = { now: performance.now(), time: frames[index].time };
  get('play').textContent = 'Pause';
  requestAnimationFrame(tick);
};
get('rate').onchange = () => { if (start) start = { now: performance.now(), time: frames[index].time }; };
get('prev').onclick = () => jump(index-1);
get('next').onclick = () => jump(index+1);
get('events').onchange = e => jump(e.target.value);
seek.oninput = () => jump(seek.value);
get('file').onchange = e => load(e.target.files[0]);
window.ondragover = e => e.preventDefault();
window.ondrop = e => { e.preventDefault(); load(e.dataTransfer.files[0]); };
window.onresize = draw;

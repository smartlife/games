import { createPoseTrace } from '../../engine/poseTrace.js';
import { makeShell } from './shell.js';
import { drawUpperBodyGuide } from '../../engine/framing.js';
import { setupHandCamera } from '../../engine/handCamera.js';
import { readFingers } from './fingers.js';
import { songs } from './songs.js';
import { pads, hitWindow, strike, strikeSettings, padAt } from './game.js';
import { HandpanSound } from './sound.js';
import { drawScene, menuFor } from './render.js';

const get = id => document.getElementById(id);
const video = get('camera');
const canvas = get('stage');
const ctx = canvas.getContext('2d');
const sound = new HandpanSound();
const required = ['left_wrist', 'right_wrist'];
const holdTime = 700;
let screen = 'setup';
let loading = true;
let failed = false;
let debug = false;
let hands = [];
let missing = required;
let lastTracked = 0;
let lastSample = -Infinity;
let frameInterval = 0;
let stableSince;
let menuHold;
let menuReady = false;
let playTime = 0;
let clockTime;
let hit = 0;
let notes = [];
let selectedSong = songs[0];
const thresholds = {
  minHandDetectionConfidence: .35,
  minHandPresenceConfidence: .35,
  minTrackingConfidence: .4
};
let songMenu = 'songs';
let width, height, radius, shell;
for (const control of [get('tilt'), get('yaw')]) {
  try { control.value = localStorage.getItem('handpan-' + control.id) ?? control.value; } catch {}
  control.oninput = () => {
    shell = null;
    try { localStorage.setItem('handpan-' + control.id, control.value); } catch {}
  };
}
const strokes = [{}, {}];
const flashes = pads.map(() => -Infinity);

function clearInput(time) {
  for (const hand of strokes) strike(hand, null, time);
  menuHold = undefined;
  stableSince = undefined;
  clockTime = undefined;
}

function changeScreen(next) {
  screen = next;
  clearInput();
  menuReady = false;
  if (next === 'rhythm') {
    playTime = 0;
    hit = 0;
    notes = selectedSong.chart.map(note => ({ ...note, result: null }));
  }
}

// A missed tracking interval freezes the chart clock. Unjudged notes expire
// as their window passes, so one strike can score at most one note.
function advanceClock(now) {
  if (clockTime !== undefined) playTime += Math.max(0, now - clockTime);
  clockTime = now;
  for (const note of notes) {
    if (!note.result && playTime > note.time + hitWindow) note.result = 'miss';
  }
}

function playPad(index, now, speed) {
  flashes[index] = now;
  sound.play(pads[index], speed);
  if (screen !== 'rhythm') return;
  const note = notes.filter(note => !note.result && note.pad === index && Math.abs(note.time - playTime) <= hitWindow)
    .sort((a, b) => Math.abs(a.time - playTime) - Math.abs(b.time - playTime))[0];
  if (note) {
    note.result = 'hit';
    hit++;
  }
}

// Require a fresh entry into a target after each screen change, then hold
// the same fingertip cursor over the same target until the visible progress ring fills.
function selectTarget(now) {
  const targets = menuFor(screen);
  const candidates = hands.map(point => point && targets.find(target =>
    Math.hypot((point.x - target.x) * width, (point.y - target.y) * height) < target.radius(height, width)));
  if (!menuReady) {
    if (!candidates.some(Boolean)) menuReady = true;
    return;
  }
  const hand = candidates[menuHold?.hand] === menuHold?.target && menuHold
    ? menuHold.hand : candidates.findIndex(Boolean);
  if (hand === -1) {
    menuHold = undefined;
    return;
  }
  const target = candidates[hand];
  if (menuHold?.target !== target || menuHold.hand !== hand) menuHold = { target, hand, since: now };
  if (now - menuHold.since < holdTime) return;
  if (target.song) {
    selectedSong = target.song;
    songMenu = screen;
  }
  if (target.next === 'free' || target.next === 'rhythm') requestSound();
  changeScreen(target.next === 'catalog' ? songMenu : target.next);
}

function requestSound() {
  try {
    void sound.enable().catch(() => {});
  } catch { /* The game remains playable if Web Audio is unavailable. */ }
}

const trace = createPoseTrace('handpan', {
  format: 'handpan-pose-v1', tracking: 'MediaPipe Hand Landmarker',
  cursorCoordinates: 'mirrored viewport fractions, left then right hand',
  confidence: 'handedness score shared by all landmarks of a hand',
  strikeSettings, thresholds
});
get('download').onclick = () => trace.download(performance.now());

// Snapshot geometry and decisions on every inference, including empty frames.
// A later resize, rotation or stroke must not mutate previous samples.
function sample(result, now) {
  const mode = screen;
  const strikes = [null, null];
  processSample(result, now, strikes);
  const points = result.landmarks.flatMap((joints, i) => {
    const side = result.handedness[i]?.[0];
    return joints.map((joint, j) => [
      i + '_' + side?.categoryName + '_' + j, joint.x * video.videoWidth,
      joint.y * video.videoHeight, side?.score
    ]);
  });
  trace.record({
    time: now, screen: mode, debug, hidden: document.hidden,
    camera: [video.videoWidth, video.videoHeight], viewport: [width, height],
    points, radius, pads: pads.map(pad => ({ ...pad })),
    song: mode === 'rhythm' ? selectedSong.title : null, playTime, hit, hitWindow,
    audioState: sound.context?.state ?? 'uninitialized',
    hands: hands.map((point, i) => ({
      point, pad: point ? padAt(point, width, height, radius) : -1,
      strike: strikes[i], armed: strokes[i].stroke ? { ...strokes[i].stroke } : null,
      landing: strokes[i].landing ?? null,
      locked: strokes[i].lock?.pad ?? null,
      release: strokes[i].release ? { ...strokes[i].release } : null
    }))
  });
}

function processSample(result, now, strikes) {
  frameInterval = now - lastSample;
  lastSample = now;
  if (frameInterval > 160) clearInput();
  loading = false;
  const aspect = width / height || 1;
  hands = readFingers(result, video.videoWidth / video.videoHeight || aspect, aspect, frameInterval <= strikeSettings.maxGap ? hands : []);
  if (hands.some(Boolean)) lastTracked = now;
  missing = required.filter((_, i) => !hands[i]);
  if (!debug && !document.hidden && radius && !hands.some(Boolean)) {
    clearInput(now);
    return;
  }
  if (debug || document.hidden || !radius) {
    clearInput();
    return;
  }
  if (screen === 'setup') {
    stableSince ??= now;
    if (stableSince !== undefined && now - stableSince >= 1100) changeScreen('menu');
    return;
  }
  if (screen === 'rhythm') {
    advanceClock(now);
    if (playTime > selectedSong.chart.at(-1).time + 900) {
      changeScreen('results');
      return;
    }
  }
  if (screen === 'free' || screen === 'rhythm') {
    const expected = screen === 'rhythm'
      ? notes.find(note => !note.result && Math.abs(note.time - playTime) <= hitWindow)
      : null;
    for (const [i, point] of hands.entries()) {
      const pad = strike(strokes[i], point, now, width, height, radius, expected?.pad, screen === 'free');
      if (pad !== -1) {
        strikes[i] = { pad, sharp: strokes[i].lock.sharp === true, edge: !!strokes[i].lock.edge, speed: strokes[i].lock.speed, recovered: !!strokes[i].lock.recovered };
        playPad(pad, now, strikes[i].speed);
      }
    }
  }
  selectTarget(now);
}

const camera = setupHandCamera({
  preview: video, thresholds,
  onSample: sample,

  onLoading(message) {
    clearInput();
    hands = [];
    loading = true;
    failed = false;
    get('retry').hidden = true;
    get('status').textContent = message;
  },
  onError(message) {
    loading = false;
    failed = true;
    get('retry').hidden = false;
    get('status').textContent = message;
  }
});

get('retry').onclick = camera.retry;
get('debug').onclick = () => {
  debug = !debug;
  get('settings').hidden = !debug;
  get('debug').setAttribute('aria-expanded', String(debug));
  menuReady = false;
  clearInput();
};
get('audio').onclick = requestSound;
document.addEventListener('visibilitychange', clearInput);

// Camera permission may unlock audio on some browsers. A gesture cannot
// create browser activation, so Debug also offers an explicit sound unlock.
function render(now) {
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  const scale = Math.min(devicePixelRatio, 2);
  if (width !== w || height !== h || canvas.width !== Math.round(w * scale)) {
    width = w;
    height = h;
    shell = null;
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    clearInput();
  }
  if (!shell && w && h) {
    shell = makeShell(w, h, +get('tilt').value, +get('yaw').value);
    radius = shell.radius * .31;
  }
  ctx.clearRect(0, 0, w, h);
  const live = now - lastSample <= 160;
  const visibleHands = live && !debug ? hands : [];
  const tracking = visibleHands.some(Boolean);
  if (!live) clearInput();
  if (!loading && !failed) {
    // Free play keeps the shell in place through intermittent detections.
    const fade = screen === 'free' && !tracking && !debug
      ? Math.min(1, Math.max(0, now - lastTracked) / 3000) : 0;
    const opacity = 1 - .5 * fade * fade * (3 - 2 * fade);
    if (screen === 'setup' || (!tracking && !debug && screen !== 'free')) drawUpperBodyGuide(ctx, w, h, live ? missing : required);
    else drawScene(ctx, { w, h, radius, shell, opacity, now, screen, hands: visibleHands, menuHold, holdTime,
      playTime: playTime + (clockTime === undefined ? 0 : Math.max(0, now - clockTime)), notes, flashes });
    const status = get('status');
    const message = debug ? 'Paused' : screen === 'setup'
      ? (stableSince !== undefined ? 'Get ready · ' + Math.max(1, Math.ceil((1100 - now + stableSince) / 400)) : 'Show an open hand with fingertips in view')
      : !tracking && screen !== 'free' ? 'Paused · bring a hand back into view'
      : (screen === 'free' || screen === 'rhythm') && sound.context?.state !== 'running'
        ? 'Audio blocked · enable it in Debug'
        : screen === 'free' ? 'Move fingertips into a note and stop or flick back'
        : screen === 'rhythm' ? selectedSong.title + ' · ' + Math.floor(playTime / 1000) + ' / ' + selectedSong.seconds + ' s'
        : screen === 'results' ? selectedSong.title : '';
    if (status.textContent !== message) status.textContent = message;
  }
  get('score').textContent = screen === 'rhythm' || screen === 'results' ? hit + ' / ' + selectedSong.chart.length : '';
  if (debug) {
    get('stats').textContent = 'MediaPipe · ' +
      (live ? Math.round(1000 / Math.max(1, frameInterval)) + ' FPS · ' + hands.filter(Boolean).length + ' hands' : 'Waiting for tracking');
    get('audio-status').textContent = sound.context?.state === 'running' ? 'Audio ready' : 'Audio waiting for browser activation';
  }
  requestAnimationFrame(render);
}
requestAnimationFrame(render);

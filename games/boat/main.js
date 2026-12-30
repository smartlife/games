import { createTrackingGrace } from '../../engine/trackingGrace.js';
import { createLandmarkMotion } from "../../engine/landmarkMotion.js";
import { LEVELS } from "./shore.js";
import { createWaterSound } from './water.js';
import { createPoseTrace } from '../../engine/poseTrace.js';
import { drawRowerGuide } from './guide.js';
import { setupCamera } from '../../engine/upperBodyCamera.js';
import { CONTROL_POINTS, readBody } from '../../engine/upperBody.js';
import { createPond, Oars, StartStroke, stepPond } from './rowing.js';
import { createRenderer, drawProgressCord } from './render.js';

const select = id => document.getElementById(id);
const panel = select('camera-controls');
const trace = createPoseTrace('boat', {
  format: 'boat-pose-v1', tracking: 'MoveNet full frame', sides: ['left', 'right'],
  controls: 'Wrist height relative to shoulder in shoulder widths, positive down',
  thresholds: { confidence: 0.10, unconditionalConfidenceAbove: 0.50, raiseY: 0.28, lowerY: 0.68, pairMs: 450 }
});
const modelSelect = select('pose-model');
const modelStatus = select('model-status');
const soundtrack = select('soundtrack');
const water = createWaterSound();
soundtrack.volume = 0.35;
const enableMusic = select('enable-music');
let musicRound = 0;
let musicActive = false;
const MODEL_PREF = 'cv-games.boat.pose-model';
let chosenModel = modelSelect.value;

// Storage may be blocked by browser privacy settings. The selector still works for this session.
try {
  const savedModel = localStorage.getItem(MODEL_PREF);
  if (Array.from(modelSelect.options).some(option => option.value === savedModel)) chosenModel = savedModel;
} catch {}
modelSelect.value = chosenModel;

const preview = select('camera');
const outline = select('guide');
const outlineContext = outline.getContext('2d');
const picker = select('level');
let level = LEVELS[0];
const roundScores = Array(LEVELS.length).fill(null);
let revealAt = 0;
let readyForNextGesture = false;
let render;
const oars = new Oars();
const STALE_MS = 350;
let pond = createPond(Math.random, level);
render = createRenderer(select('pond'), level);
let stage = 'loading';
let stableSince = null;
const grace = createTrackingGrace();
const READY_MS = 900;
let highlighted = [];
let lastSample = -Infinity;
let latestMissing = CONTROL_POINTS;
const stroke = new StartStroke();
let inWeeds = false;

picker.addEventListener("change", () => stroke.reset());

function showMessage(title, copy = '') {
  select('message').hidden = !title;
  select('stage-copy').hidden = !copy;
  setText(select('stage-title'), title);
  setText(select('stage-copy'), copy);
}

function setText(node, text) {
  if (node.textContent !== String(text)) node.textContent = text;
}

function setCamera(label, state) {
  const badge = select('camera-state');
  badge.dataset.state = state;
  setText(badge.lastElementChild, label);
}

// Keep setup and round overlays separate without resizing the playfield.
function enter(next) {
  document.body.classList.toggle('returning', next === 'rowing' && stage === 'paused');
  stage = next;
  picker.closest("label").hidden = !["loading", "framing", "results", "error"].includes(next);
  select('stats').hidden = !['rowing', 'score', 'results', 'complete'].includes(next);
  const framing = ['framing', 'countdown', 'paused'].includes(stage);
  document.body.classList.toggle('framing', framing);
  const results = ['score', 'results', 'complete'].includes(next);
  document.body.classList.toggle('score-only', next === 'score');
  document.body.classList.toggle('complete', next === 'complete');
  document.body.classList.toggle('results', results);
  outline.hidden = !framing && next !== 'results';
  if (framing || results) showMessage('');
  if (next !== 'rowing') stroke.reset();
  select('retry').hidden = stage !== 'error';
}

// Audio belongs to the whole round, including pauses while pose tracking recovers.
async function playMusic() {
  if (!musicActive) return;
  const round = musicRound;
  enableMusic.hidden = true;
  try {
    await soundtrack.play();
  } catch (error) {
    if (musicActive && round === musicRound && error.name === 'NotAllowedError') {
      enableMusic.hidden = false;
    }
  }
}

function stopMusic() {
  musicActive = false;
  musicRound += 1;
  enableMusic.hidden = true;
  soundtrack.pause();
  soundtrack.currentTime = 0;
}

enableMusic.addEventListener('click', playMusic);
window.addEventListener('pagehide', stopMusic);

function startRound() {
  level = LEVELS[Number(picker.value)];
  render = createRenderer(select('pond'), level);
  pond = createPond(Math.random, level);
  inWeeds = false;
  startPlay();
  musicActive = true;
  void playMusic();
}

function startPlay() {
  enter('rowing');
  showMessage('');
  setCamera('Camera live', 'live');
}

// Freeze input during the score reveal, then either arm the next pond
// or release the camera and display the complete scorecard.
function finish(now) {
  const completed = LEVELS.indexOf(level);
  roundScores[completed] = pond.score;
  stopMusic();
  enter('score');
  revealAt = now + 1000;
  readyForNextGesture = false;
  if (completed === LEVELS.length - 1) {
    void stopCamera();
    return;
  }
  picker.value = String(completed + 1);
}

function revealResults() {
  if (level !== LEVELS.at(-1)) {
    enter('results');
    return;
  }
  enter('complete');
  setCamera('Camera off', 'loading');
  modelSelect.disabled = true;
  const scores = select('series-scores');
  for (const score of roundScores) {
    const item = document.createElement('li');
    item.textContent = score ?? '—';
    scores.append(item);
  }
  scores.hidden = false;
}

// Debug leaves inference live. Discard unfinished gestures and wait for a
// stable pose on close so inspecting a trace cannot start or move the boat.
select('debug').addEventListener('click', () => {
  grace.reset();
  highlighted = [];
  panel.hidden = !panel.hidden;
  select('debug').setAttribute('aria-expanded', String(!panel.hidden));
  stableSince = null;
  stroke.reset();
  oars.clear();
  if (stage === 'countdown') enter('framing');
  if (stage === 'rowing') {
    if (panel.hidden) enter('paused');
    else soundtrack.pause();
  }
});
select('download').addEventListener('click', () => trace.download(performance.now()));

// Store every detector result before filtering, including low-confidence and
// empty poses. Snapshot mutable controls after the game's decision.
const landmarkMotion = createLandmarkMotion();
function onSample(sample, now, points = []) {
  if (points.length) {
    const accepted = landmarkMotion.filter(points, now, Math.min(preview.videoWidth, preview.videoHeight));
    sample = readBody({ keypoints: accepted }, undefined, 0.10);
  }
  const previousState = stage;
  if (stage === 'loading') {
    modelSelect.disabled = false;
    enter('framing');
  }
  lastSample = now;

  if (panel.hidden) applySample(sample, now);
  const tracked = !!sample.body?.points.every(Boolean);
  const count = trace.record({
    time: now, model: chosenModel, previousState, state: stage, debug: !panel.hidden,
    video: [preview.videoWidth, preview.videoHeight], viewport: [innerWidth, innerHeight],
    points: points.map(({ name, x, y, score }) => [name, x, y, score]),
    missing: [...sample.missing], wrists: sample.body?.points ?? null,
    source: tracked ? 'wrists' : 'lost', inputEnabled: panel.hidden && tracked,
    roundSeconds: pond.remaining, boat: { ...pond.boat }, score: pond.score,
    start: { down: stroke.down, reached: [...stroke.reached] },
    oars: { phase: [...oars.phase], levels: [...oars.levels], thrust: [...oars.thrust],
      drag: [...oars.drag], immersion: [...oars.immersion] }
  });
  if (!panel.hidden) {
    setText(select('trace-stats'), count + ' frames · ' + points.length + ' points');
    setCamera(tracked ? 'Camera live' : 'Finding hands', tracked ? 'live' : 'loading');
  }
}

// Start and replay use the same two-handed stroke. Only tracking recovery
// during an existing round can resume automatically after stable framing.
function applySample({ body, missing }, now) {
  if (['error', 'score', 'complete'].includes(stage)) return;
  if (!body?.points.every(Boolean)) {
    // Skip transient misses without replaying the last pull.
    oars.thrust.fill(0);
    if (!grace.lost(now)) return;
    latestMissing = missing;
    highlighted = missing;
    stableSince = null;
    oars.clear();
    stroke.reset();
    if (stage === 'rowing' || stage === 'paused') enter('paused');
    else if (stage !== 'results') enter('framing');
    return;
  }

  grace.reset();
  latestMissing = [];
  if (stage === 'paused' || stage === 'countdown') {
    stableSince ??= now;
    if (now - stableSince < READY_MS) return;
    oars.clear();
    if (stage === 'countdown') startRound();
    else {
      startPlay();
      if (musicActive && soundtrack.paused) void playMusic();
    }
    highlighted = [];
    return;
  }
  oars.sample(body.points, now, pond.boat.speed);
  // Read transient blade phases at camera cadence, even between rendered frames.
  if (stage === 'rowing') water.update(pond.boat.speed, oars, true);
  if (stage === 'results' && !readyForNextGesture) {
    readyForNextGesture = body.points.every(point => point.y >= 0.68);
    return;
  }
  if (stage === 'framing' || stage === 'results') {
    if (stroke.sample(body.points, now)) {
      stableSince = now;
      enter('countdown');
    }
    return;
  }

}

// MoveNet names anatomical sides in the unmirrored source. The displayed
// silhouette uses screen coordinates, so its red regions take the opposite names.
function paintGuide(now) {
  const scale = Math.min(devicePixelRatio || 1, 2);
  const width = Math.round(innerWidth * scale);
  const height = Math.round(innerHeight * scale);
  if (outline.width !== width || outline.height !== height) {
    outline.width = width;
    outline.height = height;
  }
  outlineContext.clearRect(0, 0, width, height);
  const elapsed = stableSince === null ? 0 : Math.max(0, now - stableSince);
  const waiting = stage === 'paused' || stage === 'countdown';
  const marked = stage === 'paused' && elapsed < 500 ? highlighted : latestMissing;
  const reflected = marked.map(point => point.startsWith('left')
    ? point.replace('left', 'right') : point.replace('right', 'left'));

  const direction = stage === 'paused' ? 0 : stroke.down ? 1 : -1;
  if (stage !== 'countdown') drawRowerGuide(outlineContext, width, height, reflected, direction, stage === 'results');
  if (waiting && stableSince !== null) {
    outlineContext.save();
    outlineContext.translate(width / 2, height / 2 + (stage === 'paused' ? Math.min(width / 840, height / 490) * 90 : 0));
    const unit = Math.min(width, height) / 490;
    outlineContext.scale(unit, unit);
    drawProgressCord(outlineContext, 48, Math.min(1, elapsed / READY_MS));
    outlineContext.restore();
  }
}

// A stalled pose stream pauses both the timer and simulation while the camera recovers.
let lastFrame = performance.now();
function frame(now) {
  const dt = Math.min((now - lastFrame) / 1000, 0.05);
  lastFrame = now;
  if (stage === 'score' && now >= revealAt) revealResults();
  const stale = now - lastSample > STALE_MS;
  if (panel.hidden && stale && ['rowing', 'framing', 'countdown', 'paused', 'results'].includes(stage)) {
    latestMissing = highlighted = CONTROL_POINTS;
    stableSince = null;
    stroke.reset();
    oars.clear();
    if (stage === 'rowing') enter('paused');
    if (stage === 'countdown') enter('framing');
  }
  if (panel.hidden && stage === 'rowing') {
    inWeeds = stepPond(pond, oars, dt);
    if (!pond.remaining || !pond.flowers.length) finish(now);
  }
  if (stage === 'framing' || stage === 'paused') {
    if (latestMissing.length) setCamera('Finding hands', 'loading');
    else setCamera('Camera live', 'live');
  }
  if (stage === 'countdown') {
    setCamera('Camera live', 'live');

  }
  if (!panel.hidden || stage !== 'rowing') water.quiet();
  if (!outline.hidden) paintGuide(now);
  if (outline.hidden || stage === 'results') render(pond, oars, now / 1000, inWeeds, dt, panel.hidden && stage === 'rowing');
  const seconds = Math.ceil(pond.remaining);
  setText(select('timer'), Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0'));
  setText(select('score'), stage === 'complete' ? roundScores.reduce((sum, score) => sum + (score ?? 0), 0) : pond.score);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

const { retry, switchModel, stop: stopCamera } = setupCamera({
  preview, readBody, fullFrame: true, onSample,
  initialModelType: chosenModel,
  onModelChanged() {
    grace.reset();
    landmarkMotion.reset();
    oars.clear();
    stableSince = null;
    stroke.reset();
    if (stage === 'countdown') enter('framing');
  },
  onLoading(label) {
    grace.reset();
    landmarkMotion.reset();
    if (musicActive) stopMusic();
    enter('loading');
    modelSelect.disabled = true;
    stableSince = null;
    oars.clear();
    setCamera('Camera starting', 'loading');
    showMessage(label);
  },
  onError(message) {
    enter('error');
    modelSelect.disabled = false;
    setCamera('Camera unavailable', 'error');
    showMessage('Camera unavailable', message);
  }
});
select('retry').addEventListener('click', retry);

// Keep the current choice if downloading a new model fails, and only save successful choices.
modelSelect.addEventListener('change', async () => {
  const requestedModel = modelSelect.value;
  modelSelect.disabled = true;
  setText(modelStatus, 'Switching model…');
  try {
    await switchModel(requestedModel);
    chosenModel = requestedModel;
    try { localStorage.setItem(MODEL_PREF, chosenModel); } catch {}
    setText(modelStatus, stage === 'error' ? 'Retry the camera to use this model.' : '');
  } catch {
    modelSelect.value = chosenModel;
    setText(modelStatus, 'Could not load that model. Current model is still active.');
  } finally {
    modelSelect.disabled = false;
  }
});

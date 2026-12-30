import { TableSound, fanLevels } from './sound.js';
import { drawUpperBodyGuide } from '../../engine/framing.js';
import { setupCamera } from './cameraSetup.js';
import { CONTROL_POINTS, EYE_POINTS, PinballGestures } from './gestures.js';
import { levelFromHash, loadDefaultLevel, loadDraft } from './level.js';
import { Pinball } from './physics.js';
import { drawTable } from './render.js';
import { drawServeOverlay } from './serveOverlay.js';
import { ServeGesture } from './serveGesture.js';
import { TrackingLog } from './trackingLog.js';
import { TrackingGate } from './tracking.js';

const find = id => document.getElementById(id);
const cabinet = find('cabinet');
const canvas = find('table');
const framing = find('framing');
let recoveryWrists = [];
const recovery = find('recovery');
const modelSelect = find('model-select');
const modelKey = 'cv-games.pinball.movenet-model';
const modelNames = { lightning: 'SINGLEPOSE_LIGHTNING', thunder: 'SINGLEPOSE_THUNDER' };

// Keep the model preference local. A URL choice also works when browser storage is blocked.
let preference = new URLSearchParams(location.search).get('model');
if (!preference) {
  try { preference = localStorage.getItem(modelKey); } catch { /* Use the default. */ }
}
modelSelect.value = Object.hasOwn(modelNames, preference) ? preference : 'thunder';
modelSelect.addEventListener('change', () => {
  const url = new URL(location.href);
  try {
    localStorage.setItem(modelKey, modelSelect.value);
    url.searchParams.delete('model');
  } catch {
    url.searchParams.set('model', modelSelect.value);
  }
  location.replace(url);
});
const recoveryFill = find('recovery-fill');
const startPanel = find('start-panel');
const result = find('result');
const finalScore = find('final-score');
const scoreboard = find('scoreboard');
const preview = find('preview');
const serveOverlay = find('serve-overlay');
const serveGesture = new ServeGesture();
const practiceHands = [{ down: false, done: false }, { down: false, done: false }];
const practiceHint = { needsLift: index => !practiceHands[index].done };
let calibrated = false;
let lastFrameReady = false;
let logStorage;
try { logStorage = localStorage; } catch { /* Export is available in memory. */ }
const trackingLog = new TrackingLog(modelSelect.value, logStorage);
const debug = find('debug');
const debugPanel = find('debug-panel');
const debugText = find('debug-text');
const debugStatus = find('debug-status');
const trackingCount = find('tracking-count');
const mainScreen = document.querySelector('main');

function refreshDebug() {
  debugText.value = trackingLog.export();
  trackingCount.textContent = `Tracking losses: ${trackingLog.events.length}`;
}

function setDebugOpen(open) {
  debugPanel.hidden = !open;
  mainScreen.classList.toggle('debug-open', open);
  debug.setAttribute('aria-expanded', String(open));
  if (open) {
    refreshDebug();
    debugStatus.textContent = '';
    serveGesture.reset();
    launchPower = null;
    modelSelect.focus();
  } else {
    debug.focus();
  }
}

debug.addEventListener('click', () => setDebugOpen(debugPanel.hidden));
document.addEventListener('keydown', event => {
  if (event.key === 'Escape' && !debugPanel.hidden) setDebugOpen(false);
});
find('debug-copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(debugText.value);
    debugStatus.textContent = 'Copied';
  } catch {
    debugText.focus();
    debugText.select();
    debugStatus.textContent = 'JSON selected. Copy it using your browser.';
  }
});
find('debug-download').addEventListener('click', () => {
  const url = URL.createObjectURL(new Blob([debugText.value], { type: 'application/json' }));
  Object.assign(document.createElement('a'), { href: url, download: 'pinball-tracking.json' }).click();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
});
let currentBody;
let launchPower = null;
const score = find('score');
const balls = find('balls');
const error = find('error');
const loading = find('loading');
const loadingMessage = find('loading-message');
const playtest = new URLSearchParams(location.search).has('draft');
const level = await (async () => {
  if (!playtest) return loadDefaultLevel();
  if (location.hash) return levelFromHash(location.hash);
  const previous = loadDraft(null);
  if (!previous) throw new Error('No draft found. Open the editor to start a playtest.');
  return previous;
})().catch(cause => {
  loading.hidden = true;
  error.hidden = false;
  error.textContent = cause.message;
  throw cause;
});
if (playtest) {
  const badge = find('draft-badge');
  badge.hidden = false;
  badge.href = './editor/' + location.hash;
}
const game = new Pinball(level);
const sound = new TableSound();
game.onSound = (kind, strength) => sound.hit(kind, strength);
const toggle = find('sound');
// Camera gestures cannot unlock browser audio. Keep play independent of sound permission.
toggle.onclick = async () => {
  if (sound.active) sound.mute();
  else await sound.enable();
  toggle.textContent = sound.active ? 'Sound on' : 'Sound off';
  toggle.setAttribute('aria-pressed', String(sound.active));
};
const gestures = new PinballGestures();
let gesture = gestures.clear();
let missing = CONTROL_POINTS;
let missingEyes = EYE_POINTS;
const tracking = new TrackingGate();
let resultUntil = 0;
let previousTime = performance.now();

function waitingForHands() {
  return game.phase !== 'playing';
}

function resetStart() {
  serveGesture.reset();
  launchPower = null;
  currentBody = null;
}

// Require a synchronized fresh lift for each ball.
setupCamera({
  preview,
  modelType: modelNames[modelSelect.value],
  onLoading(message) {
    error.hidden = true;
    loadingMessage.textContent = message;
    loading.hidden = false;
  },
  onSample({ body, missing: currentMissing, missingEyes: currentMissingEyes, diagnostics = [], rawPoints = [] }, time) {
    loading.hidden = true;
    missing = currentMissing;
    missingEyes = currentMissingEyes;
    const wasReady = tracking.progress(time) === 1;
    const starting = waitingForHands();
    const armsVisible = starting ? body?.points.every(Boolean) : body?.points.some(Boolean);
    const framingPlayer = starting || !wasReady;
    const jumpedWrists = diagnostics.filter(entry => entry.reason === 'jump' &&
      entry.name.endsWith('_wrist') && missing.includes(entry.name)).map(entry => entry.name);
    const valid = Boolean(armsVisible && (!framingPlayer || missingEyes.length === 0) &&
      !(wasReady && jumpedWrists.length) && recoveryWrists.every(name => !missing.includes(name)));
    const state = tracking.observe(time, valid);
    trackingLog.observe({
      timeMs: Math.round(time), phase: game.phase, missing, missingEyes, jumpedWrists,
      points: rawPoints.map(({ name, x, y, score }) => ({ name, x, y, score })),
      decisions: diagnostics.map(({ name, score, threshold, accepted, reason }) => ({ name, score, threshold, accepted, reason }))
    }, valid);
    if (state === 'hold') return;
    if (state === 'lost') {
      recoveryWrists = jumpedWrists;
      trackingLog.record('two-rejected-samples');
      if (!debugPanel.hidden) refreshDebug();
    }
    if (state !== 'ready') {
      gesture = gestures.clear();
      for (const hand of practiceHands) hand.down = false;
      resetStart();
      return;
    }
    recoveryWrists = [];
    currentBody = body;
    gesture = gestures.sample(body, time);
    if (time < resultUntil || !debugPanel.hidden) return;
    if (!calibrated) {
      // Each arm can complete its stroke independently. The serve needs a new double lift.
      for (const [i, side] of ['left', 'right'].entries()) {
        const hand = practiceHands[i];
        if (gesture[side] <= .18) hand.down = true;
        if (hand.down && gesture[side] >= .77) hand.done = true;
      }
      calibrated = practiceHands.every(hand => hand.done);
    } else if (waitingForHands()) launchPower ??= serveGesture.sample(gesture, time);
    else game.pumpFans(gesture.air);
  },
  onError(message) {
    loading.hidden = true;
    error.textContent = message;
    error.hidden = false;
  }
});

// Keep the waist-up recovery guide legible over the camera and a paused table.
function drawFraming(show, missingPoints) {
  framing.hidden = !show;
  if (!show) return;
  const width = framing.clientWidth;
  const height = framing.clientHeight;
  const ratio = Math.min(devicePixelRatio, 2);
  if (framing.width !== Math.round(width * ratio) || framing.height !== Math.round(height * ratio)) {
    framing.width = Math.round(width * ratio);
    framing.height = Math.round(height * ratio);
  }
  const ctx = framing.getContext('2d');
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, width, height);
  ctx.fillStyle = 'rgba(15, 14, 30, .32)';
  ctx.fillRect(0, 0, width, height);
  drawUpperBodyGuide(ctx, width, height, missingPoints);
}

// Tracking loss pauses the table. The result stays on screen for three real seconds.
function frame(time) {
  const progress = tracking.progress(time);
  const ready = progress === 1;
  if (ready && waitingForHands() && debugPanel.hidden && time >= resultUntil && launchPower !== null) {
    game.launch(launchPower);
    resetStart();
  } else if (ready && !waitingForHands() && debugPanel.hidden) {
    game.advance(Math.max(0, time - previousTime) / 1000, gesture);
    if (waitingForHands()) resetStart();
    if (game.phase === 'over') {
      resultUntil = time + 3000;
      finalScore.value = String(game.score);
    }
  }
  previousTime = time;

  const showingResult = game.phase === 'over' && time < resultUntil;
  const showStart = waitingForHands() && ready && !showingResult && debugPanel.hidden;
  const showPractice = showStart && !calibrated;
  const showServe = showStart && calibrated;
  result.hidden = !showingResult;
  startPanel.hidden = !showPractice;
  mainScreen.classList.toggle('playing', game.phase === 'playing');
  scoreboard.hidden = waitingForHands();
  cabinet.hidden = !loading.hidden || !error.hidden || (waitingForHands() && !showingResult && !showServe);
  if (showPractice && currentBody) drawServeOverlay(serveOverlay, preview, currentBody, gesture, practiceHint, time);
  let view;
  if (!cabinet.hidden) {
    score.value = String(game.score).padStart(6, '0');
    balls.value = game.balls;
    view = drawTable(canvas, game, {
      serve: showServe ? {
        input: gesture,
        arrows: [true, true]
      } : null
    });
  }
  if (sound.active) sound.wind(fanLevels(game, ready && !waitingForHands() ? view : null), game.air);
  const showGuide = !showingResult && !ready && error.hidden && loading.hidden;
  const stale = time - tracking.lastSample >= 300;
  if (stale && lastFrameReady) {
    trackingLog.record('pose-sample-timeout');
    if (!debugPanel.hidden) refreshDebug();
  }
  lastFrameReady = ready;
  drawFraming(showGuide, stale ? [...CONTROL_POINTS, ...EYE_POINTS] : [...missing, ...missingEyes]);
  recovery.hidden = !showGuide || progress === 0;
  recoveryFill.style.transform = `scaleX(${progress})`;
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

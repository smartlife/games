import { createTrace } from './debug.js';
import { drawFoxGuide } from './guide.js';
import { readFox } from './torso.js';
import { CONTROL_POINTS } from '../../engine/upperBody.js';
import { setupCamera } from '../../engine/upperBodyCamera.js';
import { lanes, freePaw, completeHands, gazeTarget, mapHands, missFallTime, newRound, selectElbowLane, selectLane, stepRound, updateGrip } from './game.js';
import { newPresentation, updatePresentation } from './presentation.js';
import { drawBoard } from './render.js';

const find = id => document.getElementById(id);
const trace = createTrace();
find('debug').addEventListener('click', () => trace.download(performance.now()));
const board = find('board').getContext('2d');
const guide = find('guide');
const guideContext = guide.getContext('2d');
const homeHands = [{ x: 482, y: 414 }, { x: 518, y: 414 }];
const panel = find('panel');
const signal = find('signal');
const lives = find('lives');
let hands = homeHands;
let poseReference;
let wristOffset;
let observedWrists = 0;
let grip;
let freeHand;
let activeLane = 0;
const presentation = newPresentation(activeLane);
let aim;
let round = newRound();
let state = 'loading';
let missing = CONTROL_POINTS;
let lastSample = -Infinity;
let stableSince;
let priorFrame = performance.now();
// Keep collected targets through a brief tracking loss.
let startEggs = new Set(lanes.keys());

// State cues stay icon-only on the playfield. Screen readers receive the full message.
function message(icon, label) {
  signal.hidden = !icon;
  if (signal.textContent !== icon) signal.textContent = icon;
  const announcement = find('announcement');
  if (announcement.textContent !== label) announcement.textContent = label;
}

// Use detections from the entire camera frame, including the hidden margins.
// Use the latest real pair to carry a hidden wrist along with the visible wrist.
// Log each inference after the decision, including frames that lose tracking.
function onSample(sample, time, points = []) {
  const previousLane = activeLane;
  applySample(sample, time);
  const video = find('camera');
  trace.record({
    time, state, roundSeconds: round.time, previousLane, lane: activeLane,
    video: [video.videoWidth, video.videoHeight], viewport: [video.clientWidth, video.clientHeight],
    points: points.map(({ name, x, y, score }) => [name, x, y, score]),
    missing: sample.missing, body: sample.body, observedWrists,
    source: observedWrists ? 'wrists' : aim ? 'elbows' : 'lost',
    freeHand: freeHand ?? null, held: round.held,
    grip: observedWrists ? grip : null, aim: aim ?? null
  });
}

// Filter the basket separately so the gaze can report the newest wrist positions.
function applySample(sample, time) {
  if (state === 'loading') state = 'setup';
  missing = sample.missing;
  const tracking = completeHands(sample.body?.points, wristOffset);
  observedWrists = tracking?.observed ?? 0;
  if (tracking) {
    wristOffset = tracking.offset;
    const mapped = mapHands(tracking.points);
    hands = stableSince === undefined ? mapped : mapped.map((point, i) => ({
      x: hands[i].x + (point.x - hands[i].x) * 0.6,
      y: hands[i].y + (point.y - hands[i].y) * 0.6
    }));
    grip = updateGrip(grip, hands, tracking.observed);
    aim = gazeTarget(grip, mapped);
    activeLane = selectLane(grip.position, activeLane);
    freeHand = freePaw(grip, activeLane, freeHand, observedWrists, time);
  } else {
    freeHand = freePaw(grip, activeLane, freeHand, 0, time);
    const elbowLane = selectElbowLane(sample.body?.elbowDirections, activeLane);
    if (elbowLane === null) {
      clearTracking();
      return;
    }
    activeLane = elbowLane;
    aim = { x: elbowLane >= 2 ? 585 : 415, y: elbowLane % 2 ? 465 : 352 };
  }
  stableSince ??= time;
  lastSample = time;
}

function clearTracking() {
  stableSince = undefined;
  observedWrists = 0;
  grip = undefined;
  freeHand = undefined;
  hands = homeHands;
  aim = undefined;
}

function startRound() {
  round = newRound();
  state = 'playing';
  message("", "Round started");
}

// Keep the timer and spawn clock stopped during loss, even if video inference stalls.
function update(now, dt) {
  if (state === 'error') return;
  if (state === 'finishing') {
    // Let the last missed egg hit the floor before showing the replay cue.
    round.time += dt;
    if (round.time < round.effects.at(-1).at + 0.92) return;
    state = 'results';
    startEggs = new Set(lanes.keys());
  }
  if (now - lastSample > 350 && stableSince !== undefined) {
    missing = CONTROL_POINTS;
    clearTracking();
  }
  const ready = stableSince !== undefined && now - stableSince >= 450;
  const framing = !ready && state !== 'loading';
  document.body.classList.toggle('framing', framing);
  panel.hidden = true;
  guideContext.clearRect(0, 0, guide.width, guide.height);
  if (framing) drawFoxGuide(guideContext, find('camera'), missing);

  if (state === 'loading') return;
  if (!ready) {
    message('', state === 'playing' ? 'Paused. Show a wrist or keep both hips and an elbow in view.' : 'Show a wrist or keep both hips and an elbow in view.');
    return;
  }
  if (state === 'playing') {
    stepRound(round, dt, activeLane, Math.random, freeHand);
    if (round.misses === 3) {
      state = 'finishing';
    }
    return;
  }
  // Only the current basket quadrant collects a stationary start egg.
  startEggs.delete(activeLane);
  if (startEggs.size === 0) startRound();
  else message('', startEggs.size + ' eggs left. Move the basket to each egg to start.');
}

function frame(now) {
  const dt = Math.min((now - priorFrame) / 1000, 0.05);
  priorFrame = now;
  const width = guide.clientWidth;
  const height = guide.clientHeight;
  if (guide.width !== width || guide.height !== height) {
    guide.width = width;
    guide.height = height;
  }
  update(now, dt);
  const stageWidth = width < height ? 880 : 1000;
  if (board.canvas.width !== stageWidth) board.canvas.width = stageWidth;
  updatePresentation(presentation, dt, activeLane, aim);
  drawBoard(board, round, presentation, state === 'playing' ? freeHand : undefined,
    state === 'setup' || state === 'results' ? startEggs : undefined);
  const score = String(round.score);
  const falling = round.effects.filter(effect => !effect.caught && round.time - effect.at < missFallTime).length;
  const chances = 3 - round.misses + falling;
  if (find('score').textContent !== score) find('score').textContent = score;
  if (lives.dataset.chances !== String(chances)) {
    lives.dataset.chances = chances;
    lives.setAttribute('aria-label', chances + ' chances left');
    Array.from(lives.children).forEach((egg, i) => egg.classList.toggle('spent', i >= chances));
  }
  requestAnimationFrame(frame);
}

setupCamera({
  preview: find('camera'),
  fullFrame: true,
  readBody(pose) {
    const video = find('camera');
    const sample = readFox(pose, poseReference, [video.videoWidth,video.videoHeight]);
    poseReference = sample.body?.reference ?? poseReference;
    return sample;
  },
  onSample,
  onLoading(stage) {
    if (stage === 'Starting camera…') {
      poseReference = undefined;
      wristOffset = undefined;
    }
    state = 'loading';
    find('retry').hidden = true;
    message('', stage);
  },
  onError(error) {
    state = 'error';
    document.body.classList.remove('framing');
    guideContext.clearRect(0, 0, guide.width, guide.height);
    panel.hidden = false;
    find('retry').hidden = false;
    find('retry').title = error;
    message('', error);
  }
});
find('retry').addEventListener('click', () => location.reload());
requestAnimationFrame(frame);

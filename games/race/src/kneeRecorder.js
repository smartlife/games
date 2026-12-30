import * as config from './config.js';

const STORAGE_KEY = 'race-game-knee-recording-v1';
const MAX_SAMPLES = 6000;

/** Opt-in recording, shared across setup/game processors. Store one immutable
 * snapshot per processed video sample, including rejected raw keypoints for
 * offline replay. Checkpoint at most every two seconds, on stop, and pagehide.
 * Keep the previous saved session until Start explicitly replaces it. Storage
 * failure leaves the in-memory recording downloadable. No camera images stored.
 */
export class KneeRecorder {
  constructor(storage = null) {
    this.storage = storage;
    this.session = null;
    this.active = false;
    this.error = null;
    this.lastSave = 0;
    this.onChange = () => {};
    this.onSample = () => {};
  }
  start(label = '') {
    this.session = { version: 1, startedAt: new Date().toISOString(), label,
      config: Object.fromEntries(Object.entries(config).filter(([name]) =>
        name.startsWith('KNEE_') || name === 'MIN_KP_SCORE' || name === 'USE_STUB')),
      samples: [], markers: [] };
    this.active = true;
    this.error = null;
    this.lastSave = 0;
    this.save();
    this.onChange();
  }
  capture(sample) {
    this.onSample(sample);
    if (!this.active) return;
    this.session.samples.push(structuredClone(sample));
    if (this.session.samples.length >= MAX_SAMPLES) {
      this.stop('sample-limit');
      return;
    }
    if (sample.perfMs - this.lastSave >= 2000) {
      this.lastSave = sample.perfMs;
      this.save();
      this.onChange();
    }
  }
  mark(label) {
    if (!this.active) return;
    this.session.markers.push({ label, sampleIndex: this.session.samples.length,
      at: new Date().toISOString() });
    this.save();
  }
  stop(reason = 'manual') {
    if (this.active) {
      this.active = false;
      this.session.stoppedAt = new Date().toISOString();
      this.session.stopReason = reason;
      this.save();
    }
    this.onChange();
  }
  save() {
    if (!this.storage || !this.session) return;
    try {
      this.storage.setItem(STORAGE_KEY, JSON.stringify(this.session));
      this.error = null;
    } catch (error) { this.error = `Local save failed: ${error.message}`; }
  }
  data() {
    if (this.session) return structuredClone(this.session);
    try { return JSON.parse(this.storage?.getItem(STORAGE_KEY) || 'null'); }
    catch (error) { this.error = `Local read failed: ${error.message}`; return null; }
  }
  download() {
    const data = this.data();
    if (!data) return;
    const url = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `knee-recording-${data.startedAt.replace(/[:.]/g, '-')}.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

export const kneeRecorder = new KneeRecorder();

export function installKneeRecorder() {
  if (document.getElementById('debug-tools-toggle')) return;
  try { kneeRecorder.storage = window.localStorage; }
  catch (error) { kneeRecorder.error = error.message; }
  window.kneeRecorder = kneeRecorder;
  const toggle = document.createElement('button');
  toggle.id = 'debug-tools-toggle';
  toggle.className = 'debug-tools-toggle';
  toggle.type = 'button';
  toggle.setAttribute('aria-controls', 'debug-tools-panel');
  toggle.setAttribute('aria-expanded', 'false');
  const panel = document.createElement('section');
  panel.id = 'debug-tools-panel';
  panel.className = 'debug-tools';
  panel.setAttribute('aria-label', 'Diagnostics and point recording');
  panel.hidden = true;
  const header = document.createElement('div');
  header.className = 'debug-tools__header';
  const title = document.createElement('strong');
  title.textContent = 'Debug tools';
  const close = document.createElement('button');
  close.type = 'button';
  close.textContent = 'Close';
  const readout = document.createElement('pre');
  readout.className = 'debug-tools__readout';
  readout.textContent = 'Waiting for pose data.';
  const controls = document.createElement('div');
  controls.className = 'debug-tools__controls';
  const status = document.createElement('span');
  const start = document.createElement('button');
  start.type = 'button';
  start.textContent = 'Record points';
  start.onclick = () => kneeRecorder.active ? kneeRecorder.stop() : kneeRecorder.start();
  const download = document.createElement('button');
  download.type = 'button';
  download.textContent = 'Export JSON';
  download.onclick = () => { kneeRecorder.stop(); kneeRecorder.download(); };
  status.className = 'debug-tools__status';
  status.setAttribute('role', 'status');
  header.append(title, close);
  controls.append(start, download);
  panel.append(header, readout, controls, status);
  let latestSample = null, lastReadout = -Infinity;
  const renderReadout = () => {
    if (!latestSample) return;
    const metrics = latestSample.metrics || {};
    const number = value => Number.isFinite(value) ? value.toFixed(3) : 'unknown';
    readout.textContent = `Steering      ${number(metrics.steering)}\nBrake         ${number(metrics.brake)}\nKnee throttle ${number(metrics.acceleration)}\nControl       ${number(metrics.accelIndicator)}\nPose ready    ${latestSample.visibility?.ready ? 'yes' : 'no'}`;
  };
  const setOpen = open => {
    panel.hidden = !open;
    toggle.setAttribute('aria-expanded', String(open));
    if (open) { renderReadout(); close.focus(); }
    else toggle.focus();
  };
  toggle.onclick = () => setOpen(panel.hidden);
  close.onclick = () => setOpen(false);
  window.addEventListener('keydown', event => {
    if (event.key === 'Escape' && !panel.hidden) { event.preventDefault(); setOpen(false); }
  });
  kneeRecorder.onSample = sample => {
    latestSample = sample;
    if (!panel.hidden && (sample.perfMs - lastReadout >= 200 || sample.perfMs < lastReadout)) {
      lastReadout = sample.perfMs;
      renderReadout();
    }
  };
  kneeRecorder.onChange = () => {
    start.textContent = kneeRecorder.active ? 'Stop recording' : 'Record points';
    toggle.textContent = kneeRecorder.active ? '● Debug' : 'Debug';
    toggle.classList.toggle('debug-tools-toggle--recording', kneeRecorder.active);
    status.textContent = kneeRecorder.error || (kneeRecorder.active
      ? `Recording: ${kneeRecorder.session.samples.length} samples`
      : kneeRecorder.session ? `Saved: ${kneeRecorder.session.samples.length} samples` : 'Ready');
    download.disabled = !kneeRecorder.data();
  };
  kneeRecorder.onChange();
  document.body.append(toggle, panel);
  window.addEventListener('pagehide', () => kneeRecorder.stop('pagehide'));
}

// All sounds are recorded samples. Use a separate stereo bus per blade so
// simultaneous pulls have distinct attacks and an asymmetric brake stays local.
const clips = ['dip', 'stroke1', 'stroke2', 'stroke3', 'drag', 'wake'];
// Skip the hard wooden clicks at the head of each take. Match the
// remaining wash by ear so the gesture controls the perceived strength.
const variants = [
  { offset: 0.078, gain: 0.78 },
  { offset: 0.118, gain: 0.68 },
  { offset: 0.068, gain: 0.31 }
];

export function createWaterSound() {
  const Audio = window.AudioContext || window.webkitAudioContext;
  if (!Audio) return { update() {}, quiet() {} };
  const ctx = new Audio();
  const master = ctx.createGain();
  const limiter = ctx.createDynamicsCompressor();
  master.connect(limiter).connect(ctx.destination);
  const samples = {};
  let active = false;
  let wake;
  const tails = new Set();

  // Decode once, outside the frame loop. An unavailable clip should leave
  // the other layers usable, including on a slower connection.
  for (const name of clips) {
    fetch(new URL('./audio/' + name + '.wav', import.meta.url))
      .then(response => response.arrayBuffer())
      .then(bytes => ctx.decodeAudioData(bytes))
      .then(buffer => { samples[name] = buffer; })
      .catch(error => console.warn('Water audio:', name, error));
  }

  // Camera movements cannot unlock Web Audio on every browser. Retry on
  // ordinary page interactions, including the existing soundtrack action.
  function unlock() {
    if (ctx.state !== 'running') void ctx.resume().catch(() => {});
  }
  for (const event of ['pointerdown', 'touchend', 'keydown', 'click']) {
    document.addEventListener(event, unlock, { passive: true });
  }
  unlock();

  // Smooth level changes between pose updates to avoid clicks. Loops run
  // out of phase on opposite sides so the bubbles never sound synchronized.
  function voice(name, bus, rate, loop = false, offset = 0) {
    const source = ctx.createBufferSource();
    source.buffer = samples[name];
    source.playbackRate.value = rate;
    source.loop = loop;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    source.connect(gain).connect(bus);
    source.start(0, offset);
    if (!loop) {
      tails.add(source);
      source.onended = () => tails.delete(source);
    }
    return { source, gain: gain.gain };
  }

  function level(track, amount, smoothing = 0.06) {
    track.gain.setTargetAtTime(amount, ctx.currentTime, smoothing);
  }

  const blades = [-0.77, 0.77].map((pan, index) => {
    const bus = ctx.createStereoPanner();
    bus.pan.value = pan;
    bus.connect(master);
    // Soften bright transients only on entry and pull. Keep the hull
    // wash and bubbles separate from this filter.
    const splash = ctx.createBiquadFilter();
    splash.type = 'lowpass';
    splash.frequency.value = 3200;
    splash.Q.value = -3;
    splash.connect(bus);
    return { bus, splash, phase: 'recovery', variant: index, peak: 0 };
  });

  // Start once per phase, never once per camera frame. Follow the strongest
  // part of the pull, then give stronger strokes a longer spray tail.
  function bladeSound(blade, i, oars, flow) {
    const phase = oars.phase[i];
    const changed = phase !== blade.phase;
    if (changed && blade.pull) {
      level(blade.pull, 0, 0.05 + 0.115 * blade.peak);
      blade.pull = null;
    }
    if (changed && phase === 'catch' && samples.dip) {
      level(voice('dip', blade.splash, 0.98 + 0.04 * flow, false, 0.064), 0.25, 0.025);
    }
    if (phase === 'drive') {
      const force = Math.min(1, Math.sqrt(oars.thrust[i]));
      blade.peak = Math.max(changed ? 0 : blade.peak, force);
      const name = 'stroke' + (blade.variant + 1);
      if (!blade.pull && force > 0.035 && samples[name]) {
        const take = variants[blade.variant];
        blade.trim = take.gain;
        blade.variant = (blade.variant + 1) % variants.length;
        blade.pull = voice(name, blade.splash, 1.04 - 0.08 * force, false, take.offset);
      }
      if (blade.pull) {
        // Keep a little of the peak in the tail while following the live pull.
        const strength = 0.55 * force + 0.45 * blade.peak;
        level(blade.pull, blade.trim * (0.13 + 0.80 * strength), 0.032);
        blade.pull.source.playbackRate.setTargetAtTime(1.04 - 0.08 * blade.peak, ctx.currentTime, 0.05);
      }
    }
    blade.phase = phase;
    if (!blade.drag && samples.drag) {
      blade.drag = voice('drag', blade.bus, 1, true, i * 1.85);
    }
    if (blade.drag) {
      level(blade.drag, 0.28 * flow * Math.sqrt(oars.drag[i]));
      blade.drag.source.playbackRate.setTargetAtTime(0.8 + 0.32 * flow + i * 0.04, ctx.currentTime, 0.12);
    }
  }

  // Stop old one-shots and loops on pause so their tails cannot leak into
  // results, Debug or the following round.
  function quiet() {
    if (!active) return;
    active = false;
    const end = ctx.currentTime + 0.045;
    master.gain.setTargetAtTime(0, ctx.currentTime, 0.008);
    for (const source of tails) source.stop(end);
    wake?.source.stop(end);
    wake = null;
    for (const blade of blades) {
      blade.drag?.source.stop(end);
      blade.drag = blade.pull = null;
      blade.phase = 'recovery';
    }
  }

  function update(speed, oars, playing) {
    if (!playing || document.hidden || ctx.state !== 'running') return quiet();
    if (!active) {
      active = true;
      master.gain.setTargetAtTime(0.86, ctx.currentTime, 0.01);
    }
    const flow = Math.sqrt(Math.min(1, speed / 300));
    if (!wake && samples.wake) wake = voice('wake', master, 1, true);
    if (wake) {
      level(wake, 0.31 * flow, 0.13);
      wake.source.playbackRate.setTargetAtTime(0.74 + flow * 0.42, ctx.currentTime, 0.15);
    }
    blades.forEach((blade, i) => bladeSound(blade, i, oars, flow));
  }

  window.addEventListener('pagehide', quiet);
  document.addEventListener('visibilitychange', () => { if (document.hidden) quiet(); });
  return { update, quiet };
}

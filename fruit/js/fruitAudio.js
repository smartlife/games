import { cutProfile, renderCut, sampleRate } from './juicyCut.js';
import { FRUITS } from './fruitConfig.js';

// Share one output across level changes. The browser may suspend audio until
// a click or key press, so sound setup never blocks camera initialization.
class FruitAudio {
  cuts = new Map();

  // Render each fruit once so the first hit uses the same sound as later hits.
  enable() {
    if (!this.ctx) {
      const ctx = (this.ctx = new AudioContext());
      this.output = ctx.createGain();
      this.output.connect(ctx.createDynamicsCompressor()).connect(ctx.destination);
      for (const [type, fruit] of Object.entries(FRUITS)) {
        if (!fruit.juice) continue;
        const samples = renderCut(cutProfile(fruit.size, type));
        const buffer = ctx.createBuffer(1, samples.length, sampleRate);
        buffer.copyToChannel(samples, 0);
        this.cuts.set(type, buffer);
        this.cuts.set(fruit.size, buffer);
      }
      fetch(new URL('../audio/air-whip.wav', import.meta.url))
        .then((response) => response.arrayBuffer())
        .then((bytes) => ctx.decodeAudioData(bytes))
        .then((buffer) => {
          this.whip = buffer;
        })
        .catch((error) => console.warn('Swing sound unavailable', error));
    }
    this.output.gain.value = 1;
    return this.ctx.resume();
  }

  // New sources let simultaneous hits overlap. Leave headroom for combos.
  play(buffer, rate, volume, breeze = false) {
    if (!buffer || this.ctx.state !== 'running' || !this.output.gain.value) return;
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    const gain = this.ctx.createGain();
    const now = this.ctx.currentTime;
    if (breeze) {
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 4700;
      filter.Q.value = -3;
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(volume, now + .018);
      source.connect(filter).connect(gain);
    } else {
      gain.gain.value = volume;
      source.connect(gain);
    }
    gain.connect(this.output);
    source.start(now);
  }

  // Subtle variation avoids identical repeats without changing spawn randomness.
  cut(size, type) {
    this.sequence = ((this.sequence ?? -1) + 1) % 5;
    this.play(this.cuts.get(type) ?? this.cuts.get(size), [1, .993, 1.01, .988, 1.005][this.sequence], 1);
  }

  // Faster gestures compress the original air recording.
  swing(speed) {
    this.play(this.whip, Math.max(.89, Math.min(1.09, .96 + (speed - 1) * .055)), .25, true);
  }
}

export const sounds = new FruitAudio();

// Web Audio has no universal permission prompt. Observe actual context state:
// resume may stay pending until a trusted gesture, so never await it at startup.
// Remember explicit mute separately to prevent unrelated clicks undoing it.
export function initSoundPanel(button) {
  const key = 'fruit-slice:muted';
  const mute = document.getElementById('mute');
  let muted = false;
  try { muted = localStorage.getItem(key) === 'true'; }
  catch { /* The toggle still works for this tab. */ }
  const label = button.querySelector('span');
  const refresh = () => {
    const on = !muted && sounds.ctx?.state === 'running';
    button.hidden = on;
    mute.checked = muted;
    label.textContent = 'Click to enable sound';
  };
  const attempt = () => {
    try {
      sounds.enable().then(refresh, refresh);
      sounds.ctx.onstatechange = refresh;
      refresh();
    } catch {
      label.textContent = 'Sound unavailable';
    }
  };
  // Persist only the user's choice. A blocked autoplay attempt is temporary.
  const setMute = value => {
    muted = value;
    try { localStorage.setItem(key, String(value)); }
    catch { /* Storage is optional. */ }
    if (muted) {
      if (sounds.output) sounds.output.gain.value = 0;
      refresh();
    } else attempt();
  };
  mute.onchange = () => setMute(mute.checked);
  button.onclick = () => setMute(false);
  document.addEventListener('click', event => {
    if (event.target !== mute && !button.contains(event.target) && !muted && sounds.ctx?.state !== 'running') attempt();
  }, true);
  if (muted) refresh();
  else attempt();
}

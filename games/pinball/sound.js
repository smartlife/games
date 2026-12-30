import { JET_START, JET_LENGTH, jetWidths } from './physics.js';

// Test the same widening trapezoid that drawFan paints. Separating axes are
// the screen edges, the jet axis and the normals of its two sloping edges.
function jetVisible({ x, y, dx, dy }, view) {
  const near = jetWidths(JET_START).fringe;
  const far = jetWidths(JET_LENGTH).fringe;
  const slope = (far - near) / (JET_LENGTH - JET_START);
  const halfW = (view.right - view.left) / 2;
  const halfH = (view.bottom - view.top) / 2;
  const cx = view.left + halfW - x;
  const cy = view.top + halfH - y;

  // Project the viewport and both end caps onto one candidate axis.
  function overlaps(a, b) {
    const center = cx * a + cy * b;
    const radius = halfW * Math.abs(a) + halfH * Math.abs(b);
    const along = a * dx + b * dy;
    const across = Math.abs(b * dx - a * dy);
    return center + radius > Math.min(JET_START * along - near * across, JET_LENGTH * along - far * across)
      && center - radius < Math.max(JET_START * along + near * across, JET_LENGTH * along + far * across);
  }
  return overlaps(1, 0) && overlaps(0, 1) && overlaps(dx, dy)
    && overlaps(-dy - slope * dx, dx - slope * dy)
    && overlaps(-dy + slope * dx, dx + slope * dy);
}

// Fade the motor as its rim exits. Keep an audible floor even for a sliver
// of distant spray. Fans sharing a control use the loudest visible source.
export function fanLevels(game, view) {
  const levels = { left: 0, right: 0 };
  if (view) for (const fan of game.fans) {
    const { x, y, side } = fan;
    const power = game.air[side];
    if (!power) continue;
    const distance = Math.hypot(Math.max(view.left - x, x - view.right, 0),
      Math.max(view.top - y, y - view.bottom, 0));
    const rim = Math.max(0, 1 - distance / 20);
    const jet = power > .01 && jetVisible(fan, view)
      ? .18 + .32 * Math.max(0, 1 - distance / JET_LENGTH) : 0;
    const volume = jet + (1 - jet) * rim;
    levels[side] = Math.max(levels[side], power * volume);
  }
  return levels;
}

// A single lazy audio graph serves both the live table and the camera-free sound check.
export class TableSound {
  async enable() {
    if (!this.ctx) {
      const ctx = this.ctx = new AudioContext();
      this.master = ctx.createGain();
      this.master.gain.value = .6;
      this.master.connect(ctx.createDynamicsCompressor()).connect(ctx.destination);
      this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
      const samples = this.noise.getChannelData(0);
      for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
      this.fans = { left: this.motor(-.8), right: this.motor(.8) };
      this.last = {};
      this.visibility = () => {
        if (document.hidden) ctx.suspend();
        else if (this.active) ctx.resume();
      };
      document.addEventListener('visibilitychange', this.visibility);
    }
    const ctx = this.ctx;
    await ctx.resume();
    if (ctx !== this.ctx) return;
    this.active = true;
  }

  mute() {
    if (!this.ctx) return;
    this.active = false;
    document.removeEventListener('visibilitychange', this.visibility);
    this.ctx.close();
    this.ctx = this.fans = null;
  }

  // Mix broadband airflow with a quieter blade tone. Smooth frame updates to prevent clicks.
  motor(pan) {
    const c = this.ctx;
    const stereo = c.createStereoPanner();
    stereo.pan.value = pan;
    stereo.connect(this.master);
    const gain = c.createGain();
    gain.gain.value = 0;
    gain.connect(stereo);
    const air = c.createBufferSource();
    air.buffer = this.noise;
    air.loop = true;
    const filter = c.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = .65;
    air.connect(filter).connect(gain);
    air.start(0, pan + 1);
    const rotor = c.createOscillator();
    const hum = c.createGain();
    hum.gain.value = .055;
    rotor.connect(hum).connect(gain);
    rotor.start();
    let previous, previousPower;
    return (level, power = level) => {
      if (level === previous && power === previousPower) return;
      previous = level;
      previousPower = power;
      const t = c.currentTime;
      gain.gain.setTargetAtTime(.37 * level, t, level ? .045 : .012);
      rotor.frequency.setTargetAtTime(74 + power * 120 + pan * 6, t, .06);
      filter.frequency.setTargetAtTime(320 + power * 1150, t, .06);
    };
  }

  wind({ left, right }, air = {}) {
    this.fans?.left(left, air.left);
    this.fans?.right(right, air.right);
  }

  // Short mechanical transients decay faster than the detuned partials of a struck bell.
  hit(kind, strength = 1) {
    if (!this.active || document.hidden) return;
    const c = this.ctx;
    const now = c.currentTime;
    if (['rail', 'flipper', 'spinner'].includes(kind) && now - this.last[kind] < .055) return;
    this.last[kind] = now;
    const tone = (hz, end, duration, level, delay = 0) => {
      const t = now + delay;
      const source = hz ? c.createOscillator() : c.createBufferSource();
      if (hz) {
        source.frequency.setValueAtTime(hz, t);
        source.frequency.exponentialRampToValueAtTime(end, t + duration);
      } else source.buffer = this.noise;
      const env = c.createGain();
      env.gain.setValueAtTime(0, t);
      env.gain.linearRampToValueAtTime(level * (.25 + .75 * strength), t + .002);
      env.gain.exponentialRampToValueAtTime(.00001, t + duration);
      source.connect(env).connect(this.master);
      source.start(t);
      source.stop(t + duration);
    };
    const bell = (f, delay = 0) => {
      tone(f, f, .65, .29, delay);
      tone(f * 2.73, f * 2.73, .24, .09, delay);
      tone(f * 1.006, f * 1.006, .38, .12, delay);
    };
    switch (kind) {
      case 'bumper': tone(210, 65, .16, .38); bell(784); break;
      case 'target': bell(1047); break;
      case 'route': bell(988); bell(1480, .085); break;
      case 'hammer': bell(659); bell(988, .055); bell(1318, .11); break;
      case 'flipper': tone(0, 0, .034, .4); tone(330, 82, .145, .64); break;
      case 'rail': tone(0, 0, .023, .22); tone(580, 290, .07, .24); break;
      case 'spinner': tone(0, 0, .05, .16); tone(1450, 790, .11, .21); break;
      case 'launch': tone(0, 0, .09, .25); tone(105, 880, .45, .46); break;
      case 'drain': tone(340, 58, .65, .43); break;
      case 'over': [392, 330, 262, 196].forEach((f, i) => tone(f, f, .72, .36, i * .15)); break;
    }
  }
}

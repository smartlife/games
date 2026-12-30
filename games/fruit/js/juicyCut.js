// Match the audition panel's Peach preset, including its seeded noise and sample rate.
export const sampleRate = 44100;

export function cutProfile(size, type) {
  const offset = Math.max(-.07, Math.min(.08, size - .12));
  const profile = {
    pitch: 340 - 260 * offset,
    duration: .18 + .28 * offset,
    volume: .56 + Math.min(0, offset) * 2.5,
    air: .34, drops: 4, dropPitch: 610, body: .37
  };
  // Watermelon and pomegranate share the pear's size, but have distinct roles.
  switch (type) {
    case 'basic':
      return { ...profile, pitch: 230, duration: .26, air: .39, drops: 7,
        dropPitch: 410, body: .53 };
    case 'pomegranate':
      return { ...profile, pitch: 310, duration: .20, drops: 6, dropPitch: 760 };
    case 'pineapple':
      return { ...profile, body: .51, air: .31 };
    case 'strawberry':
      return { ...profile, volume: .51, pitch: 350 };
    default:
      return profile;
  }
}

// Smooth pitch sweeps share a short attack and decay to zero before the buffer ends.
export function renderCut(profile) {
  const { pitch, duration, air, drops, dropPitch, body } = profile;
  const samples = new Float32Array(Math.ceil((.02 + duration) * sampleRate));
  let seed = 101;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }

  function sweep(delay, length, start, end, gain) {
    let phase = 0;
    const offset = Math.round(delay * sampleRate);
    for (let i = 0; i < length * sampleRate; i++) {
      const u = i / (length * sampleRate);
      phase += 2 * Math.PI * (end + (start - end) * Math.exp(-5 * u)) / sampleRate;
      const envelope = (1 - Math.exp(-i / 75)) * (1 - u) ** 3;
      samples[offset + i] += Math.sin(phase) * envelope * gain;
    }
  }

  sweep(.012, duration, pitch, pitch * .46, .75);
  sweep(.015, duration * .8, pitch * .51, pitch * .45, body);
  for (let i = 0; i < drops; i++) {
    const frequency = dropPitch * (.68 + .64 * random());
    sweep(.018 + i * .015, .04 + .055 * random(), frequency,
      frequency * (1.35 + random()), .34 / Math.sqrt(drops));
  }

  // Band-limit the air layer and normalize energy before applying fruit-specific volume.
  let low = 0, high = 0, energy = 0, peak = 0;
  for (let i = 0; i < samples.length; i++) {
    const u = i / (sampleRate * duration);
    low += (random() * 2 - 1 - low) * .26;
    high += (low - high) * .08;
    if (u < 1) samples[i] += air * (low - high) * Math.sin(Math.PI * Math.sqrt(u)) ** 3;
    energy += samples[i] ** 2;
    peak = Math.max(peak, Math.abs(samples[i]));
  }
  const gain = Math.min(.84 / peak, 10 / Math.sqrt(energy)) * profile.volume;
  return samples.map(value => value * gain);
}

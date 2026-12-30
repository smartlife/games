// A struck steel field rings at its fundamental, octave and compound fifth.
// Each strike owns its envelopes. A quiet late reflection blends their tails.
export class HandpanSound {
  enable(offline) {
    if (!this.context) {
      const context = this.context = offline ?? new AudioContext({ latencyHint: 'interactive' });
      this.bus = context.createGain();
      this.bus.gain.value = .68;
      const limiter = context.createDynamicsCompressor();
      this.bus.connect(limiter).connect(context.destination);
      this.room = context.createConvolver();
      const length = Math.round(context.sampleRate * 1.25);
      const impulse = context.createBuffer(2, length, context.sampleRate);
      for (let channel = 0; channel < 2; channel++) {
        const samples = impulse.getChannelData(channel);
        const delay = Math.round(context.sampleRate * (.026 + channel * .009));
        for (let i = delay; i < length; i++) {
          samples[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 4;
        }
      }
      this.room.buffer = impulse;
      const wet = context.createGain();
      wet.gain.value = .23;
      this.room.connect(wet).connect(this.bus);
    }
    if (!offline) return this.context.resume();
  }

  // Brighter modes fade early while the lower modes overlap across strikes.
  play(pad, speed = 1.4) {
    const context = this.context;
    if (!context || (context.state !== 'running' && !context.startRendering)) return;
    const now = context.currentTime;
    const frequency = 440 * 2 ** ((pad.midi - 69) / 12);
    const pan = context.createStereoPanner();
    pan.pan.value = (pad.x - .5) * 1.35;
    // A per-strike gain preserves earlier tails. Harder contact also
    // excites the short upper modes and broadens the fingertip transient.
    const strength = Math.min(1, speed / 2.1);
    const volume = context.createGain();
    volume.gain.value = strength * 1.35;
    pan.connect(volume);
    volume.connect(this.bus);
    volume.connect(this.room);
    // Closely spaced pairs produce slow beats. The tuned fifth and octave
    // bloom after contact, while the shell and air cavity answer more softly.
    const modes = [
      [frequency, .214, 12.4, .009],
      [frequency + .54, .069, 11.7, .021],
      [frequency * 2.002, .116, 8.9, .014],
      [frequency * 2 - .71, .047, 7.3, .044],
      [frequency * 2.997, .073, 6.7, .026],
      [frequency * 3.004, .034, 5.6, .061],
      [frequency * 4.37, .028, .76, .004],
      [frequency * 5.74, .021, .38, .003],
      [frequency * 7.62, .014, .24, .002],
      [87.3, .071, .62, .008],
      [146.83, .028, 9.6, .15],
      [440.35, .013, 7.5, .23]
    ];
    // A short, filtered contact sound gives the fingertip a soft attack.
    const tap = context.createBufferSource();
    const buffer = context.createBuffer(1, Math.ceil(context.sampleRate * .045), context.sampleRate);
    const samples = buffer.getChannelData(0);
    for (let i = 0; i < samples.length; i++) {
      samples[i] = (Math.random() - .5) * (.24 + strength * .72) * Math.exp(-i / (.007 * context.sampleRate));
    }
    tap.buffer = buffer;
    const filter = context.createBiquadFilter();
    filter.frequency.value = 620 + 1800 * strength ** 2;
    tap.connect(filter).connect(pan);
    tap.start(now);
    for (const [pitch, level, tail, attack] of modes) {
      const gain = pitch > frequency * 4 ? level * (.42 + 1.25 * strength) : level;
      const tone = context.createOscillator();
      const envelope = context.createGain();
      tone.frequency.setValueAtTime(pitch * 1.009, now);
      tone.frequency.exponentialRampToValueAtTime(pitch, now + .038);
      envelope.gain.setValueAtTime(0, now);
      envelope.gain.linearRampToValueAtTime(gain, now + attack);
      envelope.gain.exponentialRampToValueAtTime(gain * .43, now + attack + tail * .048);
      envelope.gain.exponentialRampToValueAtTime(gain * .007, now + tail * .84);
      envelope.gain.exponentialRampToValueAtTime(.00001, now + tail);
      tone.connect(envelope).connect(pan);
      tone.start(now);
      tone.stop(now + tail + .02);
      tone.onended = () => {
        tone.disconnect();
        envelope.disconnect();
        if (pitch === frequency) pan.disconnect();
      };
    }
  }
}

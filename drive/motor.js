// Sound and tachometer use the same shift points and throttle load.
export function transmission(speed,load) {
  const shifts = [12,22,34,46,58,71];
  const gear = shifts.findIndex(v=>speed<v);
  return {gear:gear+1,rpm:850+5450*speed/shifts[gear]+640*Math.max(0,load)};
}

// Combustion pulses and filtered road noise run continuously. Only the gain
// changes on pause, so resuming cannot start a second engine.
export class Motor {
  enable() {
    if (!window.AudioContext) return;
    if (!this.ctx) {
      const ctx = this.ctx = new AudioContext();
      this.master = ctx.createGain();
      this.master.gain.value = 0;
      this.master.connect(ctx.destination);
      this.filter = ctx.createBiquadFilter();
      this.filter.frequency.value = 500;
      this.filter.connect(this.master);
      this.voices = [1,2.015,4].map((ratio,i) => {
        const osc = ctx.createOscillator(), amp = ctx.createGain();
        osc.type = i === 2 ? 'triangle' : 'sawtooth';
        amp.gain.value = [0.42,0.28,0.23][i];
        osc.connect(amp).connect(this.filter);
        osc.start();
        return {osc, ratio};
      });
      const wind = ctx.createBufferSource();
      wind.buffer = ctx.createBuffer(1,ctx.sampleRate*2,ctx.sampleRate);
      const samples = wind.buffer.getChannelData(0);
      for (let i=0;i<samples.length;i++) samples[i] = Math.random()*2-1;
      this.wind = ctx.createGain();
      wind.loop = true;
      wind.connect(this.wind).connect(this.filter);
      wind.start();
    }
    if (this.ctx.state === 'suspended') void this.ctx.resume();
  }

  // Shift up at progressively higher road speeds. Throttle opens the filter
  // even before the car gathers speed. A steady cruise still follows wheel RPM.
  update(car, active, menu=false) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    // A quiet idle leaves headroom for the rising revs on approach.
    const gain=menu && active ? (car.pedal>0?0.26:0.075) : 0.19;
    this.master.gain.setTargetAtTime(active ? gain : 0,t,0.045);
    if (!active) return;
    const load = Math.max(0,car.pedal), speed = car.speed;
    const {rpm} = transmission(speed,load);
    for (const {osc, ratio} of this.voices) osc.frequency.setTargetAtTime(rpm/60*ratio,t,0.068);
    this.filter.frequency.setTargetAtTime(290 + 15*speed + load*970,t,0.068);
    this.wind.gain.setTargetAtTime((speed/65)**2 + car.impact*2,t,0.04);
  }
}

// Rolling three-second diagnostics. Durations overlap: inference includes async
// waits/GPU work; draw measures JS submission, not completed GPU rendering.
export class PerformanceMonitor {
  constructor(clock = () => performance.now()) {
    this.clock = clock;
    this.samples = new Map();
  }

  record(name, duration = 0) {
    const now = this.clock();
    const values = this.samples.get(name) || [];
    values.push({ time: now, duration });
    while (values.length && values[0].time < now - 3000) values.shift();
    this.samples.set(name, values);
  }

  reset() { this.samples.clear(); }

  snapshot() {
    const now = this.clock();
    const result = {};
    for (const [name, samples] of this.samples) {
      const recent = samples.filter(sample => sample.time >= now - 3000);
      const sorted = recent.map(sample => sample.duration).sort((a, b) => a - b);
      const span = recent.length > 1 ? now - recent[0].time : 0;
      result[name] = {
        count: recent.length,
        rate: span > 0 ? (recent.length - 1) * 1000 / span : null,
        p95: sorted.length ? sorted[Math.ceil(sorted.length * 0.95) - 1] : null,
        total: recent.reduce((sum, sample) => sum + sample.duration, 0)
      };
    }
    return result;
  }
}

export const performanceMonitor = new PerformanceMonitor();

export function formatPerformance(stats, model, longTasksSupported) {
  const ms = name => stats[name]?.p95 == null ? '—' : `${stats[name].p95.toFixed(1)} ms`;
  const hz = name => stats[name]?.rate == null ? '—' : `${stats[name].rate.toFixed(1)}`;
  const enough = (stats.frame?.count || 0) >= 30 && (stats.inference?.count || 0) >= 10;
  const issues = [];
  if (enough) {
    if ((stats.inference.rate || 0) < 25) issues.push('Pose rate below 25 Hz: model / camera / scheduling');
    if (stats.inference.p95 > 33.3) issues.push('Model slower than 30 Hz budget');
    if ((stats.draw?.p95 || 0) > 16.7) issues.push('Drawing JS exceeds 60 FPS budget');
    if ((stats.physics?.p95 || 0) + (stats.gestures?.p95 || 0) > 8) issues.push('Game/gesture calculations are costly');
    if ((stats.frame?.rate || 0) < 50 || (stats.frame?.p95 || 0) > 25) issues.push('Display frames are delayed');
    if (stats.longTask?.count) issues.push('Main thread has long tasks');
  }
  const status = !enough ? 'Warming up / waiting for camera'
    : issues.length ? 'CHECK: ' + issues.join('; ') : 'OK for 60 FPS display / 30 Hz pose targets';
  return `Performance · ${model.replace('SINGLEPOSE_', '')}\n${status}\nDisplay FPS   ${hz('frame')}\nPose Hz       ${hz('inference')}\nFrame gap p95 ${ms('frame')}\nModel p95     ${ms('inference')}\nGestures p95  ${ms('gestures')}\nGame CPU p95  ${ms('physics')}\nDraw JS p95   ${ms('draw')}\nLong tasks    ${longTasksSupported ? (stats.longTask?.count || 0) + ' / 3 s' : 'unsupported'}\nRolling 3 s · targets are heuristics\nModel = wall time; Draw JS excludes GPU completion.\nLow FPS with low CPU times: inspect GPU / browser / camera.`;
}

export function installPerformanceDiagnostics(panel, getModel) {
  const readout = document.createElement('pre');
  readout.className = 'debug-tools__readout';
  panel.append(readout);
  let previous = null;
  const frame = now => {
    if (!document.hidden) {
      if (previous !== null) performanceMonitor.record('frame', now - previous);
      previous = now;
    } else previous = null;
    requestAnimationFrame(frame);
  };
  document.addEventListener('visibilitychange', () => {
    previous = null;
    performanceMonitor.reset();
  });
  requestAnimationFrame(frame);
  let supported = false;
  if (typeof PerformanceObserver !== 'undefined' && PerformanceObserver.supportedEntryTypes?.includes('longtask')) {
    try {
      new PerformanceObserver(list => {
        if (!document.hidden) for (const entry of list.getEntries()) performanceMonitor.record('longTask', entry.duration);
      }).observe({ type: 'longtask' });
      supported = true;
    } catch { /* Optional API; unavailable browsers still show stage timings. */ }
  }
  const render = () => {
    if (!panel.hidden) readout.textContent = formatPerformance(performanceMonitor.snapshot(), getModel(), supported);
  };
  render();
  setInterval(render, 500);
}

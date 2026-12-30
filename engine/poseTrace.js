// Retain only pose data in tab memory. Trim on export too, since inference
// may have stopped while the page was hidden or the camera was unavailable.
export function createPoseTrace(game, metadata) {
  const frames = [];
  function trim(now) {
    while (frames.length && frames[0].time < now - 60000) frames.shift();
  }

  function record(frame) {
    trim(frame.time);
    return frames.push(frame);
  }

  // Keep original image coordinates and confidence alongside the actual decision.
  function download(now) {
    trim(now);
    const data = JSON.stringify({
      ...metadata, exportedAtMs: now, timeUnit: 'ms since page time origin',
      points: ['name', 'videoX', 'videoY', 'confidence'],
      coordinates: 'unmirrored video pixels, origin top left',
      frames
    });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([data], { type: 'application/json' }));
    link.download = game + '-debug-' + Date.now() + '.json';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 10000);
  }
  return { record, download };
}

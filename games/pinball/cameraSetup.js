import { attachCamera, getCameraStream, releaseCameraStream } from '../../engine/camera.js';
import { createMoveNetDetector, estimatePose, loadPoseLibrary } from '../../engine/pose.js';
import { readBody } from './gestures.js';
import { PoseContinuity } from './poseContinuity.js';

// Keep one video and inference loop across framing, gameplay, and results.
export function setupCamera({ preview, modelType, onSample, onLoading, onError }) {
  let stream;
  let detector;
  let session = 0;

  // Points outside the visible crop of the fullscreen feed cannot guide the player.
  function visibleBody(pose, time, continuity) {
    const scale = Math.max(preview.clientWidth / preview.videoWidth, preview.clientHeight / preview.videoHeight);
    const insetX = (preview.videoWidth - preview.clientWidth / scale) / 2;
    const insetY = (preview.videoHeight - preview.clientHeight / scale) / 2;
    const sample = continuity.sample(pose, time, {
      left: insetX, right: preview.videoWidth - insetX,
      top: insetY, bottom: preview.videoHeight - insetY, width: preview.videoWidth
    });
    return { ...readBody(sample), diagnostics: sample.diagnostics, rawPoints: pose?.keypoints ?? [] };
  }

  // Guard asynchronous startup and inference when a page leaves or is restored from history.
  async function start() {
    const current = ++session;
    onLoading('Starting camera…');
    try {
      if (!navigator.mediaDevices?.getUserMedia) throw new Error('Camera unavailable. Open this page in an HTTPS browser.');
      const next = await getCameraStream();
      if (current !== session) {
        await releaseCameraStream(next);
        return;
      }
      stream = next;
      await attachCamera(preview, stream);
      if (current !== session) return;
      onLoading('Loading motion tracking…');
      if (!detector) {
        const library = await loadPoseLibrary();
        detector = await createMoveNetDetector(library, {
          modelType: library.movenet.modelType[modelType],
          enableSmoothing: true
        });
      }
      detector.reset?.();
      let previousFrame = -1;
      const continuity = new PoseContinuity();
      while (session === current) {
        await new Promise(requestAnimationFrame);
        if (session !== current) return;
        if (preview.readyState < 2 || preview.currentTime === previousFrame) continue;
        previousFrame = preview.currentTime;
        const time = performance.now();
        const pose = await estimatePose(detector, preview, { flipHorizontal: false, timestamp: previousFrame * 1000 });
        if (session === current) onSample(visibleBody(pose, time, continuity), time);
      }
    } catch (error) {
      if (session !== current) return;
      await stop();
      onError(error.name === 'NotAllowedError'
        ? 'Allow camera access in your browser, then reload.'
        : error.message || 'Could not start the camera.');
    }
  }

  async function stop() {
    session += 1;
    const previous = stream;
    stream = undefined;
    preview.srcObject = null;
    onSample(readBody(null), performance.now());
    await releaseCameraStream(previous);
  }

  window.addEventListener('pagehide', () => { void stop(); });
  window.addEventListener('pageshow', event => { if (event.persisted) void start(); });
  void start();
}

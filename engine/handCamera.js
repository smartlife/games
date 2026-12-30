import { attachCamera, getCameraStream, releaseCameraStream } from './camera.js';

const runtime = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.22-rc.20250304';
const model = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

// Keep inference on the original camera frame. Video mode reuses the previous
// palm regions between frames and runs the palm detector again on loss.
async function loadHands(thresholds) {
  const { FilesetResolver, HandLandmarker } = await import(runtime + '/vision_bundle.mjs');
  const vision = await FilesetResolver.forVisionTasks(runtime + '/wasm');
  return HandLandmarker.createFromOptions(vision, {
    baseOptions: { modelAssetPath: model },
    runningMode: 'VIDEO',
    numHands: 2,
    ...thresholds
  });
}

// Each session owns its detector and stream, including during asynchronous
// startup. Discard late results after navigation or a camera retry.
export function setupHandCamera({ preview, thresholds, onSample, onLoading, onError }) {
  let session = 0;
  let stream;
  let detector;

  function stop() {
    session++;
    detector?.close();
    detector = undefined;
    preview.srcObject = null;
    void releaseCameraStream(stream);
    stream = undefined;
  }

  async function start() {
    const current = ++session;
    onLoading('Starting camera…');
    let stage = 'camera';
    try {
      const camera = await getCameraStream();
      if (session !== current) return releaseCameraStream(camera);
      stream = camera;
      await attachCamera(preview, camera);
      if (session !== current) return;
      stage = 'hand tracking';
      onLoading('Loading fingertip tracking…');
      const hands = await loadHands(thresholds);
      if (session !== current) return hands.close();
      detector = hands;
      let lastFrame = -1;
      while (session === current) {
        await new Promise(requestAnimationFrame);
        if (session !== current || preview.readyState < 2 || preview.currentTime === lastFrame) continue;
        lastFrame = preview.currentTime;
        const result = hands.detectForVideo(preview, performance.now());
        onSample(result, performance.now());
      }
    } catch (error) {
      if (session !== current) return;
      stop();
      onError(error.name === 'NotAllowedError' ? 'Allow camera access, then retry.'
        : 'Could not start ' + stage + '. Check your connection and retry.');
    }
  }

  window.addEventListener('pagehide', stop);
  window.addEventListener('pageshow', event => { if (event.persisted) void start(); });
  void start();
  return { retry: start };
}

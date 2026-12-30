import { attachCamera, getCameraStream, releaseCameraStream } from './camera.js';
import { createMoveNetDetector, estimatePose } from './pose.js';

// Keep one video and inference loop across framing, gameplay, and results.
export function setupCamera({
  preview, readBody, fullFrame = false, onSample, onLoading, onError, initialModelType, onModelChanged
}) {
  let stream;
  let detector;
  let modelType = initialModelType;
  const models = new Map();
  let session = 0;
  let libraryRequest;
  const packages = [
    '@tensorflow/tfjs-core@4.22.0',
    '@tensorflow/tfjs-converter@4.22.0',
    '@tensorflow/tfjs-backend-webgl@4.22.0',
    '@tensorflow-models/pose-detection@2.1.3'
  ];

  // Load the browser pose runtime in dependency order.
  function loadPoseLibrary() {
    if (!libraryRequest) {
      libraryRequest = (async () => {
        for (const name of packages) {
          if (document.querySelector(`script[data-package="${name}"]`)) continue;
          await new Promise((resolve, reject) => {
            const script = document.createElement('script');
            script.dataset.package = name;
            script.src = `https://cdn.jsdelivr.net/npm/${name}`;
            script.onload = resolve;
            script.onerror = () => {
              script.remove();
              reject(new Error('Could not download MoveNet.'));
            };
            document.head.append(script);
          });
        }
        await window.tf.ready();
        return window.poseDetection;
      })().catch(error => {
        libraryRequest = undefined;
        throw error;
      });
    }
    return libraryRequest;
  }

  // Keep a loaded model ready for repeat switches; a failed download can be retried.
  function loadModel(type) {
    if (!models.has(type)) {
      models.set(type, loadPoseLibrary().then(library => createMoveNetDetector(library, type
        ? { modelType: library.movenet.modelType[type] }
        : undefined)).catch(error => {
        models.delete(type);
        throw error;
      }));
    }
    return models.get(type);
  }

  // The current model keeps producing samples while the requested one loads.
  async function switchModel(type) {
    if (type === modelType) return;
    if (detector) {
      const current = session;
      const next = await loadModel(type);
      if (current !== session) throw new Error('Camera changed while loading the model.');
      detector = next;
    }
    modelType = type;
  }

  // Most games require visible landmarks. Fox can opt into the uncropped camera.
  function visibleBody(pose) {
    if (fullFrame) return readBody(pose);
    const scale = Math.max(preview.clientWidth / preview.videoWidth, preview.clientHeight / preview.videoHeight);
    const insetX = (preview.videoWidth - preview.clientWidth / scale) / 2;
    const insetY = (preview.videoHeight - preview.clientHeight / scale) / 2;
    const visible = pose?.keypoints?.filter(point =>
      point.x >= insetX && point.x <= preview.videoWidth - insetX &&
      point.y >= insetY && point.y <= preview.videoHeight - insetY);
    return readBody({ keypoints: visible });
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
      const initialDetector = await loadModel(modelType);
      if (current !== session) return;
      detector = initialDetector;
      let frameDetector;
      let previousFrame = -1;
      while (session === current) {
        await new Promise(requestAnimationFrame);
        if (session !== current) return;
        if (preview.readyState < 2 || preview.currentTime === previousFrame) continue;
        previousFrame = preview.currentTime;
        if (frameDetector !== detector) {
          if (frameDetector) onModelChanged?.();
          frameDetector = detector;
          frameDetector.reset?.();
        }
        let pose;
        try {
          pose = await estimatePose(frameDetector, preview, { flipHorizontal: false });
        } catch (error) {
          if (current !== session || frameDetector !== detector) continue;
          throw error;
        }
        if (session === current && frameDetector === detector) {
          // Diagnostics may need rejected points as well as the cropped control sample.
          onSample(visibleBody(pose), performance.now(), pose?.keypoints);
        }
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
    detector = undefined;
    preview.srcObject = null;
    onSample(readBody(null), performance.now());
    await releaseCameraStream(previous);
  }

  let closed = false;
  window.addEventListener('pagehide', () => { void stop(); });
  window.addEventListener('pageshow', event => { if (event.persisted && !closed) void start(); });
  void start();
  return { retry: start, switchModel, stop() {
    closed = true;
    return stop();
  } };
}

import { createMoveNetDetector, estimatePose, loadPoseLibrary } from '../../../engine/pose.js';

const visionPackage = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.32';
const liteModel = 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task';
const wrists = [[15, 'left_wrist'], [16, 'right_wrist']];

const preferenceKey = 'fruit-slice:detector';
const models = new Map([
  ['mediapipe', 'MediaPipe Pose Landmarker Lite'],
  ['movenet', 'MoveNet Lightning'],
  ['thunder', 'MoveNet Thunder'],
]);

// Explicit detector links override this visit only. Older movenet links still
// select Lightning. Private browsing can deny even reading localStorage.
export function selectedModel(search = globalThis.location?.search, host = globalThis) {
  const requested = new URLSearchParams(search).get('detector');
  if (models.has(requested)) return requested;
  try {
    const saved = host.localStorage.getItem(preferenceKey);
    if (models.has(saved)) return saved;
  } catch { /* Use the default when preferences cannot be read. */ }
  return 'mediapipe';
}

// Keep a URL fallback for browsers with unavailable or full storage.
export function modelURL(value, host = window) {
  const url = new URL(host.location.href);
  if (!models.has(value)) return url;
  try {
    host.localStorage.setItem(preferenceKey, value);
    url.searchParams.delete('detector');
  } catch {
    url.searchParams.set('detector', value);
  }
  return url;
}

export const poseDetector = selectedModel();
export const modelName = models.get(poseDetector);

// Reload to release the previous model and reuse the normal startup flow.
export function initModelPicker(select) {
  for (const [value, label] of models) select.add(new Option(label, value));
  select.value = poseDetector;
  select.onchange = () => {
    const url = modelURL(select.value);
    if (url.href === location.href) location.reload();
    else location.assign(url);
  };
}

// Load only the selected runtime and expose wrist coordinates in video pixels.
// MediaPipe visibility supplies the confidence used by the existing slice logic.
export async function createPoseDetector() {
  if (poseDetector !== 'mediapipe') {
    const api = await loadPoseLibrary();
    const variants = api.movenet.modelType;
    const modelType = poseDetector === 'thunder'
      ? variants.SINGLEPOSE_THUNDER : variants.SINGLEPOSE_LIGHTNING;
    const detector = await createMoveNetDetector(api, { modelType });
    return {
      estimate(video) {
        return estimatePose(detector, video, { flipHorizontal: true });
      }
    };
  }

  const { FilesetResolver, PoseLandmarker } = await import(visionPackage + '/vision_bundle.mjs');
  const wasm = await FilesetResolver.forVisionTasks(visionPackage + '/wasm');
  const detector = await PoseLandmarker.createFromOptions(wasm, {
    baseOptions: { modelAssetPath: liteModel },
    runningMode: 'VIDEO',
    numPoses: 1
  });
  return {
    estimate(video) {
      // Each screen has its own video element. Use the page clock so the
      // shared MediaPipe detector sees increasing timestamps across screens.
      const landmarks = detector.detectForVideo(video, performance.now()).landmarks[0];
      if (!landmarks) return null;
      return {
        // Preserve all native landmarks for diagnostics before wrist filtering.
        rawKeypoints: landmarks,
        keypoints: wrists.map(([index, name]) => ({
          name,
          x: landmarks[index].x * video.videoWidth,
          y: landmarks[index].y * video.videoHeight,
          score: landmarks[index].visibility
        }))
      };
    }
  };
}

// Accept the browser library supplied by the game so loading and model selection remain configurable.
export function createMoveNetDetector(library, options) {
  return library.createDetector(library.SupportedModels.MoveNet, options);
}

// Each game picks a coordinate convention to match its existing video and overlay.
export async function estimatePose(detector, video, { flipHorizontal, timestamp } = {}) {
  const poses = await detector.estimatePoses(video, { flipHorizontal }, timestamp);
  return poses[0] || null;
}
const packages = [
  '@tensorflow/tfjs-core@4.22.0',
  '@tensorflow/tfjs-converter@4.22.0',
  '@tensorflow/tfjs-backend-webgl@4.22.0',
  '@tensorflow-models/pose-detection@2.1.3'
];
let libraryRequest;

// Load browser dependencies in order and allow a later request to retry a failed download.
export function loadPoseLibrary() {
  libraryRequest ??= (async () => {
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
  return libraryRequest;
}

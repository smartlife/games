/**
 * Shared pose-overlay helpers keep calibration previews consistent: the video
 * feed is mirrored to match PoseProcessor's mirrored keypoints so left/right
 * movement reads naturally for players across screens.
 */
export function createPoseOverlayElements({
  videoClassName = '',
  canvasClassName = '',
  mirrorVideo = true
} = {}) {
  const video = document.createElement('video');
  video.className = videoClassName;
  video.playsInline = true;
  video.autoplay = true;
  video.muted = true;
  if (mirrorVideo) {
    video.classList.add('pose-overlay__video--mirrored');
  }

  const canvas = document.createElement('canvas');
  canvas.className = canvasClassName;

  return { video, canvas };
}

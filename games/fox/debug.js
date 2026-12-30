import { createPoseTrace } from '../../engine/poseTrace.js';

// Preserve the Fox viewer format when exporting shared pose traces.
export function createTrace() {
  return createPoseTrace('fox', {
    format: 'fox-pose-v1', tracking: 'full-frame-torso',
    lanes: ['upper left', 'lower left', 'upper right', 'lower right'],
    rowThresholds: { upBelowY: 399, downAboveY: 423 }
  });
}

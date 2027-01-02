// Enable pose-processor logging for inspecting gesture calculations in the console.
export const DEBUG = false;
// Use synthetic pose data instead of the live webcam feed for offline validation.
export const USE_STUB = false;
// Minimum confidence score required before a detected keypoint influences controls.
export const MIN_KP_SCORE = 0.4;
// Minimum hand speed in video heights per second.
export const ACTIVE_SPEED_FRACTION = 0.015;
// Accepted up/turn/down/return cycles; distances are in torso lengths, times in seconds.
export const KNEE_CYCLES = Object.freeze({
  "window": 0.05,
  "speedThreshold": 0.6,
  "minAmplitude": 0.14,
  "minPeriod": 0.2,
  "maxPeriod": 2,
  "maxGap": 0.15,
  "score": 0.4,
  "halfPhaseTolerance": 0.3,
  "stopSpeedFraction": 0.45,
  "stopDurationFraction": 0.1,
  "maxShapeError": 0.55,
  "minCoverage": 0.8,
  "dwellFrameTolerance": 0.5,
  "minMovingTime": 0.05,
  "directionMode": "fast-first",
  "oppositeUpCompletion": true,
  "slowWindow": 0.15,
  "maxTopHoldRatio": 3
});
// Sum square-power pulses, average for 0.5 s, then cap. Keep the October 27 calibration.
export const KNEE_THROTTLE = Object.freeze({
  maxInterpolationGap: 0.5,
  powerExponent: 2,
  powerMeanWindow: 0.5,
  torsoLengthenTau: 0.5,
  torsoShortenTau: 2,
  powerMultiplier: 1.56,
  fullPower: 7.749124912504017
});
export const KNEE_DIRECTION_DEBUG_LOG = false;
export const KNEE_DIRECTION_DEBUG_SIDE = 'left';
// Horizontal reach in video heights that counts as full braking.
export const BRAKE_FULL_PROJECTION_OFFSET = 0.3;
// Increase symmetric horizontal wrist separation at brake onset by 25% (1.2 to 1.5 reference widths).
export const BRAKE_ONSET_SPAN_MULTIPLIER = 1.25;
// Half-life in seconds for the shoulder-width peak to approach a smaller observed width.
export const BRAKE_SHOULDER_WIDTH_HALF_LIFE = 1;
// World distances and body dimensions are meters; time is seconds.
export const CAR_LENGTH_METERS = 5;
// Actual visible vertical span. Rendering uses canvas height / VIEW_HEIGHT_METERS
// pixels per meter; no additional gameplay zoom or reference screen height.
export const VIEW_HEIGHT_METERS = 80;

// Gesture gate thresholds shown on the camera setup screen.
// Minimum steering value the tutorial requires to confirm a lean.
export const TUTORIAL_STEER_THRESHOLD = 0.25;
// Accelerator intensity required in the tutorial to accept a running gesture.
export const TUTORIAL_ACCEL_THRESHOLD = 0.18;
// Negative applied indicator required for the deceleration demonstration.
export const TUTORIAL_DECEL_THRESHOLD = 0.18;
// Brake bar intensity the tutorial demands for the wide-arm brake demo.
export const TUTORIAL_BRAKE_THRESHOLD = 0.25;

// Level completion gestures: wait for a one second cooldown, require a strong brake
// to acknowledge the level end, then a light run to continue.
// Cooldown period after finishing an attempt before completion gestures count.
export const LEVEL_COMPLETE_MIN_DELAY = 1;
// Brake engagement required to acknowledge the end-of-level prompt.
export const LEVEL_COMPLETE_BRAKE_THRESHOLD = 0.60;
// Running intensity needed after braking to continue to the next level or restart after the final level.
export const LEVEL_COMPLETE_RUN_THRESHOLD = 0.15;

// Keep all screen overlays aligned with the camera feed.
// Fallback aspect ratio for synthetic input; live overlays use the source ratio.
export const CAMERA_ASPECT_RATIO = 4 / 3;
// Relative radius of the rendered keypoint dots on the pose overlay.
export const KEYPOINT_RADIUS_FRACTION = 0.012;
// Offset applied to keypoint labels so text does not overlap the dots.
export const KEYPOINT_LABEL_OFFSET = 0.02;

export function debug(...args) {
  if (DEBUG) {
    console.log('[PoseProcessor]', ...args);
  }
}


// The same dimensions drive sprite rendering and the oriented body collider.
export function carSizeMetersFromSprite(width, height) {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width <= 0 || height <= 0) {
    throw new Error('Invalid car sprite dimensions.');
  }
  return { width: CAR_LENGTH_METERS * width / height, height: CAR_LENGTH_METERS };
}

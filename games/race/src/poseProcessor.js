import { attachCamera, getCameraStream } from '../../../engine/camera.js';
import { createMoveNetDetector, estimatePose } from '../../../engine/pose.js';
import { performanceMonitor } from './performanceMonitor.js';
import { CONTROL_KEYPOINT_NAMES, drawControlPoints } from './cameraFeedback.js';
import DrivingInstrument from './drivingInstrument.js';
import { lineTilt, wheelInput, SteeringSlew } from '../../../engine/steering.js';
import { KneeThrottle } from './kneeThrottle.js';
import { PedalArbitration } from './pedalArbitration.js';
import { ShoulderWidthReference } from './shoulderWidthReference.js';
import { kneeRecorder } from './kneeRecorder.js';
import {
  DEBUG,
  USE_STUB,
  MIN_KP_SCORE,
  ACTIVE_SPEED_FRACTION,
  CAMERA_ASPECT_RATIO,
  KNEE_DIRECTION_DEBUG_LOG,
  KNEE_DIRECTION_DEBUG_SIDE,
  BRAKE_FULL_PROJECTION_OFFSET,
  BRAKE_ONSET_SPAN_MULTIPLIER,
  debug
} from './config.js';

const CONTROL_KEYPOINTS = new Set(CONTROL_KEYPOINT_NAMES);

export default class PoseProcessor {
  static modelType = 'SINGLEPOSE_THUNDER';
  static models = new Map();
  static modelChange = null;

  // Keep at most two models for instant repeat comparisons and safe in-flight inference.
  static async switchModel(modelType) {
    if (!['SINGLEPOSE_LIGHTNING', 'SINGLEPOSE_THUNDER'].includes(modelType)) {
      throw new Error('Unsupported pose model');
    }
    if (this.modelChange) throw new Error('A pose model is already loading');
    this.modelChange = (async () => {
      const lib = await this.ensurePoseDetectionLoaded();
      await window.tf.ready();
      let detector = this.models.get(modelType);
      if (!detector) {
        detector = await createMoveNetDetector(lib, {
          modelType: lib.movenet.modelType[modelType], enableSmoothing: true
        });
        this.models.set(modelType, detector);
      }
      detector.reset?.();
      this.detector = detector;
      this.modelType = modelType;
      performanceMonitor.reset();
    })();
    try { await this.modelChange; }
    finally { this.modelChange = null; }
  }

  static stream = null;
  static detector = null;
  static poseDetectionPromise = null;
  static TFJS_CORE_URL = 'https://cdn.jsdelivr.net/npm/@tensorflow/tfjs-core';
  static TFJS_CONVERTER_URL = 'https://cdn.jsdelivr.net/npm/@tensorflow/tfjs-converter';
  static TFJS_WEBGL_URL = 'https://cdn.jsdelivr.net/npm/@tensorflow/tfjs-backend-webgl';
  static POSE_URL = 'https://cdn.jsdelivr.net/npm/@tensorflow-models/pose-detection';

  constructor(videoElement, canvasElement, { indicatorCanvas = null } = {}) {
    this.video = videoElement;
    this.canvas = canvasElement;
    this.ctx = this.canvas.getContext('2d');
    this.indicatorCanvas = indicatorCanvas;
    this.instrument = new DrivingInstrument();
    if (indicatorCanvas) {
      this.drawControlInstrument({});
      this.indicatorResizeObserver = new ResizeObserver(() =>
        this.drawControlInstrument(this.lastHands?.metrics || {}));
      this.indicatorResizeObserver.observe(indicatorCanvas);
    }
    this.detector = null;
    this.prevLeft = null;
    this.prevRight = null;
    this.steeringFilter = new SteeringSlew();
    this.kneeThrottle = new KneeThrottle();
    this.pedalArbitration = new PedalArbitration();
    this.brakeShoulderWidth = new ShoulderWidthReference();
    this.lastBodyLeverLength = null;
    this.lastPoseSampleTime = null;
    this.lastHands = null;
    this.kneeDiagnostics = { left: null, right: null };
  }

  normalize2D(vector) {
    const magnitude = Math.hypot(vector.x, vector.y);
    if (magnitude <= Number.EPSILON) return null;
    return { x: vector.x / magnitude, y: vector.y / magnitude };
  }

  // Log the actual live target/pedal rather than the removed absolute-speed filter.
  logKneeDirectionalDebug(side, sample) {
    if (!KNEE_DIRECTION_DEBUG_LOG || side !== KNEE_DIRECTION_DEBUG_SIDE || !sample) return;
    console.log(`[KneeThrottle:${side}] velocity=${sample.velocity.toFixed(4)} target=${sample.target.toFixed(4)} pedal=${sample.pedal.toFixed(4)} reason=${sample.reason}`);
  }

  // Mirror x-coordinates to match the flipped video feed while keeping canvas text upright.
  mirrorX(x) {
    return this.canvas.width - x;
  }

  /**
   * Ensures the preloaded pose-detection bundle is available. If the globals
   * are missing (e.g. a CDN hiccup during HTML parsing) we mirror the
   * example_code loader by dynamically injecting the TFJS core + converter +
   * webgl backend chain followed by pose-detection using the package
   * entrypoints (instead of dist UMD filenames). This keeps the camera setup
   * screen usable even when the initial script tags fail to resolve, and the
   * expected loading contract remains documented inline.
   */
  static async ensurePoseDetectionLoaded() {
    if (PoseProcessor.poseDetectionPromise) return PoseProcessor.poseDetectionPromise;

    PoseProcessor.poseDetectionPromise = (async () => {
      const loadScript = (src, label) => new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = src;
        script.async = false;
        script.onload = () => resolve();
        script.onerror = () => reject(new Error(`${label} failed to load (${src})`));
        document.head.appendChild(script);
      });

      if (!window.poseDetection || !window.tf) {
        try {
          // Mirror the package entrypoints we preload in index.html (matching
          // example_code) so the pose stack comes up consistently even when
          // the initial script tags fail to resolve during HTML parsing.
          await loadScript(PoseProcessor.TFJS_CORE_URL, 'TFJS core');
          await loadScript(PoseProcessor.TFJS_CONVERTER_URL, 'TFJS converter');
          await loadScript(PoseProcessor.TFJS_WEBGL_URL, 'TFJS webgl backend');
          await loadScript(PoseProcessor.POSE_URL, 'Pose lib');
        } catch (err) {
          console.error('Pose detection scripts are missing. Ensure index.html preloads the TFJS and pose-detection bundles.', err);
          return null;
        }
      }

      if (window.tf.ready) {
        if (window.tf.setBackend) {
          await window.tf.setBackend('webgl');
        }
        await window.tf.ready();
      }

      return window.poseDetection;
    })();

    return PoseProcessor.poseDetectionPromise;
  }

  /**
   * Draws only the control-relevant keypoints without text labels so the camera
   * setup screen stays uncluttered while still mirroring the movement that
   * drives steering, braking, and acceleration.
   */
  drawKeypoints(pose, scaleX, scaleY) {
    drawControlPoints(this.canvas, this.collectRelevantKeypoints(pose, scaleX, scaleY));
  }

  getScaledKeypoint(pose, name, scaleX, scaleY) {
    const kp = pose?.keypoints?.find(p => p.name === name);
    if (!kp || !(kp.score >= MIN_KP_SCORE)) return null;
    return { x: this.mirrorX(kp.x * scaleX), y: kp.y * scaleY, name };
  }

  drawGameplayGuides(pose, scaleX, scaleY, cached = null) {
    if (!pose) return;
    // The game only reacts to a handful of landmarks: shoulder/hip anchors,
    // wrists for steering and braking, and knees for acceleration. Keeping
    // these guides visible clarifies the control scheme while the rest of the
    // keypoints remain lightly labeled for debugging.
    const useCached = name => cached?.[name] || this.getScaledKeypoint(pose, name, scaleX, scaleY);
    const leftShoulder = useCached('left_shoulder');
    const rightShoulder = useCached('right_shoulder');
    const leftHip = useCached('left_hip');
    const rightHip = useCached('right_hip');
    const leftWrist = useCached('left_wrist');
    const rightWrist = useCached('right_wrist');
    const leftKnee = useCached('left_knee');
    const rightKnee = useCached('right_knee');

    const shoulderColor = 'rgba(255, 69, 69, 0.9)';
    const shoulderStroke = 'rgba(120, 0, 0, 0.6)';
    const shoulderRadius = this.canvas.height * 0.02;
    if (leftShoulder && rightShoulder) {
      this.ctx.strokeStyle = 'rgba(255, 69, 69, 0.65)';
      this.ctx.lineWidth = shoulderRadius * 2.3;
      this.ctx.lineCap = 'round';
      this.ctx.beginPath();
      this.ctx.moveTo(leftShoulder.x, leftShoulder.y);
      this.ctx.lineTo(rightShoulder.x, rightShoulder.y);
      this.ctx.stroke();
    }

    const accentPoints = [leftShoulder, rightShoulder, leftWrist, rightWrist];
    accentPoints.forEach(point => {
      if (!point) return;
      this.ctx.fillStyle = shoulderColor;
      this.ctx.strokeStyle = shoulderStroke;
      this.ctx.lineWidth = shoulderRadius * 0.5;
      this.ctx.beginPath();
      this.ctx.arc(point.x, point.y, shoulderRadius, 0, Math.PI * 2);
      this.ctx.fill();
      this.ctx.stroke();
    });

    // Knees get oversized gray squares with a dark outline to echo engine cylinders.
    const kneeSize = this.canvas.height * 0.05;
    const halfKnee = kneeSize / 2;
    const kneePoints = [leftKnee, rightKnee];
    kneePoints.forEach(point => {
      if (!point) return;
      this.ctx.fillStyle = 'rgba(180, 180, 180, 0.95)';
      this.ctx.strokeStyle = 'black';
      this.ctx.lineWidth = kneeSize * 0.15;
      this.ctx.beginPath();
      this.ctx.rect(point.x - halfKnee, point.y - halfKnee, kneeSize, kneeSize);
      this.ctx.fill();
      this.ctx.stroke();
    });

    if (leftHip && rightHip) {
      const hipColor = 'rgba(255, 255, 255, 0.95)';
      const hipStroke = 'rgba(0, 0, 0, 0.45)';
      const hipRadius = this.canvas.height * 0.018;
      this.ctx.strokeStyle = hipColor;
      this.ctx.lineWidth = hipRadius * 1.8;
      this.ctx.lineCap = 'round';
      this.ctx.beginPath();
      this.ctx.moveTo(leftHip.x, leftHip.y);
      this.ctx.lineTo(rightHip.x, rightHip.y);
      this.ctx.stroke();

      [leftHip, rightHip].forEach(point => {
        this.ctx.fillStyle = hipColor;
        this.ctx.strokeStyle = hipStroke;
        this.ctx.lineWidth = hipRadius * 0.6;
        this.ctx.beginPath();
        this.ctx.arc(point.x, point.y, hipRadius, 0, Math.PI * 2);
        this.ctx.fill();
        this.ctx.stroke();
      });

      const hipMid = { x: (leftHip.x + rightHip.x) / 2, y: (leftHip.y + rightHip.y) / 2 };
      const midRadius = hipRadius * 0.9;
      this.ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
      this.ctx.strokeStyle = 'rgba(0, 0, 0, 0.45)';
      this.ctx.lineWidth = hipRadius * 0.5;
      this.ctx.beginPath();
      this.ctx.arc(hipMid.x, hipMid.y, midRadius, 0, Math.PI * 2);
      this.ctx.fill();
      this.ctx.stroke();
    }
  }

  /**
   * Initializes the webcam and pose detector.
   * If a callback is provided it is called once the webcam
   * stream is active but before the pose model finishes loading.
   * This allows callers to show a loading state while the
   * MoveNet model downloads.
   */
  async init(onVideoReady = null, onStatus = null) {
    const reportStatus = (message, isError = false) => {
      if (onStatus) onStatus(message, isError);
    };

    reportStatus('Starting camera...');
    if (USE_STUB) {
      this.fakeT = 0;
      this.canvas.height = this.video.videoHeight || this.canvas.clientHeight;
      this.canvas.width = this.canvas.height * CAMERA_ASPECT_RATIO;
      if (onVideoReady) onVideoReady();
      debug('PoseProcessor using stub');
      reportStatus('Pose model stub ready.');
      return true;
    } else {
      try {
        if (!PoseProcessor.stream) {
          PoseProcessor.stream = await getCameraStream();
          debug('Webcam started');
        }
      } catch (err) {
        reportStatus('Could not access camera. Check permissions and retry.', true);
        console.error('Failed to access camera:', err);
        return false;
      }

      await attachCamera(this.video, PoseProcessor.stream);

      // Match the source aspect ratio so CSS contain fits video and overlay alike;
      // stretching x separately would change gesture angles and horizontal speeds.
      this.canvas.width = this.video.videoWidth;
      this.canvas.height = this.video.videoHeight;
      if (onVideoReady) onVideoReady();
    }

    reportStatus('Loading pose model...');
    const poseDetectionLib = await PoseProcessor.ensurePoseDetectionLoaded();
    if (poseDetectionLib && window.tf) {
      try {
        if (window.tf.ready) {
          await window.tf.ready();
        }
        if (!PoseProcessor.detector) {
          await (PoseProcessor.modelChange || PoseProcessor.switchModel(PoseProcessor.modelType));
        }
        this.detector = PoseProcessor.detector;
        this.modelType = PoseProcessor.modelType;
        // Clear the loading notice so the setup overlay disappears once the model is ready.
        reportStatus('');
        return true;
      } catch (err) {
        console.error('Failed to load pose detector:', err);
        reportStatus('Pose model failed to load. Check console for details.', true);
        return false;
      }
    } else {
      console.error('Pose detection dependencies missing after load attempt.');
      reportStatus('Pose model failed to load. Check console for details.', true);
      return false;
    }
  }

  async estimate() {
    if (USE_STUB) return {};
    if (!this.detector) return null;
    // We mirror coordinates ourselves so labels remain readable; detector output stays unflipped.
    const started = performance.now();
    const pose = await estimatePose(this.detector, this.video, { flipHorizontal: false });
    performanceMonitor.record('inference', performance.now() - started);
    return pose;
  }

  drawPalms(hands) {
    if (!hands) return;
    const r = this.canvas.height * 0.03;
    ['left', 'right'].forEach(side => {
      const h = hands[side];
      if (!h) return;
      const color = 'rgba(255, 69, 69, 0.9)';
      this.ctx.fillStyle = color;
      this.ctx.strokeStyle = 'rgba(120, 0, 0, 0.6)';
      this.ctx.lineWidth = r * 0.5;
      this.ctx.beginPath();
      this.ctx.arc(h.x, h.y, r, 0, Math.PI * 2);
      this.ctx.fill();
      this.ctx.stroke();
    });
  }

  collectRelevantKeypoints(pose, scaleX, scaleY) {
    return CONTROL_KEYPOINT_NAMES.reduce((acc, name) => {
      acc[name] = this.getScaledKeypoint(pose, name, scaleX, scaleY);
      return acc;
    }, {});
  }

  deriveControlVisibility(keypoints) {
    const points = keypoints || {};
    const steeringHands = Boolean(points.left_wrist && points.right_wrist);
    const shoulders = Boolean(points.left_shoulder && points.right_shoulder);
    const wrist = Boolean(points.left_wrist || points.right_wrist);
    const knee = Boolean(points.left_knee || points.right_knee);
    return {
      allReady: CONTROL_KEYPOINT_NAMES.every(name => Boolean(points[name])),
      steeringHands,
      shoulders,
      wrist,
      knee,
      // Shoulders alone retain the mode; missing limbs disable only their inputs.
      ready: shoulders
    };
  }

  resolveBodyLeverLength(points) {
    if (points.left_shoulder && points.left_hip) {
      return Math.hypot(points.left_shoulder.x - points.left_hip.x, points.left_shoulder.y - points.left_hip.y);
    }
    if (points.right_shoulder && points.right_hip) {
      return Math.hypot(points.right_shoulder.x - points.right_hip.x, points.right_shoulder.y - points.right_hip.y);
    }
    return null;
  }

  /**
   * Decode control signals from landmarks.
   * - Steering: add wrist-line tilt to torso tilt from vertical (hip midpoint
   *   to shoulder midpoint). A single wrist uses the torso midpoint as its
   *   height reference; without hips, estimate it half a shoulder span below
   *   the shoulder midpoint. Missing inputs contribute nothing. Two shoulders
   *   alone provide neutral control. Clamp the sum to ±50° and apply the dead zone.
   * - Brakes: use wrist x only, around the shoulder x midpoint. Body scale is
   *   full 2D shoulder width, capturing increases immediately and approaching
   *   decreases with a one-second half-life. Symmetric onset is 1.5 reference
   *   widths. Average both visible wrists or use the single visible wrist.
   * - Pedal priority: ignore braking weaker than the knee peak over one second.
   *   Equal/stronger positive braking disables knee drive. Raw signals remain
   *   in kneeAcceleration/rawBrake; acceleration/brake/accelIndicator are applied.
   * - Acceleration: broad coherent knee travel relative to its own hip, in both directions.
   *   The knee-throttle module filters coordinate noise, estimates a live target,
   *   confirms brief persistence, then follows immediately with a short release.
   *   Returning a knee continues an established movement sequence; holding releases gas.
   */
  computeControlSignals(pixelPoints, dt, sampleTime = null) {
    // Convert rendering pixels to video heights; knee velocity then uses torso length.
    const height = this.canvas.height;
    const points = Object.fromEntries(Object.entries(pixelPoints).map(([name, p]) =>
      [name, p && height > 0 ? { x: p.x / height, y: p.y / height } : null]));
    // The shared indicator shows only the winning input: recent knee-pedal
    // peaks suppress weaker wrist braking; stronger/equal braking wins outright.
    const metrics = {
      steeringKnown: false,
      steeringAngle: null,
      handLineTilt: null,
      torsoTilt: null,
      steering: null,
      brake: null,
      acceleration: null,
      accelIndicator: 0
    };

    const leftWrist = points.left_wrist;
    const rightWrist = points.right_wrist;
    const leftShoulder = points.left_shoulder;
    const rightShoulder = points.right_shoulder;
    const shouldersAvailable = leftShoulder && rightShoulder;
    const shoulderMid = shouldersAvailable ? {
      x: (leftShoulder.x + rightShoulder.x) / 2,
      y: (leftShoulder.y + rightShoulder.y) / 2
    } : null;
    const hipMid = points.left_hip && points.right_hip ? {
      x: (points.left_hip.x + points.right_hip.x) / 2,
      y: (points.left_hip.y + points.right_hip.y) / 2
    } : null;
    if (shoulderMid) {
      metrics.steeringKnown = true;
      if (hipMid && hipMid.y > shoulderMid.y) {
        metrics.torsoTilt = Math.atan2(shoulderMid.x - hipMid.x, hipMid.y - shoulderMid.y);
      }
    }
    if (leftWrist && rightWrist) {
      metrics.steeringKnown = true;
      metrics.handLineTilt = lineTilt(leftWrist, rightWrist);
    } else if (shoulderMid && (leftWrist || rightWrist)) {
      const shoulderSpan = Math.hypot(rightShoulder.x - leftShoulder.x, rightShoulder.y - leftShoulder.y);
      const center = hipMid ? {
        x: (shoulderMid.x + hipMid.x) / 2,
        y: (shoulderMid.y + hipMid.y) / 2
      } : { x: shoulderMid.x, y: shoulderMid.y + shoulderSpan / 2 };
      const wrist = leftWrist || rightWrist;
      const dy = leftWrist ? center.y - wrist.y : wrist.y - center.y;
      metrics.handLineTilt = Math.atan2(dy, Math.max(Math.abs(wrist.x - center.x), Number.EPSILON));
    }
    if (metrics.steeringKnown) {
      const rawTilt = (metrics.handLineTilt ?? 0) + (metrics.torsoTilt ?? 0);
      const input = wheelInput(rawTilt);
      metrics.steeringAngle = input.angle;
      metrics.steering = input.steering;
    }

    const observedShoulderWidth = shouldersAvailable
      ? Math.hypot(rightShoulder.x - leftShoulder.x, rightShoulder.y - leftShoulder.y) : null;
    const brakeShoulderWidth = this.brakeShoulderWidth.update(observedShoulderWidth, dt, sampleTime);
    metrics.brakeShoulderWidth = brakeShoulderWidth;
    if (shoulderMid && brakeShoulderWidth !== null) {
      const span = brakeShoulderWidth;
      const shoulderMinX = shoulderMid.x - span / 2;
      const originalBuffer = span * 0.1;
      const buffer = (span / 2 + originalBuffer) * BRAKE_ONSET_SPAN_MULTIPLIER - span / 2;
      const wrists = [points.left_wrist, points.right_wrist].filter(Boolean);
      if (wrists.length > 0) {
        const overshoots = wrists.map(wrist => {
          const offsetAlongSpan = wrist.x - shoulderMinX;
          let overshoot = 0;
          if (offsetAlongSpan < 0) overshoot = -offsetAlongSpan;
          else if (offsetAlongSpan > span) overshoot = offsetAlongSpan - span;
          return Math.max(0, overshoot - buffer);
        });
        const avgOvershoot = overshoots.reduce((sum, v) => sum + v, 0) / overshoots.length;
        const fullBrakeDistance = BRAKE_FULL_PROJECTION_OFFSET;
        if (fullBrakeDistance > 0) {
          metrics.brake = Math.max(0, Math.min(1, avgOvershoot / fullBrakeDistance));
        }
      }
    }

    // Preserve the natural torso normalization and its original fallback.
    // Cache the lever in video-height units so resolution changes cannot affect it.
    const leverLength = this.resolveBodyLeverLength(points);
    if (leverLength && leverLength > 0) this.lastBodyLeverLength = leverLength;
    const kneeNormalization = this.lastBodyLeverLength || 0.5;
    const throttle = this.kneeThrottle.update(points, dt, kneeNormalization, {
      sampleTime, aspectRatio: height > 0 ? this.canvas.width / height : 0
    });
    metrics.kneeAcceleration = throttle.acceleration;
    metrics.kneePulsePower = { left: throttle.diagnostics?.left?.pedal ?? 0, right: throttle.diagnostics?.right?.pedal ?? 0 };
    this.kneeDiagnostics = throttle.diagnostics;
    for (const side of ['left', 'right']) this.logKneeDirectionalDebug(side, this.kneeDiagnostics[side]);

    metrics.rawBrake = metrics.brake;
    const pedals = this.pedalArbitration.update(metrics.kneeAcceleration, metrics.rawBrake, dt, sampleTime);
    metrics.acceleration = pedals.acceleration;
    metrics.brake = metrics.rawBrake === null ? null : pedals.brake;
    metrics.recentAccelerationPeak = pedals.recentAccelerationPeak;
    metrics.accelIndicator = pedals.accelIndicator;

    return metrics;
  }

  drawControlInstrument(metrics) {
    const state = { controlState: metrics, poseMetrics: metrics };
    const now = performance.now();
    if (this.indicatorCanvas) {
      this.instrument.drawOnOverlay(this.indicatorCanvas, state, now, false);
    } else {
      this.instrument.render(this.canvas, this.canvas.getContext('2d'), state, now, false);
    }
  }

  async update(dt, draw = true) {
    // Adopt a completed debug switch only between samples; discard motion history
    // so coordinate differences between models cannot create a false gesture.
    if (this.detector && PoseProcessor.detector && this.detector !== PoseProcessor.detector) {
      this.detector = PoseProcessor.detector;
      this.modelType = PoseProcessor.modelType;
      this.prevLeft = this.prevRight = this.lastHands = this.lastPoseSampleTime = null;
      this.lastBodyLeverLength = null;
      this.kneeDiagnostics = { left: null, right: null };
      this.steeringFilter = new SteeringSlew();
      this.kneeThrottle = new KneeThrottle();
      this.pedalArbitration = new PedalArbitration();
      this.brakeShoulderWidth = new ShoulderWidthReference();
    }
    // Timestamp the sampled video frame, rather than the surrounding render loop.
    // Repeated camera frames must not reset the motion filter at higher display FPS.
    const sampleTime = USE_STUB ? null : (Number.isFinite(this.video.currentTime)
      ? this.video.currentTime : performance.now() / 1000);
    if (sampleTime !== null) {
      if (sampleTime === this.lastPoseSampleTime && this.lastHands) {
        if (draw && this.indicatorCanvas) this.drawControlInstrument(this.lastHands.metrics);
        return this.lastHands;
      }
      dt = this.lastPoseSampleTime === null ? 0 : sampleTime - this.lastPoseSampleTime;
      this.lastPoseSampleTime = sampleTime;
    }
    let left = null;
    let right = null;
    let pose = null;
    let scaleX = 1;
    let scaleY = 1;
    let keypoints = null;
    let controlVisibility = this.deriveControlVisibility(keypoints);
    const threshold = ACTIVE_SPEED_FRACTION;
    if (USE_STUB) {
      this.fakeT += dt;
      const amp = this.canvas.height * 0.3;
      const baseY = this.canvas.height * 0.5;
      const y = baseY + Math.sin(this.fakeT * 2) * amp;
      const vy = Math.cos(this.fakeT * 2) * amp * 2;
      left = { x: this.canvas.width * 0.3, y };
      right = { x: this.canvas.width * 0.7, y };
      left.vx = 0; left.vy = vy; left.speed = Math.abs(vy);
      right.vx = 0; right.vy = vy; right.speed = Math.abs(vy);
    } else {
      pose = await this.estimate();
      if (pose) {
        scaleX = this.canvas.width / this.video.videoWidth;
        scaleY = this.canvas.height / this.video.videoHeight;
        keypoints = this.collectRelevantKeypoints(pose, scaleX, scaleY);
        const leftKP = keypoints.left_wrist;
        const rightKP = keypoints.right_wrist;
        if (leftKP) {
          left = { x: leftKP.x, y: leftKP.y };
        }
        if (rightKP) {
          right = { x: rightKP.x, y: rightKP.y };
        }
      }
    }

    controlVisibility = this.deriveControlVisibility(keypoints);

    const hands = { left: null, right: null };
    if (left) {
      const prev = this.prevLeft ? { x: this.prevLeft.x * this.canvas.height, y: this.prevLeft.y * this.canvas.height } : left;
      const v = this.prevLeft && dt > 0 ? {
        vx: (left.x / this.canvas.height - this.prevLeft.x) / dt,
        vy: (left.y / this.canvas.height - this.prevLeft.y) / dt
      } : { vx: 0, vy: 0 };
      const speed = Math.hypot(v.vx, v.vy);
      hands.left = { ...left, ...v, speed, active: speed > threshold, prevX: prev.x, prevY: prev.y };
    }
    if (right) {
      const prev = this.prevRight ? { x: this.prevRight.x * this.canvas.height, y: this.prevRight.y * this.canvas.height } : right;
      const v = this.prevRight && dt > 0 ? {
        vx: (right.x / this.canvas.height - this.prevRight.x) / dt,
        vy: (right.y / this.canvas.height - this.prevRight.y) / dt
      } : { vx: 0, vy: 0 };
      const speed = Math.hypot(v.vx, v.vy);
      hands.right = { ...right, ...v, speed, active: speed > threshold, prevX: prev.x, prevY: prev.y };
    }

    this.prevLeft = left ? { x: left.x / this.canvas.height, y: left.y / this.canvas.height } : null;
    this.prevRight = right ? { x: right.x / this.canvas.height, y: right.y / this.canvas.height } : null;

    const gestureStarted = performance.now();
    const metrics = this.computeControlSignals(keypoints || {}, dt, sampleTime);
    // Apply the same bounded wheel motion to physics, gesture gates and the HUD.
    metrics.steeringTarget = metrics.steering;
    metrics.steering = this.steeringFilter.update(metrics.steeringTarget, dt);
    performanceMonitor.record('gestures', performance.now() - gestureStarted);
    hands.controlPoints = keypoints || {};
    hands.knees = {
      left: keypoints?.left_knee || null,
      right: keypoints?.right_knee || null
    };
    // Keep diagnostic snapshots tied to this video sample, including rejected
    // detector scores, so missing landmarks can be distinguished from idle motion.
    hands.kneeDiagnostics = structuredClone(this.kneeDiagnostics);
    hands.keypointScores = Object.fromEntries(CONTROL_KEYPOINT_NAMES.map(name =>
      [name, pose?.keypoints?.find(point => point.name === name)?.score ?? null]));
    hands.poseSampleTime = sampleTime;
    hands.metrics = metrics;
    hands.sampleDtSeconds = dt;
    hands.controlVisibility = controlVisibility;

    if (draw) {
      this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
      drawControlPoints(this.canvas, keypoints, { metrics });
      this.drawControlInstrument(metrics);
    }
    if (kneeRecorder.active) kneeRecorder.capture({
      poseModel: this.modelType,
      perfMs: performance.now(),
      processorId: this.recordingId ||= `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      poseSampleTime: sampleTime, dtSeconds: dt,
      videoWidth: this.video.videoWidth, videoHeight: this.video.videoHeight,
      canvasWidth: this.canvas.width, canvasHeight: this.canvas.height,
      // Original unmirrored detector pixels, including low-confidence landmarks.
      rawKeypoints: pose?.keypoints?.filter(p => CONTROL_KEYPOINTS.has(p.name))
        .map(({ name, x, y, score }) => ({ name, x, y, score })) || [],
      controlPoints: keypoints, torsoLengthVideoHeights: this.lastBodyLeverLength,
      diagnostics: hands.kneeDiagnostics, metrics, visibility: controlVisibility
    });
    this.lastHands = hands;
    return hands;
  }

  stop() {
    this.indicatorResizeObserver?.disconnect();
    if (USE_STUB) return;
    if (this.video && this.video.srcObject) {
      this.video.pause();
      this.video.srcObject = null;
    }
  }
}

import CameraFeedback from '../cameraFeedback.js';
import DrivingInstrument from '../drivingInstrument.js';
import PoseProcessor from '../poseProcessor.js';
import { createPoseOverlayElements } from '../poseOverlay.js';
import {
  KNEE_THROTTLE,
  MIN_KP_SCORE,
  TUTORIAL_ACCEL_THRESHOLD,
  TUTORIAL_DECEL_THRESHOLD,
  TUTORIAL_BRAKE_THRESHOLD,
  TUTORIAL_STEER_THRESHOLD
} from '../config.js';

export default class CameraSetupScreen {
  // Startup displays only camera and loading status until the detector is ready.
  // Then tracked arrows guide the existing gesture gates; missing required
  // landmarks reveal a framing silhouette instead of inventing hand positions.
  constructor({ onComplete } = {}) {
    this.container = null;
    this.poseProcessor = null;
    this.lastTime = null;
    this.loopId = null;
    this.statusEl = null;
    this.onComplete = onComplete || null;
    this.progress = this.createEmptyProgress();
    this.feedback = new CameraFeedback();
    this.stepArmed = false;
    this.completed = false;
    this.visibleStepKey = null;
    this.lastLoggedHands = null;
    this.feedback = new CameraFeedback();
    this.stepArmed = false;
  }

  // Diagnostics expose both rendering coordinates and invariant control units.
  logKneeDebugFrame(hands) {
    // Log each video sample once as a serialized snapshot. Console object
    // previews lose nested values when copied and may show later mutations.
    if (hands === this.lastLoggedHands) return;
    this.lastLoggedHands = hands;
    const knees = hands?.knees || {};
    const height = this.poseProcessor?.canvas.height || 1;
    const normalized = knee => knee ? { x: knee.x / height, y: knee.y / height } : null;
    const left = knees.left ? { x: Number(knees.left.x.toFixed(1)), y: Number(knees.left.y.toFixed(1)) } : null;
    const right = knees.right ? { x: Number(knees.right.x.toFixed(1)), y: Number(knees.right.y.toFixed(1)) } : null;
    console.log('[CameraSetupScreen][Knees] ' + JSON.stringify({
      isoTime: new Date().toISOString(),
      perfMs: Number(performance.now().toFixed(1)),
      left,
      right,
      videoHeight: height,
      normalized: { left: normalized(knees.left), right: normalized(knees.right) },
      sampleDtSeconds: hands.sampleDtSeconds,
      kneeRelativeVelocities: Object.fromEntries(Object.entries(hands?.kneeDiagnostics || {})
        .map(([side, sample]) => [side, sample?.velocity ?? 0])),
      acceleration: hands.metrics?.acceleration,
      brake: hands.metrics?.brake,
      accelIndicator: hands.metrics?.accelIndicator,
      requiredAccelIndicator: TUTORIAL_ACCEL_THRESHOLD,
      poseSampleTime: hands.poseSampleTime,
      keypointScores: hands.keypointScores,
      directionalMotion: hands.kneeDiagnostics,
      controlVisibility: hands.controlVisibility,
      progress: { ...this.progress },
      blockedBy: !this.progress.left || !this.progress.right ? 'steering-incomplete'
        : !this.progress.decelerate ? 'braking-incomplete'
        : hands.metrics?.accelIndicator >= TUTORIAL_ACCEL_THRESHOLD ? null
        : hands.metrics?.acceleration >= TUTORIAL_ACCEL_THRESHOLD ? 'brake-offset'
        : 'insufficient-knee-acceleration',
      thresholds: {
        keypointScore: MIN_KP_SCORE,
        kneeThrottle: KNEE_THROTTLE
      }
    }));
  }

  createEmptyProgress() {
    return {
      left: false,
      right: false,
      decelerate: false,
      accelerate: false
    };
  }

  createLayout() {
    const wrapper = document.createElement('div');
    wrapper.className = 'camera-setup';

    const layout = document.createElement('div');
    layout.className = 'camera-setup__layout';

    const mediaContainer = document.createElement('div');
    mediaContainer.className = 'camera-setup__media';

    // Inline status text keeps users informed when model loading fails.
    const status = document.createElement('div');
    status.className = 'camera-setup__status';
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');
    const heading = document.createElement('strong');
    heading.textContent = 'Loading motion recognition';
    const detail = document.createElement('span');
    const activity = document.createElement('span');
    activity.className = 'camera-setup__activity';
    activity.setAttribute('aria-hidden', 'true');
    status.append(activity, heading, detail);
    this.statusDetail = detail;
    this.statusHeading = heading;

    const { video, canvas } = createPoseOverlayElements({
      videoClassName: 'camera-setup__video',
      canvasClassName: 'camera-setup__overlay'
    });

    mediaContainer.appendChild(status);
    mediaContainer.appendChild(video);
    mediaContainer.appendChild(canvas);

    layout.appendChild(mediaContainer);
    const instrumentCanvas = document.createElement('canvas');
    instrumentCanvas.className = 'control-instrument';
    wrapper.append(layout, instrumentCanvas);
    return { wrapper, video, canvas, instrumentCanvas, status };
  }

  async enter(root) {
    this.container = this.createLayout();
    this.statusEl = this.container.status;

    this.progress = this.createEmptyProgress();
    this.feedback = new CameraFeedback();
    this.stepArmed = false;
    this.completed = false;
    this.visibleStepKey = null;
    root.appendChild(this.container.wrapper);
    this.updateChecklistUI();
    this.loadingStartedAt = performance.now();
    this.loadingTimer = setInterval(() => this.refreshLoadingDetail(), 1000);
    this.poseProcessor = new PoseProcessor(this.container.video, this.container.canvas);
    const processor = this.poseProcessor;
    let initialized = false;
    try {
      initialized = await processor.init(null, (message, isError) => {
        if (this.poseProcessor === processor) this.updateStatus(message, isError);
      });
    } catch (error) {
      if (this.poseProcessor === processor) this.updateStatus('Camera or motion recognition could not start. Reload to try again.', true);
      console.error('Camera setup initialization failed:', error);
    }
    if (this.poseProcessor !== processor) return;
    clearInterval(this.loadingTimer);
    if (initialized) {
      this.updateStatus('');
      this.startLoop();
    }
  }

  refreshLoadingDetail() {
    if (!this.statusDetail || this.loadingError || !this.loadingMessage) return;
    const seconds = Math.floor((performance.now() - this.loadingStartedAt) / 1000);
    this.statusDetail.textContent = `${this.loadingMessage} · ${seconds}s. Controls are unavailable until loading finishes.${seconds >= 30 ? ' This is taking longer than usual. Check your connection if it continues.' : ''}`;
  }

  updateStatus(message, isError = false) {
    if (!this.statusEl) return;
    this.loadingMessage = message;
    this.loadingError = isError;
    this.statusHeading.textContent = isError ? 'Unable to start' : 'Loading motion recognition';
    if (isError) this.statusDetail.textContent = message;
    else this.refreshLoadingDetail();
    this.statusEl.classList.toggle('camera-setup__status--error', Boolean(isError));
    this.statusEl.classList.toggle('camera-setup__status--hidden', !message && !isError);
  }

  getNextStepKey() {
    if (!this.progress.left || !this.progress.right) {
      return this.progress.left ? 'right' : 'left';
    }
    if (!this.progress.decelerate) return 'decelerate';
    if (!this.progress.accelerate) return 'accelerate';
    return null;
  }

  updateChecklistUI() {
    this.visibleStepKey = this.getNextStepKey();
  }

  // Startup and between-level screens retain the standard live instrument in
  // the lower-right corner. Only speed readouts are hidden outside gameplay.
  drawFeedback(hands, now) {
    const { canvas } = this.container;
    this.feedback.draw(canvas, hands, now);
    this.instrument ||= new DrivingInstrument();
    this.instrument.drawOnOverlay(this.container.instrumentCanvas, {
      controlState: hands?.metrics || {}, poseMetrics: hands?.metrics
    }, now, false);
  }

  drawPrompt(hands, now) {
    const { canvas } = this.container;
    const ctx = canvas.getContext('2d');
    const w = canvas.width, h = canvas.height;
    ctx.clearRect(0, 0, w, h);
    const step = this.getNextStepKey();
    const points = step === 'accelerate' ? hands?.knees : hands;
    this.drawFeedback(hands, now);
    if (!step) return;
    const arrow = (point, dx, dy, active = true) => {
      if (!point) return;
      const length = Math.min(h * 0.12, w * 0.12);
      ctx.save();
      ctx.strokeStyle = active ? '#77ffcc' : 'rgba(119,255,204,0.22)';
      ctx.fillStyle = ctx.strokeStyle;
      ctx.lineWidth = Math.max(4, h * 0.009);
      ctx.lineCap = 'round'; ctx.lineJoin = 'round';
      ctx.shadowColor = '#072820'; ctx.shadowBlur = 8;
      const x = point.x, y = point.y;
      // Leave room for the arrowhead near the frame edge, retaining its anchor.
      const distance = Math.max(12, Math.min(length,
        dx < 0 ? x - 8 : dx > 0 ? w - x - 8 : dy < 0 ? y - 8 : h - y - 8));
      const ex = x + dx * distance, ey = y + dy * distance;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(ex, ey);
      ctx.moveTo(ex - dx * 14 - dy * 12, ey - dy * 14 + dx * 12);
      ctx.lineTo(ex, ey); ctx.lineTo(ex - dx * 14 + dy * 12, ey - dy * 14 - dx * 12);
      ctx.stroke(); ctx.restore();
    };
    if (step === 'accelerate') {
      const leftActive = Math.floor(now / 1000) % 2 === 0;
      arrow(points?.left, 0, -1, leftActive);
      arrow(points?.right, 0, -1, !leftActive);
    } else if (step === 'decelerate') {
      const leftmost = points?.left && points?.right && points.left.x < points.right.x;
      arrow(points?.left, leftmost ? -1 : 1, 0);
      arrow(points?.right, leftmost ? 1 : -1, 0);
    } else {
      // Anatomical left is screen-right in the mirrored preview. Negative
      // steering requires the left wrist down and the right wrist up.
      arrow(points?.left, 0, step === 'left' ? 1 : -1);
      arrow(points?.right, 0, step === 'left' ? -1 : 1);
    }
  }

  // Only the requested gesture may advance startup, at most once per sample.
  // A step must first observe its signal below threshold, preventing held or
  // residual input from completing a newly displayed instruction.
  isStepActive(step, metrics) {
    const steeringReady = metrics.steeringKnown && Number.isFinite(metrics.steering);
    const accel = Number.isFinite(metrics.accelIndicator) ? metrics.accelIndicator : 0;
    const brake = Number.isFinite(metrics.brake) ? metrics.brake : 0;
    if (step === 'left') return steeringReady && metrics.steering <= -TUTORIAL_STEER_THRESHOLD;
    if (step === 'right') return steeringReady && metrics.steering >= TUTORIAL_STEER_THRESHOLD;
    if (step === 'decelerate') return accel <= -TUTORIAL_DECEL_THRESHOLD || brake >= TUTORIAL_BRAKE_THRESHOLD;
    if (step === 'accelerate') return accel >= TUTORIAL_ACCEL_THRESHOLD;
    return false;
  }

  updateProgress(metrics) {
    if (this.completed) return;
    const step = this.getNextStepKey();
    const active = this.isStepActive(step, metrics);
    if (!active) {
      this.stepArmed = true;
      return;
    }
    if (!this.stepArmed) return;
    this.progress[step] = true;
    this.stepArmed = !this.isStepActive(this.getNextStepKey(), metrics);
    this.updateChecklistUI();
    if (Object.values(this.progress).every(Boolean)) {
      this.completed = true;
      this.onComplete?.();
    }
  }

  startLoop() {
    this.lastTime = performance.now();
    const step = async (now) => {
      if (!this.poseProcessor) {
        // When the screen exits between frames we bail out to avoid running a
        // stale loop against a disposed pose processor.
        this.loopId = null;
        return;
      }
      const dt = (now - this.lastTime) / 1000;
      this.lastTime = now;
      const processor = this.poseProcessor;
      const hands = await processor.update(dt, false);
      if (this.poseProcessor !== processor) return;
      if (hands?.metrics) {
        this.logKneeDebugFrame(hands);
        this.updateProgress(hands.metrics);
      }
      if (this.poseProcessor !== processor) return;
      this.drawPrompt(hands, now);
      this.loopId = requestAnimationFrame(step);
    };
    this.loopId = requestAnimationFrame(step);
  }

  stopLoop() {
    if (this.loopId) {
      cancelAnimationFrame(this.loopId);
      this.loopId = null;
    }
  }

  async leave() {
    clearInterval(this.loadingTimer);
    this.statusEl = null;
    this.stopLoop();
    if (this.poseProcessor) {
      this.poseProcessor.stop();
      this.poseProcessor = null;
    }
    if (this.container) {
      this.container.wrapper.remove();
      this.container = null;
    }
  }
}

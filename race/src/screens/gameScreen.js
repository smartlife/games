import { traceBoomerang } from '../boomerangField.js';
import { traceGrid } from '../gridField.js';
import { performanceMonitor } from '../performanceMonitor.js';
import { BOUNDARY_ZONE_WIDTH } from '../arenaBoundary.js';
import { traceCapsule } from '../capsuleField.js';
import CameraFeedback from '../cameraFeedback.js';
import { createPoseOverlayElements } from '../poseOverlay.js';
import { LEVELS, shapeRadii } from '../levels.js';
import DrivingInstrument from '../drivingInstrument.js';
import { speedometerLayout } from '../hudLayout.js';
import { PIT_ESCAPE_SECONDS } from '../pits.js';
import { pitEscapeSurface, pitEscapeCarPose, PIT_CAR_SPRITE } from '../pitEscapeGeometry.js';
import PoseProcessor from '../poseProcessor.js';
import { TireTracks } from '../tireTracks.js';
import { SAND_COLOR } from '../sandTexture.js';
import { TerrainTextures } from '../terrainTexture.js';
import { ArenaRun, generateArena } from '../arena.js';
import { rememberVisibleApples, appleIndicators, ARROW_HALF_WIDTH } from '../arenaNavigation.js';
import { carSizeMetersFromSprite, VIEW_HEIGHT_METERS } from '../config.js';

const CONTROL_LOSS_GRACE_SECONDS = 0.3;
const CONTROL_RECOVERY_SECONDS = 0.5;
const CAR_BOTTOM_MARGIN = 48;
const MAP_SIZE_FRACTION = 0.18;
const MAP_PADDING = 16;
const MAP_OVERFLOW_PADDING_FRACTION = 0.25;
const COMPASS_NEEDLE_LENGTH = 0.78;
const COMPASS_NEEDLE_WIDTH = 0.16;
const COMPASS_LABEL_RADIUS = 0.69;

export default class GameScreen {
  constructor({ onComplete, level = LEVELS[0] } = {}) {
    this.level = level;
    this.onComplete = onComplete;
    this.gameLoopId = null;
    this.poseLoopId = null;
    this.poseProcessor = null;
    this.carImage = null;
    this.run = null;
    this.tireTracks = new TireTracks();
    this.terrainTextures = new TerrainTextures();
    this.rememberedApples = new Set();
    this.cameraOverlayVisible = true;
    this.handleResize = this.handleResize.bind(this);
    this.handleVisibility = this.handleVisibility.bind(this);
  }

  get carSpeed() { return this.run?.speed || 0; }
  get displayedAccelIndicator() {
    // Show player effort; only positive effort advances the pit escape.
    const effort = this.controlState?.accelIndicator ?? 0;
    return this.run?.pit ? Math.max(0, effort) : effort;
  }


  async enter(root) {
    this.container = document.createElement('div');
    this.container.className = 'game-screen';
    this.canvas = document.createElement('canvas');
    this.canvas.className = 'game-screen__canvas';
    this.canvas.setAttribute('aria-label', 'Car Gatherer arena');
    this.ctx = this.canvas.getContext('2d');
    this.container.append(this.canvas);
    this.poseMetrics = null;
    this.poseControlVisibility = { ready: false };
    this.controlsReady = false;
    this.unreadySince = null;
    this.readyStreakStart = null;
    this.controlState = { steering: 0, accelIndicator: 0 };
    this.createHiddenPoseFeed();
    this.createCameraOverlay();
    this.setCameraOverlayVisible(true);
    root.append(this.container);
    window.addEventListener('resize', this.handleResize);
    document.addEventListener('visibilitychange', this.handleVisibility);
    await this.loadCarImage();
    await this.loadPitImages();
    this.run = new ArenaRun(generateArena(Math.random, this.level), this.carSizeMeters);
    this.tireTracks = new TireTracks();
    this.rememberedApples = new Set();
    this.sandPath = new Path2D();
    if (this.run.arena.edgeSandWidth) {
      traceCapsule(this.sandPath, this.run.arena.shape);
      traceCapsule(this.sandPath, this.run.arena.shape, this.run.arena.edgeSandWidth, true);
    }
    for (const circle of this.run.arena.sand) {
      this.sandPath.moveTo(circle.x + circle.radius, circle.y);
      this.sandPath.arc(circle.x, circle.y, circle.radius, 0, Math.PI * 2);
      this.sandPath.closePath();
    }
    this.handleResize();
    await this.setupPoseProcessing();
    this.startGameLoop();
  }

  async leave() {
    this.stopGameLoop();
    this.stopPoseLoop();
    this.poseProcessor?.stop();
    this.poseProcessor = null;
    window.removeEventListener('resize', this.handleResize);
    document.removeEventListener('visibilitychange', this.handleVisibility);
    this.overlayVideo?.pause();
    if (this.overlayVideo) this.overlayVideo.srcObject = null;
    this.container?.remove();
    this.canvas = null;
    this.ctx = null;
    this.terrainTextures.cache.clear();
  }

  async loadCarImage() {
    if (!this.carImage) {
      this.carImage = await new Promise((resolve, reject) => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = () => reject(new Error('Failed to load car sprite.'));
        image.src = new URL('../img/car.png', import.meta.url).href;
      });
    }
    this.carSizeMeters = carSizeMetersFromSprite(this.carImage.naturalWidth, this.carImage.naturalHeight);
  }

  async loadPitImages() {
    const load = async path => new Promise(resolve => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => resolve(null);
      image.src = path;
    });
    this.pitCarImage = await load(new URL('../img/pit-car.png', import.meta.url).href);
  }

  handleResize() {
    if (!this.canvas) return;
    const rect = this.container.getBoundingClientRect();
    this.canvas.width = Math.max(1, Math.round(rect.width));
    this.canvas.height = Math.max(1, Math.round(rect.height));
    // Canvas coordinates are pixels; the simulation remains entirely in meters.
    this.pixelsPerMeter = this.canvas.height / VIEW_HEIGHT_METERS;
    this.draw();
  }

  handleVisibility() {
    this.gameLastTick = performance.now();
    this.controlsReady = false;
    this.readyStreakStart = null;
    this.unreadySince = null;
    this.controlState = { steering: 0, accelIndicator: 0 };
    this.setCameraOverlayVisible(true);
  }

  startGameLoop() {
    this.gameLastTick = performance.now();
    const frame = now => {
      if (this.gameLoopId === null) return;
      const dt = (now - this.gameLastTick) / 1000;
      this.gameLastTick = now;
      if (!document.hidden && this.controlsReady) {
        const started = performance.now();
        this.updateGame(dt);
        performanceMonitor.record('physics', performance.now() - started);
      }
      const drawStarted = performance.now();
      this.draw();
      performanceMonitor.record('draw', performance.now() - drawStarted);
      if (this.gameLoopId !== null) this.gameLoopId = requestAnimationFrame(frame);
    };
    this.gameLoopId = requestAnimationFrame(frame);
  }

  updateGame(dt) {
    if (this.run.completed) return;
    const now = performance.now() / 1000;
    const frameEndElapsed = this.run.elapsed + dt;
    let heading = this.run.heading;
    this.run.advance(dt, this.controlState, run => {
      this.tireTracks.record(run.lastMotion, this.carSizeMeters,
        now - Math.max(0, frameEndElapsed - run.elapsed), heading);
      heading = run.heading;
    });
    if (this.run.completed) {
      this.stopGameLoop();
      this.onComplete?.({ elapsed: this.run.elapsed, score: this.run.score, levelId: this.level.id });
    }
  }

  draw() {
    if (!this.ctx || !this.run) return;
    const { ctx, canvas, run } = this;
    const anchor = { x: canvas.width / 2, y: canvas.height - CAR_BOTTOM_MARGIN - this.carSizeMeters.height * this.pixelsPerMeter / 2 };
    ctx.fillStyle = '#35483a';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.save();
    ctx.translate(anchor.x, anchor.y);
    ctx.rotate(-run.heading);
    ctx.scale(this.pixelsPerMeter, this.pixelsPerMeter);
    ctx.translate(-run.position.x, -run.position.y);
    ctx.beginPath();
    const radii = run.arena.shape ? shapeRadii(run.arena.shape) : { x: run.arena.radius, y: run.arena.radius };
    if (run.arena.shape?.type === 'boomerang') traceBoomerang(ctx, run.arena.shape);
    else if (run.arena.shape?.type === 'grid') traceGrid(ctx, run.arena.shape);
    else if (run.arena.shape?.type === 'capsule') traceCapsule(ctx, run.arena.shape);
    else ctx.ellipse(0, 0, radii.x, radii.y, 0, 0, Math.PI * 2);
    ctx.fillStyle = '#b8d992';
    ctx.fill();
    ctx.strokeStyle = '#f4e8af';
    ctx.lineWidth = 0.8;
    ctx.stroke();
    ctx.clip();
    this.terrainTextures.draw(ctx, 'grass');
    // One nonzero opaque fill makes all overlaps a single visible sand region.
    ctx.fillStyle = SAND_COLOR;
    ctx.fill(this.sandPath, 'nonzero');
    ctx.save();
    ctx.clip(this.sandPath, 'nonzero');
    this.terrainTextures.draw(ctx, 'sand');
    ctx.restore();
    // Nested clipped rim strokes form a continuous dark stone slope inward.
    for (let inset = BOUNDARY_ZONE_WIDTH; inset > 0; inset -= 0.25) {
      ctx.beginPath();
      if (run.arena.shape?.type === 'boomerang') traceBoomerang(ctx, run.arena.shape);
    else if (run.arena.shape?.type === 'grid') traceGrid(ctx, run.arena.shape);
      else if (run.arena.shape?.type === 'capsule') traceCapsule(ctx, run.arena.shape);
      else ctx.ellipse(0, 0, radii.x, radii.y, 0, 0, Math.PI * 2);
      ctx.lineWidth = inset * 2;
      ctx.strokeStyle = 'rgba(35, 32, 30, 0.045)';
      ctx.stroke();
    }
    ctx.strokeStyle = '#f4e8af';
    ctx.lineWidth = 0.8;
    ctx.stroke();
    this.tireTracks.draw(ctx, performance.now() / 1000, this.carSizeMeters);
    for (const pit of run.arena.pits || []) this.drawPit(pit);
    for (const apple of run.arena.apples) if (!apple.collected) this.drawApple(apple);
    ctx.restore();
    const width = this.carSizeMeters.width * this.pixelsPerMeter;
    const height = this.carSizeMeters.height * this.pixelsPerMeter;
    ctx.drawImage(this.carImage, anchor.x - width / 2, anchor.y - height / 2, width, height);
    if (!run.pit) this.rememberApplesInView(anchor);
    this.drawProgress();
    this.drawMap();
    if (run.pit) {
      this.drawPitEscape();
    }
    // Keep the complete instrument above the pit escape overlay.
    this.drawSpeedIndicator();
  }

  drawPit(pit) {
    const { ctx } = this;
    const { x, y, radius: r } = pit;
    const major = r + (pit.length || 0) / 2;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(pit.angle || 0);
    ctx.scale(major, r);
    // A stable, subtly uneven oval rim surrounds a continuous sandy bowl.
    // The rim stays within the physical ellipse; its texture never flickers.
    const phase = Math.sin(x * 0.17 + y * 0.31) * Math.PI;
    ctx.beginPath();
    for (let i = 0; i <= 128; i++) {
      const angle = i / 128 * Math.PI * 2;
      const radius = 0.975 + 0.015 * Math.sin(3 * angle + phase)
        + 0.01 * Math.sin(5 * angle - phase);
      const px = Math.cos(angle) * radius, py = Math.sin(angle) * radius;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.clip();
    const bowl = ctx.createRadialGradient(-0.08, -0.12, 0, 0, 0, 1);
    for (const [stop, color] of [[0, '#665332'], [0.24, '#705d38'],
      [0.48, '#8b7445'], [0.7, '#ac9255'], [0.86, '#c4ac67'], [1, SAND_COLOR]]) {
      bowl.addColorStop(stop, color);
    }
    ctx.fillStyle = bowl;
    ctx.fillRect(-1, -1, 2, 2);
    // Offset ambient shadow gives the upper wall depth without a black core.
    const shadow = ctx.createRadialGradient(0, -0.32, 0.1, 0, -0.1, 0.95);
    shadow.addColorStop(0, 'rgba(75, 56, 29, 0.18)');
    shadow.addColorStop(0.65, 'rgba(85, 65, 33, 0.08)');
    shadow.addColorStop(1, 'rgba(85, 65, 33, 0)');
    ctx.fillStyle = shadow;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  }

  drawPitEscape() {
    const { ctx, canvas, run } = this;
    const progress = run.pit.progress;
    ctx.save();
    ctx.fillStyle = 'rgba(9, 18, 14, 0.88)';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const w = Math.min(canvas.width * 0.88, canvas.height * 1.2, 900);
    const h = w * 2 / 3;
    const x = (canvas.width - w) / 2, y = (canvas.height - h) / 2;
    // Draw the same symmetric profile used to calculate both tire contacts.
    ctx.fillStyle = '#f6e7ac';
    ctx.fillRect(x, y, w, h);
    ctx.save();
    ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
    const traceSurface = () => {
      ctx.moveTo(x, y + w * pitEscapeSurface(0).y);
      for (let i = 1; i <= 400; i++) {
        const u = i / 400;
        ctx.lineTo(x + w * u, y + w * pitEscapeSurface(u).y);
      }
    };
    const earth = ctx.createLinearGradient(0, y + h * 0.3, 0, y + h);
    earth.addColorStop(0, SAND_COLOR);
    earth.addColorStop(0.6, '#ac984d');
    earth.addColorStop(1, '#706035');
    ctx.beginPath(); traceSurface();
    ctx.lineTo(x + w, y + h); ctx.lineTo(x, y + h); ctx.closePath();
    ctx.fillStyle = earth; ctx.fill();
    ctx.beginPath(); traceSurface();
    ctx.strokeStyle = SAND_COLOR; ctx.lineWidth = w * 0.009; ctx.stroke();
    ctx.beginPath(); traceSurface();
    ctx.strokeStyle = '#8c793b'; ctx.lineWidth = w * 0.002; ctx.stroke();
    const pose = pitEscapeCarPose(progress);
    const sprite = PIT_CAR_SPRITE;
    ctx.save();
    ctx.translate(x + w * pose.rear.x, y + w * pose.rear.y);
    ctx.rotate(pose.angle);
    const scale = w * pose.scale;
    if (this.pitCarImage) {
      ctx.drawImage(this.pitCarImage, -sprite.rearX * scale, -sprite.axleY * scale,
        sprite.width * scale, this.pitCarImage.naturalHeight * scale);
    } else {
      const wheelbase = (sprite.frontX - sprite.rearX) * scale;
      const radius = pose.radius * w;
      ctx.fillStyle = '#da3026';
      ctx.fillRect(-radius, -radius * 2.5, wheelbase + 2 * radius, radius * 2.2);
      ctx.fillStyle = '#242424';
      for (const wheelX of [0, wheelbase]) {
        ctx.beginPath(); ctx.arc(wheelX, 0, radius, 0, Math.PI * 2); ctx.fill();
      }
    }
    ctx.restore();
    ctx.restore();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff7df';
    ctx.font = `700 ${Math.max(16, w * 0.035)}px Inter, sans-serif`;
    ctx.fillText('Stuck in a pit — run to climb out', canvas.width / 2, Math.max(28, y - 24));
    const barY = y + h + 18;
    ctx.fillStyle = '#504a3b'; ctx.fillRect(x, barY, w, 12);
    ctx.fillStyle = '#b6e776'; ctx.fillRect(x, barY, w * progress, 12);
    ctx.font = '14px Inter, sans-serif'; ctx.fillStyle = '#fff7df';
    ctx.fillText(`${Math.floor(progress * 100)}% · ${PIT_ESCAPE_SECONDS} seconds at full knee effort`, canvas.width / 2, barY + 34);
    ctx.restore();
  }

  drawApple(apple) {
    const { ctx } = this;
    const r = apple.radius;
    ctx.save();
    ctx.translate(apple.x, apple.y);
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.72);
    ctx.bezierCurveTo(-r * 1.5, -r * 1.45, -r * 1.25, r * 0.85, -r * 0.25, r);
    ctx.bezierCurveTo(0, r * 0.85, 0, r * 0.85, r * 0.25, r);
    ctx.bezierCurveTo(r * 1.25, r * 0.85, r * 1.5, -r * 1.45, 0, -r * 0.72);
    ctx.fillStyle = '#65c92c';
    ctx.strokeStyle = '#2e751f';
    ctx.lineWidth = 0.2;
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.65);
    ctx.lineTo(r * 0.12, -r * 1.15);
    ctx.strokeStyle = '#68432b';
    ctx.stroke();
    ctx.beginPath();
    ctx.ellipse(r * 0.35, -r, r * 0.35, r * 0.14, -0.5, 0, Math.PI * 2);
    ctx.fillStyle = '#32812c';
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(-r * 0.45, -r * 0.2, r * 0.15, r * 0.3, 0.3, 0, Math.PI * 2);
    ctx.fillStyle = '#b8ef72';
    ctx.fill();
    ctx.restore();
  }

  progressLayout() {
    return { x: 12, y: 12, width: 132, height: 118, radius: 16 };
  }

  drawProgress() {
    const { ctx, run } = this;
    const { x, y, width, height, radius } = this.progressLayout();
    ctx.save();
    ctx.fillStyle = 'rgba(11, 24, 19, 0.92)';
    ctx.strokeStyle = 'rgba(219, 242, 203, 0.65)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(x, y, width, height, radius);
    ctx.fill();
    ctx.stroke();
    // Explicit text state and fixed anchors prevent other HUD labels from moving this badge.
    ctx.textBaseline = 'alphabetic';
    ctx.textAlign = 'right';
    ctx.fillStyle = '#f5ffe9';
    ctx.font = '700 34px ui-monospace, monospace';
    ctx.fillText(String(run.score), x + 60, y + 44);
    ctx.textAlign = 'left';
    ctx.font = '600 18px ui-monospace, monospace';
    ctx.fillStyle = '#b6c9b0';
    ctx.fillText(`/${run.target}`, x + 68, y + 44);
    ctx.textAlign = 'center';
    ctx.font = '500 18px ui-monospace, monospace';
    ctx.fillStyle = '#d5e4cf';
    const seconds = Math.floor(Math.max(0, run.elapsed));
    const time = `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
    ctx.fillText(time, x + width / 2, y + 78);
    ctx.font = '500 14px ui-monospace, monospace';
    ctx.fillText(`Level ${run.arena.levelId ?? this.level.id}`, x + width / 2, y + 102);
    ctx.restore();
  }

  mapLayout() {
    const { canvas } = this;
    const radius = Math.min(canvas.width, canvas.height) * MAP_SIZE_FRACTION / 2;
    const inset = MAP_PADDING + radius * MAP_OVERFLOW_PADDING_FRACTION;
    return { radius, cx: inset + radius, cy: canvas.height - inset - radius };
  }

  speedometerLayout() {
    return speedometerLayout(this.canvas.width, this.canvas.height);
  }

  rememberApplesInView(anchor) {
    const { canvas, run } = this;
    const map = this.mapLayout();
    const dial = this.speedometerLayout();
    const progress = this.progressLayout();
    rememberVisibleApples(run.arena.apples, this.rememberedApples, {
      position: run.position, heading: run.heading, scale: this.pixelsPerMeter, anchor,
      width: canvas.width, height: canvas.height,
      occluders: [
        { x: progress.x, y: progress.y, width: progress.width, height: progress.height },
        { x: map.cx - map.radius, y: map.cy - map.radius, width: map.radius * 2, height: map.radius * 2 },
        { x: dial.cx - dial.radius, y: dial.cy - dial.radius,
          width: dial.radius * 2, height: dial.radius * 2 }
      ]
    }, this.cameraOverlayVisible || document.hidden);
  }

  drawMap() {
    const { ctx, run } = this;
    const { radius, cx, cy } = this.mapLayout();
    ctx.save();
    ctx.translate(cx, cy);
    ctx.fillStyle = 'rgba(16, 37, 25, 0.9)';
    ctx.strokeStyle = '#d2e9bb';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(0, 0, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.save();
    ctx.rotate(-run.heading);
    // A world-north needle rotates exactly like the world behind the car.
    const needle = radius * COMPASS_NEEDLE_LENGTH;
    const halfWidth = radius * COMPASS_NEEDLE_WIDTH;
    ctx.beginPath();
    ctx.moveTo(0, -needle);
    ctx.lineTo(halfWidth, 0);
    ctx.lineTo(-halfWidth, 0);
    ctx.closePath();
    ctx.fillStyle = 'rgba(255, 112, 112, 0.5)';
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(0, needle);
    ctx.lineTo(halfWidth, 0);
    ctx.lineTo(-halfWidth, 0);
    ctx.closePath();
    ctx.fillStyle = 'rgba(108, 177, 255, 0.42)';
    ctx.fill();
    ctx.restore();
    ctx.font = `600 ${Math.max(9, radius * 0.18)}px Inter, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const [label, bearing] of [['N', 0], ['E', Math.PI / 2], ['S', Math.PI], ['W', -Math.PI / 2]]) {
      const angle = bearing - run.heading;
      ctx.fillStyle = label === 'N' ? 'rgba(255, 146, 146, 0.72)'
        : label === 'S' ? 'rgba(143, 194, 255, 0.68)' : 'rgba(238, 215, 154, 0.55)';
      ctx.fillText(label, Math.sin(angle) * radius * COMPASS_LABEL_RADIUS,
        -Math.cos(angle) * radius * COMPASS_LABEL_RADIUS);
    }
    for (const arrow of appleIndicators(run.arena.apples, this.rememberedApples,
      run.position, run.heading, radius, VIEW_HEIGHT_METERS)) {
      ctx.save();
      ctx.rotate(arrow.angle);
      ctx.beginPath();
      ctx.moveTo(0, -arrow.tipRadius);
      ctx.lineTo(arrow.size * ARROW_HALF_WIDTH, -arrow.tipRadius + arrow.size);
      ctx.lineTo(0, -arrow.tipRadius + arrow.size * 0.72);
      ctx.lineTo(-arrow.size * ARROW_HALF_WIDTH, -arrow.tipRadius + arrow.size);
      ctx.closePath();
      ctx.fillStyle = '#a3f452';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = Math.max(1, arrow.size * 0.10);
      ctx.lineJoin = 'round';
      ctx.stroke();
      ctx.fill();
      ctx.restore();
    }
    ctx.beginPath();
    ctx.moveTo(0, -5);
    ctx.lineTo(4, 4);
    ctx.lineTo(-4, 4);
    ctx.closePath();
    ctx.fillStyle = '#ffdb68';
    ctx.fill();
    ctx.restore();
  }
  createHiddenPoseFeed() {
    const poseFeed = document.createElement('div');
    poseFeed.className = 'game-screen__pose-feed';
    poseFeed.setAttribute('aria-hidden', 'true');
    poseFeed.style.position = 'absolute';
    poseFeed.style.opacity = '0';
    poseFeed.style.pointerEvents = 'none';
    poseFeed.style.width = '1px';
    poseFeed.style.height = '1px';

    this.poseVideo = document.createElement('video');
    this.poseVideo.playsInline = true;
    this.poseVideo.muted = true;
    poseFeed.appendChild(this.poseVideo);

    this.poseCanvas = document.createElement('canvas');
    poseFeed.appendChild(this.poseCanvas);

    this.container.appendChild(poseFeed);
  }

  createCameraOverlay() {
    const overlay = document.createElement('div');
    overlay.className = 'game-screen__camera-overlay';

    const { video, canvas } = createPoseOverlayElements({
      videoClassName: 'game-screen__camera-video', canvasClassName: 'game-screen__camera-points'
    });
    this.overlayVideo = video;
    this.feedbackCanvas = canvas;
    this.feedback = new CameraFeedback();
    this.overlayInstrumentCanvas = document.createElement('canvas');
    this.overlayInstrumentCanvas.className = 'control-instrument';
    overlay.append(video, canvas, this.overlayInstrumentCanvas);

    this.overlayNotice = document.createElement('div');
    this.overlayNotice.className = 'game-screen__camera-notice';
    this.overlayNotice.textContent = '';
    overlay.appendChild(this.overlayNotice);

    this.container.appendChild(overlay);
    this.cameraOverlay = overlay;
  }

  syncOverlayVideoStream() {
    if (this.overlayVideo && PoseProcessor.stream && this.overlayVideo.srcObject !== PoseProcessor.stream) {
      this.overlayVideo.srcObject = PoseProcessor.stream;
      this.overlayVideo.play();
    }
  }

  setCameraOverlayVisible(visible) {
    this.cameraOverlayVisible = visible;
    if (!this.cameraOverlay) return;
    this.cameraOverlay.classList.toggle('game-screen__camera-overlay--visible', visible);
    if (visible) {
      this.syncOverlayVideoStream();
    }
  }

  stopGameLoop() {
    if (this.gameLoopId) {
      cancelAnimationFrame(this.gameLoopId);
      this.gameLoopId = null;
    }
    this.gameLastTick = null;
  }

  drivingInstrument() {
    this.instrument ||= new DrivingInstrument();
    return this.instrument.setState(this.canvas, this.ctx, {
      run: this.run, controlState: this.controlState, poseMetrics: this.poseMetrics
    });
  }

  drawSteeringIndicator() { this.drivingInstrument().drawSteeringIndicator(); }
  drawAccelerationIndicator() { this.drivingInstrument().drawAccelerationIndicator(); }
  drawSpeedIndicator(now = performance.now()) {
    this.instrument ||= new DrivingInstrument();
    this.instrument.render(this.canvas, this.ctx, {
      run: this.run, controlState: this.controlState, poseMetrics: this.poseMetrics
    }, now);
  }

  startPoseLoop() {
    if (!this.poseProcessor) return;
    this.poseLastTime = performance.now();
    const step = async (now) => {
      if (!this.poseProcessor || this.poseLoopId === null) return;
      const dt = (now - this.poseLastTime) / 1000;
      this.poseLastTime = now;
      const processor = this.poseProcessor;
      const hands = await processor.update(dt, false);
      if (this.poseProcessor !== processor || this.poseLoopId === null) return;
      if (hands?.metrics) {
        this.handlePoseMetrics(hands.metrics, hands.controlVisibility);
      }
      if (this.cameraOverlayVisible) {
        this.feedbackCanvas.width = processor.canvas.width;
        this.feedbackCanvas.height = processor.canvas.height;
        this.feedback.draw(this.feedbackCanvas, hands, now, {
          controlState: this.controlState, run: this.run, metrics: this.poseMetrics
        });
        this.overlayInstrument ||= new DrivingInstrument();
        this.overlayInstrument.drawOnOverlay(this.overlayInstrumentCanvas, {
          run: this.run, controlState: this.controlState, poseMetrics: this.poseMetrics
        }, now, true);
      }
      if (!this.poseProcessor || this.poseLoopId === null) return;
      this.poseLoopId = requestAnimationFrame(step);
    };
    this.poseLoopId = requestAnimationFrame(step);
  }

  stopPoseLoop() {
    if (this.poseLoopId) {
      cancelAnimationFrame(this.poseLoopId);
      this.poseLoopId = null;
    }
    this.poseLastTime = 0;
  }

  handlePoseMetrics(metrics, controlVisibility = { ready: false }) {
    this.poseMetrics = metrics;
    this.poseControlVisibility = controlVisibility || { ready: false };
    const allowControlUpdate = this.updateControlReadiness();
    this.applyPoseMetricsToGameplay(metrics, allowControlUpdate);
  }

  updateControlReadiness() {
    const ready = !document.hidden && Boolean(this.poseControlVisibility?.allReady);
    const now = performance.now() / 1000;
    let allowControlUpdate = ready;
    if (this.overlayNotice) this.overlayNotice.textContent = '';

    if (ready) {
      this.unreadySince = null;
      if (!this.controlsReady) {
        this.readyStreakStart = this.readyStreakStart ?? now;
        const readyDuration = now - this.readyStreakStart;
        if (readyDuration >= CONTROL_RECOVERY_SECONDS) {
          this.controlsReady = true;
          this.setCameraOverlayVisible(false);
          this.readyStreakStart = null;
        }
      } else {
        this.readyStreakStart = null;
      }
    } else {
      this.readyStreakStart = null;
      if (this.controlsReady) {
        this.unreadySince = this.unreadySince ?? now;
        const unseenDuration = now - this.unreadySince;
        if (unseenDuration < CONTROL_LOSS_GRACE_SECONDS) {
          // Keep the last fully tracked controls throughout the grace period.
          allowControlUpdate = false;
        } else {
          this.controlsReady = false;
          this.setCameraOverlayVisible(true);
          allowControlUpdate = false;
        }
      } else {
        this.unreadySince = now;
        this.setCameraOverlayVisible(true);
        allowControlUpdate = false;
      }
    }

    if (this.controlsReady && ready) {
      this.setCameraOverlayVisible(false);
    }

    return allowControlUpdate;
  }

  applyPoseMetricsToGameplay(metrics, shouldUpdateControls = true) {
    if (!shouldUpdateControls) return;
    const steeringAvailable = Number.isFinite(metrics.steering);
    this.controlState.steering = steeringAvailable ? Math.max(-1, Math.min(1, metrics.steering)) : 0;
    this.controlState.accelIndicator = Number.isFinite(metrics.accelIndicator)
      ? Math.max(-1, Math.min(1, metrics.accelIndicator))
      : 0;
  }

  async setupPoseProcessing() {
    this.poseProcessor = new PoseProcessor(this.poseVideo, this.poseCanvas);
    const initialized = await this.poseProcessor.init(null, (message, isError) => {
      if (this.overlayNotice && (message || isError)) this.overlayNotice.textContent = message;
    });
    if (initialized) {
      if (this.overlayNotice) this.overlayNotice.textContent = '';
      this.syncOverlayVideoStream();
      this.startPoseLoop();
    } else {
      this.poseProcessor = null;
    }
  }
}

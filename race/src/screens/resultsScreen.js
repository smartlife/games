import CameraSetupScreen from './cameraSetupScreen.js';
import { formatTime } from '../arena.js';

const RESULT_CONTROLS_DELAY_MS = 1260;

// Between levels, reuse startup's camera layout, landmarks, prompts and fresh
// gesture sequence as soon as the result starts its slow return to the corner.
export default class ResultsScreen extends CameraSetupScreen {
  constructor({ onContinue } = {}) {
    super({ onComplete: () => this.finish() });
    this.onContinue = onContinue;
    this.result = null;
    this.controlsUnlockAt = 0;
  }

  setResult(result) { this.result = { ...result }; }

  createLayout() {
    const layout = super.createLayout();
    this.wrapper = layout.wrapper;
    this.wrapper.classList.add('level-complete');
    this.done = false;
    this.controlsUnlockAt = performance.now() + RESULT_CONTROLS_DELAY_MS;
    const title = document.createElement('div');
    title.className = 'level-complete__title';
    title.setAttribute('role', 'status');
    const score = document.createElement('div');
    score.className = 'level-complete__score';
    score.textContent = `Score: ${this.result.score}`;
    const time = document.createElement('div');
    time.className = 'level-complete__time';
    time.textContent = formatTime(this.result.elapsed);
    time.setAttribute('aria-label', `Time: ${time.textContent}`);
    const heading = document.createElement('div');
    heading.className = 'level-complete__heading';
    heading.textContent = this.result.nextLevelId ? `Level ${this.result.levelId} complete` : 'All levels complete';
    const button = document.createElement('button');
    button.className = 'replay-button';
    button.textContent = this.result.nextLevelId ? `Next level · ${this.result.nextLevelId}` : 'Start new game';
    button.addEventListener('click', () => this.finish());
    title.append(score, time, heading, button);
    this.wrapper.append(title);
    return layout;
  }

  drawPrompt(hands, now) {
    if (now < this.controlsUnlockAt) {
      this.drawFeedback(hands, now);
      return;
    }
    super.drawPrompt(hands, now);
  }

  updateProgress(metrics) {
    // Block the flight and center hold; allow gestures throughout the return.
    if (performance.now() < this.controlsUnlockAt) return;
    super.updateProgress(metrics);
  }

  finish() {
    if (this.done || performance.now() < this.controlsUnlockAt) return;
    this.done = true;
    this.onContinue?.();
  }
}

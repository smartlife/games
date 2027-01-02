import { installPerformanceDiagnostics } from './performanceMonitor.js';
import PoseProcessor from './poseProcessor.js';
import { installKneeRecorder } from './kneeRecorder.js';
import ScreenManager from './screenManager.js';
import CameraSetupScreen from './screens/cameraSetupScreen.js';
import GameScreen from './screens/gameScreen.js';
import ResultsScreen from './screens/resultsScreen.js';
import { LevelProgress } from './levels.js';
import ScreenWakeLock from './screenWakeLock.js';

installKneeRecorder();
const modelLabel = document.createElement('label');
modelLabel.textContent = 'Pose model ';
const modelSelect = document.createElement('select');
modelSelect.setAttribute('aria-label', 'Pose model');
for (const [value, text] of [['SINGLEPOSE_LIGHTNING', 'Lightning (fast)'], ['SINGLEPOSE_THUNDER', 'Thunder (accurate)']]) {
  const option = document.createElement('option');
  option.value = value;
  option.textContent = text;
  modelSelect.append(option);
}
modelSelect.value = PoseProcessor.modelType;
const modelStatus = document.createElement('span');
modelStatus.className = 'debug-tools__status';
modelStatus.setAttribute('role', 'status');
modelSelect.onchange = async () => {
  modelSelect.disabled = true;
  modelStatus.textContent = 'Loading model… Current model remains active.';
  try {
    await PoseProcessor.switchModel(modelSelect.value);
    modelStatus.textContent = 'Model ready.';
  } catch (error) {
    modelStatus.textContent = `Model switch failed: ${error.message}`;
  } finally {
    modelSelect.value = PoseProcessor.modelType;
    modelSelect.disabled = false;
  }
};
modelLabel.append(modelSelect);
document.getElementById('debug-tools-panel').append(modelLabel, modelStatus);
installPerformanceDiagnostics(document.getElementById('debug-tools-panel'), () => PoseProcessor.modelType);
const wakeLock = new ScreenWakeLock();
const manager = new ScreenManager(document.getElementById('app'), {
  onScreenChange: name => { void wakeLock.setActive(name === 'camera-setup' || name === 'game'); }
});
const progress = new LevelProgress();
const start = () => { game.level = progress.current; return manager.show('game'); };
const results = new ResultsScreen({ onContinue: () => { progress.continue(); return start(); } });
const game = new GameScreen({ onComplete: result => {
  results.setResult({ ...result, nextLevelId: progress.next?.id ?? null });
  manager.show('results');
} });
manager.register('camera-setup', new CameraSetupScreen({ onComplete: start }));
manager.register('game', game);
manager.register('results', results);
manager.show('camera-setup');

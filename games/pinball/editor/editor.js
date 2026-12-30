import { DRAFT_KEY, draftHash, GROUPS, HEIGHT, TYPES, WIDTH, fixtureType, levelFromHash, loadDefaultLevel, loadDraft, readLevel } from '../level.js';
import { Pinball } from '../physics.js';
import { drawTable } from '../render.js';

const find = id => document.getElementById(id);
const canvas = find('table');
const viewport = find('viewport');
const typeSelect = find('type');
const items = find('items');
const fields = find('fields');
const status = find('status');
const remove = find('remove');
const earlier = find('earlier');
const later = find('later');
const exportPanel = find('export-panel');
const exportText = find('json-text');
const saveFile = find('save-file');
let exportUrl;
const ui = [find('reset'), find('import'), find('export'), find('play'), find('add'), items, typeSelect];
let level;
let defaultLevel;
let selection;
let drag;
const fieldNames = {
  x: 'X', y: 'Y', value: 'Points', hammer: 'Points', side: 'Hand', radius: 'Radius',
  length: 'Arm length', amplitude: 'Vertical travel', cooldown: 'Recharge (game s)',
  halfWidth: 'Half width', halfHeight: 'Half height'
};

function fixture() {
  return selection && level[selection.group][selection.index];
}

function allItems() {
  return GROUPS.flatMap(group => level[group].map((item, index) => ({ group, item, index })));
}

function render() {
  const item = fixture();
  drawTable(canvas, new Pinball(level), { overview: true });
  if (!item) return;
  const ctx = canvas.getContext('2d');
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(item.x, item.y, 24, 0, Math.PI * 2);
  ctx.stroke();
}

// Keep numeric controls and the canvas pointed at the same fixture record.
function syncSelection({ reveal = false } = {}) {
  const item = fixture();
  items.replaceChildren(new Option('Select an element', ''));
  for (const entry of allItems()) {
    const { group, index, item } = entry;
    const label = TYPES[fixtureType(group, item)].label;
    const value = item.value ?? item.hammer;
    const suffix = value === undefined ? '' : ` · ${value} pts`;
    const prefix = group === 'route' ? `#${index + 1} ` : '';
    items.add(new Option(`${prefix}${label}${suffix} · ${item.x}, ${item.y}`, `${group}:${index}`));
  }
  items.value = selection ? `${selection.group}:${selection.index}` : '';
  fields.replaceChildren();
  remove.hidden = !item || selection.group === 'launch';
  earlier.hidden = later.hidden = selection?.group !== 'route';
  if (item) {
    earlier.disabled = selection.index === 0;
    later.disabled = selection.index === level.route.length - 1;
    for (const [name, label] of Object.entries(fieldNames)) {
      if (!(name in item)) continue;
      appendField(item, name, label);
    }
    if (reveal) {
      const scale = canvas.clientHeight / HEIGHT;
      viewport.scrollTop = item.y * scale - viewport.clientHeight * .45;
    }
  }
  render();
}

function appendField(item, name, label) {
  const row = document.createElement('label');
  row.textContent = label;
  const control = document.createElement(name === 'side' ? 'select' : 'input');
  if (name === 'side') {
    control.add(new Option('Left', 'left'));
    control.add(new Option('Right', 'right'));
  } else {
    control.type = 'number';
    control.step = 'any';
  }
  control.value = item[name];
  control.addEventListener('change', () => {
    if (name === 'side' && item.side !== control.value) {
      item.side = control.value;
      if (selection.group === 'flippers') {
        item.rest = Math.PI - item.rest;
        item.raised = Math.PI - item.raised;
      }
      if (item.shelf !== undefined) item.shelf = WIDTH - item.shelf;
    } else if (name !== 'side' && Number.isFinite(control.valueAsNumber)) {
      item[name] = control.valueAsNumber;
    }
    level = readLevel(level);
    draftChanged();
    status.textContent = 'Draft changed.';
    syncSelection();
  });
  row.append(control);
  fields.append(row);
}

function boardPoint(event) {
  const rect = canvas.getBoundingClientRect();
  return { x: (event.clientX - rect.left) * WIDTH / rect.width, y: (event.clientY - rect.top) * HEIGHT / rect.height };
}

function nearest(point) {
  let closest;
  let distance = 27;
  for (const entry of allItems()) {
    const gap = Math.hypot(point.x - entry.item.x, point.y - entry.item.y);
    if (gap < distance) {
      closest = entry;
      distance = gap;
    }
  }
  return closest;
}

// Drag in world coordinates. Blank space remains swipe-scrollable on touchscreens.
canvas.addEventListener('pointerdown', event => {
  if (!level || event.button !== 0) return;
  const point = boardPoint(event);
  const entry = nearest(point);
  selection = entry && { group: entry.group, index: entry.index };
  if (entry) {
    drag = { id: event.pointerId, x: entry.item.x - point.x, y: entry.item.y - point.y };
    canvas.setPointerCapture(event.pointerId);
  } else if (event.pointerType === 'touch') {
    drag = { id: event.pointerId, scrollY: event.clientY, scrollTop: viewport.scrollTop };
    canvas.setPointerCapture(event.pointerId);
  }
  syncSelection();
});
canvas.addEventListener('pointermove', event => {
  if (drag?.id !== event.pointerId) return;
  if (drag.scrollY !== undefined) {
    viewport.scrollTop = drag.scrollTop + drag.scrollY - event.clientY;
    return;
  }
  const point = boardPoint(event);
  const item = fixture();
  item.x = Math.round(Math.max(0, Math.min(WIDTH, point.x + drag.x)));
  item.y = Math.round(Math.max(0, Math.min(HEIGHT, point.y + drag.y)));
  render();
});
for (const event of ['pointerup', 'pointercancel', 'lostpointercapture']) {
  canvas.addEventListener(event, () => {
    if (!drag) return;
    if (drag.scrollY === undefined) {
      draftChanged();
      status.textContent = 'Draft changed.';
    }
    drag = undefined;
    syncSelection();
  });
}

for (const [value, type] of Object.entries(TYPES)) {
  if (type.group !== 'launch') typeSelect.add(new Option(type.label, value));
}
items.addEventListener('change', () => {
  const [group, index] = items.value.split(':');
  selection = group ? { group, index: Number(index) } : undefined;
  syncSelection({ reveal: true });
});
find('add').addEventListener('click', () => {
  const { group, defaults } = TYPES[typeSelect.value];
  const y = Math.round((viewport.scrollTop + viewport.clientHeight / 2) * HEIGHT / canvas.clientHeight);
  if (level[group].length >= 180) {
    status.textContent = 'This element list is full.';
    return;
  }
  level[group].push({ ...defaults, x: WIDTH / 2, y: Math.max(25, Math.min(HEIGHT - 25, y)) });
  selection = { group, index: level[group].length - 1 };
  draftChanged();
  syncSelection({ reveal: true });
});
remove.addEventListener('click', () => {
  level[selection.group].splice(selection.index, 1);
  draftChanged();
  selection = undefined;
  syncSelection();
});
function moveRoute(delta) {
  const [item] = level.route.splice(selection.index, 1);
  selection.index += delta;
  level.route.splice(selection.index, 0, item);
  draftChanged();
  syncSelection();
}
earlier.addEventListener('click', () => moveRoute(-1));
later.addEventListener('click', () => moveRoute(1));

find('reset').addEventListener('click', () => {
  level = structuredClone(defaultLevel);
  draftChanged();
  selection = undefined;
  status.textContent = 'Site level loaded.';
  syncSelection();
});
find('import').addEventListener('click', () => find('file').click());
find('file').addEventListener('change', async event => {
  const file = event.target.files[0];
  if (!file) return;
  try {
    if (file.size > 250000) throw new Error('This JSON file is too large.');
    level = readLevel(JSON.parse(await file.text()));
    draftChanged();
    selection = undefined;
    status.textContent = 'Imported level.';
    syncSelection();
  } catch (error) {
    status.textContent = error.message;
  } finally {
    event.target.value = '';
  }
});
// Save locally after edits, while keeping export and playtest usable without browser storage.
function saveDraft() {
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(readLevel(level)));
  } catch {
    // The JSON panel and playtest fragment each carry their own copy.
  }
}

function updateExport() {
  exportText.value = JSON.stringify(readLevel(level), null, 2) + '\n';
  if (exportUrl) URL.revokeObjectURL(exportUrl);
  saveFile.removeAttribute('href');
  try {
    exportUrl = URL.createObjectURL(new Blob([exportText.value], { type: 'application/json' }));
    saveFile.href = exportUrl;
  } catch {
    exportUrl = undefined;
  }
  saveFile.hidden = !exportUrl;
}

function draftChanged() {
  saveDraft();
  if (!exportPanel.hidden) updateExport();
}

find('export').addEventListener('click', () => {
  updateExport();
  exportPanel.hidden = false;
  status.textContent = 'Save level.json or copy it below.';
  if (!saveFile.hidden) saveFile.click();
});
find('copy').addEventListener('click', async () => {
  try {
    await navigator.clipboard.writeText(exportText.value);
    status.textContent = 'Level JSON copied.';
  } catch {
    exportText.focus();
    exportText.select();
    status.textContent = 'JSON selected. Copy it using your browser.';
  }
});
find('play').addEventListener('click', () => {
  try {
    saveDraft();
    location.assign('../?draft' + draftHash(level));
  } catch (error) {
    status.textContent = error.message;
  }
});

for (const control of ui) control.disabled = true;
try {
  defaultLevel = await loadDefaultLevel();
  level = location.hash ? levelFromHash(location.hash) : loadDraft(defaultLevel);
  if (location.hash) history.replaceState(null, '', location.pathname + location.search);
  saveDraft();
  for (const control of ui) control.disabled = false;
  status.textContent = 'Drag elements, or edit their coordinates. Download JSON to share your changes.';
  syncSelection();
  new ResizeObserver(() => render()).observe(canvas);
  viewport.scrollTop = viewport.scrollHeight;
} catch (error) {
  status.textContent = error.message;
}

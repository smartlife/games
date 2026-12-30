export const WIDTH = 400;
export const HEIGHT = 1560;
export const FLIPPER_LENGTH = 49;
export const DRAFT_KEY = 'cv-games.pinball.level.v1';
const JET_ANGLE = 75 * Math.PI / 180;
const SHARED_ANGLE = Math.PI / 2;

export const DEFAULT_LAUNCH = { x: 344, y: 1120 };
export const GROUPS = ['launch', 'fans', 'route', 'bumpers', 'targets', 'flippers', 'spinners'];

export async function loadDefaultLevel() {
  const response = await fetch(new URL('./level.json', import.meta.url), { cache: 'no-cache' });
  if (!response.ok) throw new Error('Could not load the default level.');
  return readLevel(await response.json());
}

export function fanAxis(fan) {
  return { ...fan, dx: (fan.side === 'left' ? 1 : -1) * Math.cos(JET_ANGLE), dy: -Math.sin(JET_ANGLE) };
}

export const TYPES = {
  launch: { group: 'launch', label: 'Ball launch point', defaults: DEFAULT_LAUNCH },
  flipper: { group: 'flippers', label: 'Flipper', defaults: { side: 'left', rest: .49, raised: -.46, length: FLIPPER_LENGTH } },
  hammer: { group: 'flippers', label: 'Hammer', defaults: { side: 'left', rest: SHARED_ANGLE, raised: -SHARED_ANGLE, length: 60, hammer: 150 } },
  bumper: { group: 'bumpers', label: 'Bumper', defaults: { value: 100, radius: 23, amplitude: 0 } },
  plate: { group: 'targets', label: 'Scoring plate', defaults: { value: 45, kind: 'plate', halfWidth: 19, halfHeight: 12, cooldown: 6 } },
  fan: { group: 'fans', label: 'Fan', defaults: { side: 'left' } },
  route: { group: 'route', label: 'Route marker', defaults: { value: 25 } },
  spinner: { group: 'spinners', label: 'Three-blade spinner', defaults: { angle: -SHARED_ANGLE, radius: 49 } }
};

export function fixtureType(group, item) {
  if (group === 'flippers') return item.hammer !== undefined ? 'hammer' : 'flipper';
  if (group === 'targets') return item.kind;
  return { launch: 'launch', bumpers: 'bumper', fans: 'fan', route: 'route', spinners: 'spinner' }[group];
}

const limits = {
  x: [0, WIDTH], y: [0, HEIGHT], value: [0, 999999], hammer: [0, 999999],
  rest: [-2 * Math.PI, 2 * Math.PI], raised: [-2 * Math.PI, 2 * Math.PI], angle: [-2 * Math.PI, 2 * Math.PI],
  length: [10, 110], radius: [3, 75], amplitude: [0, 150], phase: [-2 * Math.PI, 2 * Math.PI],
  halfWidth: [4, 55], halfHeight: [4, 55], cooldown: [0, 60], shelf: [0, WIDTH]
};

// Copy only fixture fields understood by the game and reject malformed or oversized imports.
export function readLevel(data) {
  const result = {};
  if (!data || typeof data !== 'object') throw new Error('Invalid level.');
  for (const group of GROUPS) {
    const entries = group === 'launch' && data[group] === undefined ? [DEFAULT_LAUNCH] : data[group];
    if (!Array.isArray(entries) || entries.length > 180 || (group === 'launch' && entries.length !== 1)) throw new Error(`Invalid ${group} list.`);
    // Older editor drafts can still load; retired bonus dots are discarded.
    const fixtures = group === 'targets' ? entries.filter(item => item?.kind !== 'dot') : entries;
    result[group] = fixtures.map(source => {
      if (!source || !Number.isFinite(source.x) || !Number.isFinite(source.y)) throw new Error('Invalid fixture coordinates.');
      const type = TYPES[fixtureType(group, source)];
      if (!type || type.group !== group) throw new Error('Unknown fixture type.');
      const item = { ...type.defaults };
      const fields = [...Object.keys(type.defaults), 'x', 'y'];
      if (group === 'bumpers') fields.push('phase', 'color');
      if (group === 'fans') fields.push('shelf');
      for (const key of fields) {
        const value = source[key];
        if (value === undefined) continue;
        if (limits[key] && Number.isFinite(value)) {
          const [min, max] = limits[key];
          item[key] = Math.min(max, Math.max(min, value));
        } else if (key === 'side' && ['left', 'right'].includes(value)) item.side = value;
        else if (key === 'color' && /^#[0-9a-f]{6}$/i.test(value)) item.color = value;
      }
      return item;
    });
  }
  return result;
}

export function loadDraft(defaultLevel) {
  try {
    const data = localStorage.getItem(DRAFT_KEY);
    return data ? readLevel(JSON.parse(data)) : defaultLevel;
  } catch {
    return defaultLevel;
  }
}

// A playtest carries its own copy in the URL fragment, which stays in the browser.
export function draftHash(level) {
  return '#level=' + encodeURIComponent(JSON.stringify(readLevel(level)));
}

export function levelFromHash(hash) {
  if (!hash.startsWith('#level=')) throw new Error('This draft link does not contain a level.');
  return readLevel(JSON.parse(decodeURIComponent(hash.slice(7))));
}

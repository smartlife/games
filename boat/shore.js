export const POND_WIDTH = 4800;
export const POND_HEIGHT = 3040;
export const SHORE_SEGMENTS = 240;
export const FULL_TURN = Math.PI * 2;

// An elongated basin with asymmetric lobes and shallow coves.
function shoreScale(angle) {
  return 0.94 + 0.11 * Math.sin(angle * 3 + 0.7)
    + 0.065 * Math.cos(angle * 5 - 0.9) + 0.035 * Math.sin(angle * 8);
}

export function shorePoint(angle, offset = 0, level = LEVELS[2]) {
  const scale = 1 + (shoreScale(angle) - 1) * level.coves;
  return {
    x: Math.cos(angle) * (level.width / 2 * scale + offset),
    y: Math.sin(angle) * (level.height / 2 * scale + offset)
  };
}

// Recover the shoreline's parametric angle by removing the basin's aspect ratio.
export function shoreLimit(x, y, inset, level = LEVELS[2]) {
  const angle = Math.atan2(y / level.height, x / level.width);
  const edge = shorePoint(angle, 0, level);
  return Math.hypot(edge.x, edge.y) - inset;
}

// Solid banks use the same world coordinates for painting and collision.
export const ISLANDS = [
  { x: -460, y: 330, radius: 145 },
  { x: 800, y: 80, radius: 175 },
  { x: -300, y: -570, radius: 125 }
];

// Beds describe center, size and flower count. Zero flowers makes a patch
// worth navigating around. Intro beds align their flowers along the launch lane.
export const LEVELS = [
  { width: 720, height: 1100, coves: 0, seconds: 30, launch: 340, drag: 3, islands: [],
    line: true, beds: [[-48, -115, .70, 4]] },
  { width: 1300, height: 2950, coves: .65, seconds: 60, launch: 690, drag: 6, islands: [],
    line: true, beds: [[-58, 245, .82, 4], [85, -185, 1, 5], [-65, -890, .85, 4]] },
  { width: POND_WIDTH, height: POND_HEIGHT, coves: 1, seconds: 120, launch: 400, drag: 4, islands: ISLANDS },
  { width: 6900, height: 4400, coves: 1, seconds: 180, launch: 650, drag: 4, islands: [
    ...ISLANDS, { x: -1300, y: -900, radius: 210 }, { x: 2500, y: 280, radius: 210 }
  ], beds: [
    [0, 80, 1.2, 5], [520, -660, 1.5, 8], [1020, -1550, .9, 0],
    [1740, -760, 1.48, 8], [2350, -40, 1, 0], [2020, 850, 1.54, 7],
    [1390, 980, .9, 3], [470, 1310, 1.28, 6], [-660, 1370, 1.75, 9],
    [-1720, 960, 1, 0], [-2330, 760, 1.1, 6], [-2180, -160, 1.33, 6],
    [-1470, -130, 1.15, 0], [-1430, -1510, 1.22, 6], [-460, -1450, 1.4, 8],
    [460, 360, .8, 0], [2760, 530, .65, 0]
  ] }
];

import { padAt, pads, lead } from './game.js';

import { collections } from './songs.js';

const size = (h, w) => Math.min(h, w);
const large = (h, w) => .122 * size(h, w);
const small = (h, w) => Math.max(28, .078 * size(h, w));
const target = (label, next, x, y, radius = large) => ({ label, next, x, y, radius });
const menus = {
  menu: [target('Free play', 'free', .28, .49), target('Melodies', 'songs', .72, .49)],
  free: [target('Menu', 'menu', .13, .22, small)],
  rhythm: [target('Songs', 'catalog', .13, .22, small)],
  results: [target('Replay', 'rhythm', .31, .57), target('Songs', 'catalog', .69, .57)]
};
// Stable target objects let the same hand complete a hold across frames.
function grid(items, back) {
  return [...items.map((item, i) => ({
    ...target(item.label, item.next, .28 + (i % 2) * .44, .37 + Math.floor(i / 2) * .36, large),
    ...item
  })), target('Back', back, .1, .16, small)];
}

menus.songs = grid(collections.map((group, index) => {
  const next = 'group-' + index;
  menus[next] = grid(group.songs.map(song => ({
    label: song.title, next: 'rhythm', song,
    detail: song.fields + ' pads · ' + song.bpm + ' BPM',
    duration: Math.floor(song.seconds / 60) + ':' + String(song.seconds % 60).padStart(2, '0')
  })), 'songs');
  return { label: group.name, next, detail: group.songs[0].bpm + '–' + group.songs.at(-1).bpm + ' BPM' };
}), 'menu');
const empty = [];
export const menuFor = screen => menus[screen] ?? empty;

function oval(ctx, x, y, rx, ry) {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
}
function label(ctx, content, x, y, font, color = '#edf5eb') {
  ctx.font = font;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = color;
  ctx.fillText(content, x, y);
}

// Keep the steel visible through a translucent halo. The same nearest-field
// rule resolves overlaps for the pointer highlight and the actual strike.
function drawInstrument(ctx, { w, h, radius, now, flashes, hands, shell }) {
  const { canvas, radius: r, center } = shell;
  ctx.drawImage(canvas, w / 2 - r, center - r, 2 * r, 2 * r);
  const hovered = hands.map(hand => hand && padAt(hand, w, h, radius));
  pads.forEach((pad, i) => {
    const x = pad.x * w, y = pad.y * h;
    const flash = Math.max(0, 1 - Math.max(0, now - flashes[i]) / 900);
    const active = hovered.includes(i);
    if (active || flash) {
      const glow = ctx.createRadialGradient(x, y, 0, x, y, radius);
      glow.addColorStop(0, 'rgba(255,216,136,' + (.23 + flash * .54) + ')');
      glow.addColorStop(1, 'transparent');
      ctx.fillStyle = glow;
      ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
      oval(ctx, x, y, radius * (1 - flash * .45), radius * (1 - flash * .45));
      ctx.strokeStyle = active ? '#ffe7ae' : 'rgba(255,219,151,' + flash + ')';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
    ctx.shadowColor = '#000';
    ctx.shadowBlur = 5;
    label(ctx, pad.label, x, y, '600 ' + Math.max(13, radius * .22) + 'px system-ui', '#fff5da');
    ctx.shadowBlur = 0;
  });
}

// Each outer field receives its note from the nearest screen edge. The
// center uses the open gap between the two upper fields.
function drawNotes(ctx, { w, h, notes, playTime, radius }) {
  const visible = notes.filter(note => !note.result && note.time - playTime <= lead);
  // Earlier beats remain visible when successive notes share a lane.
  visible.sort((a, b) => b.time - a.time);
  for (const note of visible) {
    const remaining = note.time - playTime;
    const pad = pads[note.pad];
    const x = pad.x * w, y = pad.y * h;
    let dx = x - w / 2, dy = y - h * .536;
    if (note.pad === 0) { dx = 0; dy = -1; }
    const length = Math.hypot(dx, dy) || 1;
    dx /= length; dy /= length;
    const travel = Math.max(radius * 1.5, Math.min(w, h) * .24);
    const progress = Math.max(0, Math.min(1, 1 - remaining / lead));
    const distance = travel * (1 - progress);
    const nx = x + dx * distance, ny = y + dy * distance;
    ctx.beginPath();
    ctx.moveTo(nx, ny);
    ctx.lineTo(x, y);
    ctx.strokeStyle = '#efcb7b85';
    ctx.lineWidth = 2;
    ctx.stroke();
    oval(ctx, x, y, radius * .68, radius * .68);
    ctx.strokeStyle = '#ffdc93';
    ctx.lineWidth = 2;
    ctx.stroke();
    oval(ctx, nx, ny, Math.max(5, radius * .19), Math.max(5, radius * .19));
    ctx.fillStyle = '#ffcf74';
    ctx.shadowColor = '#ffd17d';
    ctx.shadowBlur = 12;
    ctx.fill();
    ctx.shadowBlur = 0;
  }
}

function drawTargets(ctx, { w, h, now, screen, menuHold, holdTime }) {
  for (const target of menuFor(screen)) {
    const x = target.x * w, y = target.y * h, r = target.radius(h, w);
    oval(ctx, x, y, r, r);
    ctx.fillStyle = '#132b2ee8';
    ctx.strokeStyle = '#8cb2a7a8';
    ctx.lineWidth = 1.5;
    ctx.fill();
    ctx.stroke();
    const fontSize = Math.max(13, r * .3);
    const words = target.label.split(' ');
    const split = target.song && words.length > 1;
    const lines = split ? words : [target.label];
    lines.forEach((line, i) => label(ctx, line, x, y + (i - (lines.length - 1) / 2) * fontSize * 1.1
      - (target.duration ? r * .15 : 0), '600 ' + fontSize + 'px system-ui'));
    if (target.duration) label(ctx, target.duration, x, y + r * .47, Math.max(12, r * .23) + 'px system-ui', '#ffd99b');
    if (target.detail) label(ctx, target.detail, x, y + r + 14, '14px system-ui', '#d3ebdf');
    if (menuHold?.target === target) {
      ctx.beginPath();
      ctx.arc(x, y, r + 4, -Math.PI / 2, -Math.PI / 2 + 2 * Math.PI * Math.min(1, (now - menuHold.since) / holdTime));
      ctx.strokeStyle = '#bcffd6';
      ctx.lineWidth = 4;
      ctx.stroke();
    } else if (screen === 'menu') {
      // The moving arrow pauses at the target, demonstrating entry and hold.
      const phase = Math.min(1, now % 2000 / 750);
      label(ctx, '↑', x, y + r * (1.37 - .72 * phase), '600 ' + Math.max(13, r * .34) + 'px system-ui', '#b7f3cd');
    }
  }
}

export function drawScene(ctx, state) {
  if (state.screen === 'free' || state.screen === 'rhythm') {
    ctx.save();
    ctx.globalAlpha = state.opacity;
    drawInstrument(ctx, state);
    ctx.restore();
  }
  if (state.screen === 'rhythm') drawNotes(ctx, state);
  if (state.screen === 'results') {
    label(ctx, 'Round complete', .50 * state.w, .36 * state.h,
      Math.min(34, state.w * .08) + 'px Georgia');
  }
  drawTargets(ctx, state);
  state.hands.forEach((hand, i) => {
    if (!hand) return;
    oval(ctx, hand.x * state.w, hand.y * state.h, 8, 8);
    ctx.fillStyle = state.menuHold?.hand === i ? '#bcffd6' : '#daffec';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#254e48';
    ctx.stroke();
  });
}

// Positions use viewport fractions. Every pad uses the same radius in screen pixels.
export const pads = [
  { x: .50, y: .56, midi: 50, label: 'D3' },
  { x: .61, y: .77, midi: 57, label: 'A3' },
  { x: .78, y: .62, midi: 60, label: 'C4' },
  { x: .22, y: .62, midi: 62, label: 'D4' },
  { x: .78, y: .47, midi: 64, label: 'E4' },
  { x: .22, y: .47, midi: 65, label: 'F4' },
  { x: .61, y: .35, midi: 67, label: 'G4' },
  { x: .39, y: .35, midi: 69, label: 'A4' },
  { x: .39, y: .77, midi: 58, label: 'B♭3' }
];

export const lead = 1500;
export const hitWindow = 240;

export function padAt(point, width, height, radius) {
  let nearest = -1;
  pads.forEach((pad, index) => {
    const distance = Math.hypot((point.x - pad.x) * width, (point.y - pad.y) * height);
    if (distance <= radius) {
      nearest = index;
      radius = distance;
    }
  });
  return nearest;
}

export const strikeSettings = {
  edgeLimit: .32,
  edgeTime: 145,
  edgeMinimum: .66,
  edgeCoverage: .45,
  edgeStrength: .15,
  edgeIsolation: .20,
  edgeProximity: .20,
  approachSpeed: .27,
  brakePeak: .85,
  brakeSpeed: .32,
  brakeRatio: .58,
  brakeRadius: .68,
  stopSpeed: .16,
  stopTime: 75,
  reversalSpeed: .26,
  reversalDistance: .016,
  approachDistance: .018,
  guidedDistance: .014,
  maxGap: 160,
  recoveryGap: 320,
  landingDrift: .19,
  maxStroke: 260,
  rearmTime: 115,
  releaseDiameters: 1.5,
  releasePause: 75,
  releaseDrift: .018,
  releaseTurn: .035
};

// Recover the projected rim from the eight equally spaced outer pads.
// Their RMS spread on each axis is the projected orbit radius / sqrt(2).
// This works with saved layouts too, without needing the tilt setting.
function projectedRim(width, height) {
  const ring = pads.slice(1);
  const axis = (key, size) => {
    const mean = ring.reduce((sum, p) => sum + p[key], 0) / ring.length;
    const variance = ring.reduce((sum, p) => sum + (p[key] - mean) ** 2, 0) / ring.length;
    return Math.sqrt(2 * variance) * size / .675;
  };
  return { rx: axis('x', width), ry: axis('y', height) };
}

// Measure a withdrawal in chords rather than summing frame jitter.
// Compare each substantial leg with the initial departure direction,
// so even a gradual arc can become a fresh approach without a pause.
function withdrawing(hand, pad, point, time, width, height, radius) {
  const release = hand.release;
  if (!release) return false;
  const { rx, ry } = release.rim ??= projectedRim(width, height);
  const dx = (point.x - (release.anchorX ?? release.x)) * width;
  const dy = (point.y - (release.anchorY ?? release.y)) * height;
  const leg = Math.hypot(dx, dy);
  // Keep a narrow touch target from making the first neighbor a long throw.
  const diameter = 2 * Math.max(radius, rx * .31);
  const long = (release.path ?? 0) + leg >= diameter * strikeSettings.releaseDiameters;
  const outside = pad < 0 && Math.hypot((point.x - .5) * width / rx,
    (point.y - .536) * height / ry) > 1;
  if (outside || (long && pad !== release.lastPad)) {
    hand.release = null;
    return outside;
  }
  release.lastPad = pad;
  if (leg >= radius * (release.path ? .45 : .8)) {
    if (release.path && dx * release.firstX + dy * release.firstY <= 0) {
      hand.release = null;
      return false;
    }
    release.firstX ??= dx;
    release.firstY ??= dy;
    release.path = (release.path ?? 0) + leg;
    release.anchorX = point.x;
    release.anchorY = point.y;
  }
  const distance = Math.hypot((point.x - release.x) * width,
    (point.y - release.y) * height) / Math.min(width, height);
  release.farthest = Math.max(release.farthest, distance);
  // Allow small tracking noise around a resting hand, but never use
  // the movement that brought it there to arm the next strike.
  if (release.still === null || Math.hypot((point.x - release.x0) * width,
    (point.y - release.y0) * height) > strikeSettings.releaseDrift * Math.min(width, height)) {
    release.still = time;
    release.x0 = point.x;
    release.y0 = point.y;
  }
  const paused = release.still !== null && time - release.still >= strikeSettings.releasePause;
  if (paused) {
    hand.release = null;
    return pad !== release.pad;
  }
  if (release.farthest - distance >= strikeSettings.releaseTurn) {
    hand.release = null;
    return false;
  }
  return pad !== release.pad;
}

// A fast approach can disappear between palm detections. Only recover
// when measured motion before the gap agrees with the observed landing.
function landingAfterGap(hand, point, time, width, height, radius, expectedPad) {
  const start = hand.previous;
  const motion = hand.motion;
  if (!motion || start.source !== point.source || expectedPad < 0 ||
      hand.blocked || (hand.release && expectedPad !== hand.release.pad) ||
      time - start.time > strikeSettings.recoveryGap ||
      padAt(point, width, height, radius) !== expectedPad) return null;
  const dx = (point.x - start.x) * width;
  const dy = (point.y - start.y) * height;
  const distance = Math.hypot(dx, dy);
  const target = pads[expectedPad];
  const before = Math.hypot((start.x - target.x) * width, (start.y - target.y) * height);
  const after = Math.hypot((point.x - target.x) * width, (point.y - target.y) * height);
  if (before < radius || after > radius * .8 || before - after < radius * .45 ||
      motion.speed < .55 || (motion.ux * dx + motion.uy * dy) < distance * .7) return null;
  return { ...point, time, pad: expectedPad, ux: dx / distance, uy: dy / distance, speed: motion.speed };
}

// Never fire on a missing sample or on the first frame back. Confirm that
// the hand settles on the expected field for the normal stop interval.
export function strike(hand, point, time, width, height, radius, expectedPad = -1, freePlay = false) {
  if (!point && width && hand.previous && time - hand.previous.time <= strikeSettings.recoveryGap) {
    hand.blocked ||= Boolean(hand.lock);
    hand.interrupted = true;
    hand.landing = null;
    hand.stroke = null;
    hand.lock = null;
    return -1;
  }
  if (point && hand.interrupted) {
    hand.landing = landingAfterGap(hand, point, time, width, height, radius, expectedPad);
    hand.blocked = false;
  }
  const landing = hand.landing;
  if (point && landing) {
    const drift = Math.hypot((point.x - landing.x) * width, (point.y - landing.y) * height);
    if (expectedPad !== landing.pad || point.source !== landing.source ||
        drift > radius * strikeSettings.landingDrift || time - landing.time > strikeSettings.maxGap) {
      hand.landing = null;
    } else if (time - landing.time >= strikeSettings.stopTime) {
      hand.landing = null;
      hand.previous = { ...point, time };
      hand.motion = null;
      hand.stroke = null;
      hand.lock = { ...landing, ...point, time, recovered: true };
      hand.release = { pad: expectedPad, x: point.x, y: point.y, farthest: 0, still: null };
      return expectedPad;
    }
  }
  const result = directStrike(hand, point, time, width, height, radius, expectedPad, freePlay);
  if (result >= 0) hand.landing = null;
  return result;
}

// Clip each measured segment to the circle. Count forward distance in
// radii, so a stationary hand or a higher camera frame rate adds no credit.
function insideTravel(a, b, target, width, height, radius) {
  const x = (a.x - target.x) * width / radius;
  const y = (a.y - target.y) * height / radius;
  const dx = (b.x - a.x) * width / radius;
  const dy = (b.y - a.y) * height / radius;
  const length = Math.hypot(dx, dy);
  if (!length) return 0;
  const center = -(x * dx + y * dy) / length;
  const half = Math.sqrt(Math.max(0, 1 - ((x * dy - y * dx) / length) ** 2));
  return Math.max(0, Math.min(length, center + half) - Math.max(0, center - half));
}

// Only extend an existing approach into empty space. A competing pad
// at a similar distance vetoes even a powerful, well-centered stroke.
function edgeConfidence(stroke, point, width, height, radius) {
  const distance = p => Math.hypot((point.x - p.x) * width, (point.y - p.y) * height) / radius;
  const d = distance(pads[stroke.pad]);
  let other = Infinity;
  pads.forEach((p, i) => {
    if (i !== stroke.pad) other = Math.min(other, distance(p));
  });
  const s = strikeSettings;
  const excess = d - 1;
  const margin = other - d;
  if (excess > s.edgeLimit || margin < .14 || stroke.inside < .55) return 0;
  const coverage = Math.min(1, stroke.inside / 1.35) * stroke.inside / (stroke.inside + excess);
  const strength = Math.min(1, (stroke.peak - s.approachSpeed) / .85);
  return s.edgeCoverage * coverage + s.edgeStrength * strength +
    s.edgeIsolation * Math.min(1, margin / .85) + s.edgeProximity * (1 - excess / s.edgeLimit);
}

// Arm on inward motion and confirm a stop or reversal in the field.
function directStrike(hand, point, time, width, height, radius, expectedPad, freePlay) {
  if (!point) {
    // A missed detection cancels the pending strike but preserves the
    // withdrawal until the sample gap expires. Explicit resets omit time.
    if (hand.release && time - hand.previous.time <= strikeSettings.maxGap) {
      hand.release.still = null;
      hand.stroke = null;
      hand.lock = null;
      hand.interrupted = true;
      return -1;
    }
    Object.keys(hand).forEach(key => delete hand[key]);
    return -1;
  }
  const previous = hand.previous;
  hand.previous = { ...point, time };
  // Changing the visible set can move the average without a physical strike.
  if (previous && time - previous.time > strikeSettings.maxGap) hand.release = null;
  if (hand.interrupted || !previous || previous.source !== point.source || time - previous.time > strikeSettings.maxGap || time <= previous.time) {
    hand.interrupted = false;
    hand.motion = null;
    hand.stroke = null;
    hand.lock = null;
    return -1;
  }

  let pad = padAt(point, width, height, radius);
  const unit = Math.min(width, height);
  const dx = (point.x - previous.x) * width / unit;
  const dy = (point.y - previous.y) * height / unit;
  const dt = (time - previous.time) / 1000;
  const distance = Math.hypot(dx, dy);
  const speed = distance / dt;
  hand.motion = distance ? { speed, ux: dx / distance, uy: dy / distance } : null;
  if (withdrawing(hand, pad, point, time, width, height, radius)) {
    hand.lock = null;
    hand.stroke = null;
    return -1;
  }
  if (hand.lock) {
    const lock = hand.lock;
    const retreat = ((point.x - lock.x) * width * lock.ux + (point.y - lock.y) * height * lock.uy) / unit;
    if (pad !== lock.pad || (time - lock.time >= strikeSettings.rearmTime && retreat < -.038)) hand.lock = null;
    else return -1;
  }
  let stroke = hand.stroke;
  const outside = pad < 0;
  if (stroke && ((!outside && stroke.pad !== pad) || time - stroke.time > strikeSettings.maxStroke ||
      (stroke.exitTime != null && time - stroke.exitTime > strikeSettings.edgeTime))) {
    hand.stroke = stroke = null;
  }
  if (outside && !stroke) return -1;
  if (outside) pad = stroke.pad;
  const target = pads[pad];
  const inward = dx * (target.x - previous.x) * width + dy * (target.y - previous.y) * height;
  if (!stroke && speed >= strikeSettings.approachSpeed && inward > 0) {
    hand.stroke = { pad, time, inside: insideTravel(previous, point, target, width, height, radius),
      ux: dx / distance, uy: dy / distance, travel: distance, pullback: 0, tipX: point.x, tipY: point.y, lastSpeed: speed, peak: speed, slow: null };
    return -1;
  }
  if (!stroke) return -1;
  const along = dx * stroke.ux + dy * stroke.uy;
  if (along > 0 && stroke.exitTime == null) {
    stroke.inside += insideTravel(previous, point, target, width, height, radius) * along / distance;
  }
  if (outside) {
    stroke.exitTime ??= time;
    stroke.confidence = edgeConfidence(stroke, point, width, height, radius);
    if (stroke.confidence < strikeSettings.edgeMinimum) {
      hand.stroke = null;
      return -1;
    }
  }
  // Capture inward speed before the stop or rebound that confirms contact.
  if (inward > 0) stroke.peak = Math.max(stroke.peak, along / dt);
  stroke.travel += Math.max(0, along);
  if (speed <= strikeSettings.stopSpeed) stroke.slow ??= previous.time;
  else stroke.slow = null;

  // A single slow frame also occurs in fast crossings. Require two
  // consecutive speed drops near the center before skipping the dwell.
  const braking = speed <= stroke.lastSpeed * strikeSettings.brakeRatio;
  const sharp = (freePlay || pad === expectedPad) && !outside && stroke.braking && braking && stroke.peak >= strikeSettings.brakePeak &&
    speed <= strikeSettings.brakeSpeed && speed <= stroke.peak * .25 &&
    Math.hypot((point.x - target.x) * width, (point.y - target.y) * height) <= radius * strikeSettings.brakeRadius;
  stroke.braking = braking;
  stroke.lastSpeed = speed;
  const stopped = stroke.slow !== null && time - stroke.slow >= strikeSettings.stopTime;
  // Measure retreat from the furthest approach so brief cursor jitter
  // cannot count as a reversal, even at a high sampling rate.
  stroke.pullback = Math.max(0, stroke.pullback - along);
  if (!stroke.pullback) {
    stroke.tipX = point.x;
    stroke.tipY = point.y;
  }
  const retreat = Math.hypot((point.x - stroke.tipX) * width, (point.y - stroke.tipY) * height);
  const reversed = along / dt <= -strikeSettings.reversalSpeed &&
    retreat >= unit * strikeSettings.reversalDistance;
  // After reacquisition only a short approach may remain. Require actual
  // motion and a stop even when the chart confirms the intended target.
  const minimum = pad === expectedPad ? strikeSettings.guidedDistance : strikeSettings.approachDistance;
  if (stroke.travel >= minimum && (sharp || stopped || reversed)) {
    hand.release = { pad, x: point.x, y: point.y, farthest: 0, still: null };
    hand.lock = { ...point, pad, time, sharp: !!sharp, edge: outside, speed: stroke.peak, ux: stroke.ux, uy: stroke.uy };
    hand.stroke = null;
    return pad;
  }
  return -1;
}

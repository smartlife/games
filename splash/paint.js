import { picture, finish, groups } from './art.js';

function layer(size, height = size) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = height;
  return canvas.getContext('2d', { willReadFrequently: size < 800 });
}

// Tint toward deep violet or warm paper without losing the selected hue.
function shade(color, amount) {
  const target = amount < 0 ? [31,14,65] : [255,250,225];
  const rgb = target.map((end,i) => {
    const start = parseInt(color.slice(1+i*2,3+i*2),16);
    return Math.round(start + (end-start)*Math.abs(amount));
  });
  return 'rgb('+rgb.join(',')+')';
}

// A repeating field of overlapping flecks stays anchored to the page.
// Repeated passes deepen each fleck instead of averaging the texture away.
function grain(brush,color) {
  brush.fillRect(0,0,170,170);
  const tones = [-.66,-.42,-.22,.25,.52,.77].map(t=>shade(color,t));
  for (let i=0;i<1650;i++) {
    const x=Math.random()*170, y=Math.random()*170;
    const r=(i<170?12:4)*Math.random()+1;
    brush.fillStyle=tones[Math.floor(Math.random()*tones.length)];
    brush.beginPath();
    brush.ellipse(x,y,r,r*.55,-.65,0,Math.PI*2);
    brush.fill();
  }
}

// Build a reusable stamp so all three layers of feedback use the same texture.
export function stamp(tool, color) {
  const brush = layer(170);
  brush.fillStyle = color;
  if (tool === 3) {
    grain(brush,color);
  } else if (tool === 2) {
    const tones = [shade(color,-.68),color,shade(color,.75)];
    for (let i = 0; i < 900; i++) {
      brush.fillStyle = tones[i%3];
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * 80;
      brush.beginPath();
      brush.arc(85 + r * Math.cos(a), 85 + r * Math.sin(a), Math.random() * 4, 0, 2 * Math.PI);
      brush.fill();
    }
  } else {
    if (tool === 1) {
      const fade = brush.createRadialGradient(85,85,8,85,85,85);
      fade.addColorStop(0, color + '65');
      fade.addColorStop(1, color + '00');
      brush.fillStyle = fade;
    }
    brush.beginPath();
    brush.arc(85,85,tool ? 85 : 58,0,2 * Math.PI);
    brush.fill();
  }
  return brush.canvas;
}

// Keep the messy page, this turn's pigment and the clean print independent.
// Only the current turn is masked, once, at the moment it is committed.
export function painting(index, ratio = 4/3) {
  const width = Math.ceil(Math.max(1067,800*ratio));
  const height = Math.ceil(Math.max(800,1067/ratio));
  const sheet = () => layer(width,height);
  const shapes = picture(index,width,height);
  const messy = sheet(), turn = sheet(), print = sheet(), mask = sheet(), hint = sheet();
  const ink = sheet(), gaps = sheet();
  // Leave the sky until last because its negative space gives away the subject.
  const order = [...groups[index]];
  let duration;
  const sample = layer(128,96);
  let step = 0;
  for (let i = order.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  order.push([0]);
  for (const ctx of [messy,print]) {
    ctx.fillStyle = '#fff9eb';
    ctx.fillRect(0,0,width,height);
  }
  ink.strokeStyle = '#332b50';
  ink.lineJoin = 'round';
  ink.lineWidth = 8;
  for (const {path} of shapes) {
    ink.globalCompositeOperation = 'destination-out';
    ink.fill(path);
    ink.globalCompositeOperation = 'source-over';
    ink.stroke(path);
  }

  // Replay the original stacking order to keep only visible parts of this group.
  // Downsample once per turn. Five seconds cover selection and travel, then
  // the square root of visible area estimates the length of a typical sweep.
  function prepare() {
    const ids = order[step];
    mask.clearRect(0,0,width,height);
    mask.fillStyle = 'white';
    shapes.forEach(({path},i) => {
      mask.globalCompositeOperation = ids.includes(i) ? 'source-over' : 'destination-out';
      mask.fill(path);
    });
    mask.globalCompositeOperation = 'source-over';
    sample.clearRect(0,0,128,96);
    sample.drawImage(mask.canvas,0,0,128,96);
    const pixels = sample.getImageData(0,0,128,96).data;
    let area = 0;
    for (let i=3;i<pixels.length;i+=4) area += pixels[i]/255;
    duration = 5000 + 24000*Math.sqrt(area/(128*96));
    hint.clearRect(0,0,width,height);
    hint.drawImage(mask.canvas,0,0);
    hint.save();
    hint.globalCompositeOperation = 'source-in';
    hint.fillStyle = '#ffdf4238';
    hint.fillRect(0,0,width,height);
    hint.globalCompositeOperation = 'source-over';
    for (const {path} of shapes.slice(Math.min(...ids))) {
      hint.strokeStyle = '#392355';
      hint.lineWidth = 16;
      hint.stroke(path);

      hint.strokeStyle = '#fff76a';
      hint.lineWidth = 9;
      hint.stroke(path);

    }
    hint.globalCompositeOperation = 'destination-in';
    hint.drawImage(mask.canvas,0,0);
    hint.restore();
    gaps.globalAlpha = 1;
    gaps.clearRect(0,0,width,height);
    gaps.drawImage(mask.canvas,0,0);
    gaps.globalCompositeOperation = 'source-in';
    gaps.fillStyle = '#fff6a4';
    gaps.fillRect(0,0,width,height);
    gaps.globalCompositeOperation = 'source-over';
  }

  // Interpolate sparse detections so quick arm sweeps leave continuous marks.
  function stroke(from, to, brush, tool = 0) {
    // Scale pigment by travel distance, so a slow pass at high FPS stays transparent.
    const distance = Math.hypot(to.x-from.x, to.y-from.y);
    const n = Math.ceil(distance/14);
    if (!n) return;
    const alpha = 1 - Math.exp(-[.004,.009,.013,.008][tool]*distance/n);
    messy.globalAlpha = turn.globalAlpha = gaps.globalAlpha = alpha;
    gaps.globalCompositeOperation = 'destination-out';

    const pattern = tool === 3 && turn.createPattern(brush,'repeat');
    for (let i = 1; i <= n; i++) {
      const x = from.x + (to.x-from.x)*i/n - 85;
      const y = from.y + (to.y-from.y)*i/n - 85;
      for (const ctx of [messy,turn,gaps]) {
        if (!pattern) ctx.drawImage(brush,x,y);
        else {
          ctx.fillStyle = pattern;
          ctx.beginPath();
          ctx.arc(x+85,y+85,69,0,Math.PI*2);
          ctx.fill();
        }
      }
    }
  }

  // Keep untouched paper and the original pigment density when the timer expires.
  function advance() {
    turn.globalAlpha = 1;
    turn.globalCompositeOperation = 'destination-in';
    turn.drawImage(mask.canvas,0,0);
    turn.globalCompositeOperation = 'source-over';
    print.drawImage(turn.canvas,0,0);
    turn.clearRect(0,0,width,height);
    if (++step < order.length) prepare();
    else {
      print.drawImage(ink.canvas,0,0);
      print.translate((width-800)/2,(height-800)/2);
      finish(print,index);
    }
    return true;
  }
  prepare();
  return { width, height, messy, gaps, hint, print, stroke, advance, order,
    get duration() { return duration; },
    get colors() { return shapes[order[step]?.[0]]?.colors; },
    get step() { return step; } };
}

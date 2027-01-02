const palettes = {
  sky: '78e6ef 69baff 8885fa b69afa',
  sun: 'ffdb49 ffa534 ff8451 fff39b',
  pop: 'ff567a ff8772 ec5bc6 ffadcb',
  mint: '50e1ba 15bdc6 a8ed66 70e7fa',
  night: '6461db a45eed 5289ee 4853a9',
  cream: 'ffebbb ffd591 ffa764 ef8661'
};

function oval(x, y, w, h) {
  const path = new Path2D();
  path.ellipse(x, y, w, h, 0, 0, Math.PI * 2);
  return path;
}

// Stack cutouts back to front. Later shapes own any overlap, including the face.
export const titles = ['Cosmic Cat', 'Bunny Cake', 'Bear on Mars', 'King of the Tides', 'Eight Arms of Magic'];

export function picture(index, width, height) {
  const offset = new DOMMatrix().translate((width-800)/2,(height-800)/2);
  const shapes = [];
  function add(palette, path) {
    const placed = new Path2D();
    placed.addPath(typeof path === 'string' ? new Path2D(path) : path, offset);
    shapes.push({ colors: palettes[palette].split(' ').map(hex => '#' + hex),
      path: placed });
  }
  // Extend the landscape beyond the safe 4:3 composition in both directions.
  add('sky', 'M-4000 -4000H4800V4800H-4000Z');
  add('sun', oval(-8, 135, 82, 82));
  add(index < 3 ? 'pop' : 'mint', 'M-4000 610H-240 Q-60 495 120 625 T465 635 T800 610 T1150 610 H4800V4800H-4000Z');
  add('night', 'M-4000 730H-320 Q-170 630 0 745 Q180 625 420 740 Q620 630 800 716 T1160 716 H4800V4800H-4000Z');
  add('mint','M686 167 C620 154 661 77 712 104 C741 24 847 53 840 106 C920 88 939 163 876 167Z');
  if (index === 0) {
    add('sun', 'M315 515 Q295 650 400 739 Q512 644 484 515Z');
    add('night', 'M340 375 Q132 385 144 628 L350 540Z M460 375 Q668 385 656 628 L450 540Z');
    add('pop', 'M400 51 Q185 206 266 543 Q400 578 534 543 Q615 206 400 51Z');
    add('mint', oval(400, 325, 145, 145));
    add('sun', 'M290 512 Q400 540 510 512 L510 569 Q400 601 290 569Z');
    add('cream', 'M296 332 L304 225 L366 268 Q400 258 434 268 L496 225 L504 332 C532 470 268 470 296 332Z');
  } else if (index === 1) {
    add('pop', 'M280 370 Q162 42 267 58 Q339 64 369 331Z');
    add('pop', 'M431 331 Q466 44 551 68 Q646 96 520 370Z');
    add('night', 'M195 458 H605 L543 680 Q400 735 257 680Z');
    add('sun', 'M299 479 H501 L466 694 Q400 712 334 694Z');
    add('cream', oval(400, 341, 181, 139));
    add('pop', 'M185 424 Q400 379 615 424 C735 505 585 609 537 516 Q476 634 400 524 Q314 621 259 516 C191 604 76 489 185 424Z');
  } else if (index === 2) {
    add('sun', 'M340 483 L208 736 Q400 788 592 736 L460 483Z');
    add('mint', oval(400, 348, 221, 236));
    add('cream', oval(276, 258, 63, 65));
    add('cream', oval(524, 258, 63, 65));
    add('cream', oval(400, 350, 155, 133));
    add('night', oval(400, 484, 259, 103));
    add('pop', oval(400, 455, 330, 74));
  } else if (index === 3) {
    add('pop','M627 443 Q737 454 800 368 Q687 242 798 198 L824 299 Q890 208 920 278 Q915 393 861 402 Q829 561 618 553Z');
    add('sky','M130 432 Q-48 294 -76 474 Q-65 560 155 494Z');
    add('mint','M87 405 C98 85 651 81 700 414 C777 753 51 754 87 405Z');
    add('cream','M99 514 Q349 438 687 532 C592 706 168 683 99 514Z');
    add('sun','M266 210 L218 71 L328 125 L394 22 L477 123 L568 63 L526 213 Q393 168 266 210Z');
    add('pop',oval(396,135,31,32));
  } else {
    // Pair mirrored arms so both hands can color the same tentacle pattern.
    for (let i=0; i<4; i++) {
      const x=190+i*57, reach=210-i*53, depth=505+40*i;
      const arm=new Path2D(`M${x} 416 Q${x-reach} ${depth+65} ${x-reach-24} ${depth-24} c-18 -55 -100 12 -39 70 Q${x-reach+50} ${depth+150} ${x+55} 462Z`);
      const pair=new Path2D(arm);
      pair.addPath(arm,new DOMMatrix([-1,0,0,1,800,0]));
      add(['pop','sun','cream','mint'][i],pair);
    }
    add('pop',oval(400,352,254,191));
    add('night','M211 234 L298 47 Q428 -6 552 66 L600 249Z');
    add('sun','M230 190 Q412 148 580 201 L607 253 H201Z');
    add('night',oval(400,240,290,42));
  }
  return shapes;
}

// Ink, reflections and little facial details stay hidden until the reveal.
export function finish(ctx, index) {
  const ink = '#292447';
  function dot(x, y, w, h, color) {
    ctx.fillStyle = color;
    ctx.fill(oval(x, y, w, h));
  }
  ctx.strokeStyle = ink;
  ctx.lineWidth = 6;
  ctx.lineCap = 'round';
  for (const sign of [-1, 1]) {
    const x = 400 + sign * 49;
    dot(x, 333, 13, 19, ink);
    dot(x - 4, 326, 5, 6, 'white');
    dot(x + sign * 21, 363, 17, 9, '#ff7387');
    if (!index) for (const y of [351, 370]) {
      ctx.stroke(new Path2D(`M${400 + sign * 93} ${y} l${sign * 42} ${y - 360}`));
    }
    if (index === 1) dot(400 + sign * 108, 158, 17, 47, '#fff2d2');
  }
  dot(400, 350, 11, 8, ink);
  ctx.stroke(new Path2D('M377 361 Q389 382 400 358 Q411 382 423 361'));
  if (index === 2) for (let x = 160; x <= 640; x += 80) {
    dot(x, 473, 21, 21, ink);
    dot(x, 473, 15, 15, '#fff569');
  }
  if (index === 1) for (let i = 0; i < 12; i++) {
    ctx.strokeStyle = ['white', '#ffe559', '#71fcef'][i % 3];
    ctx.stroke(new Path2D(`M${193 + 37 * i} ${451 + 33 * (i % 2)} l13 ${i % 2 ? 13 : -13}`));
  }
  if (index === 3) {
    for (let j=0;j<4;j++) ctx.stroke(new Path2D(`M${240+j*100} 535 l19 65`));
  }
  if (index === 4) {
    dot(400,102,40,40,'#ffed86');
    dot(417,93,34,34,'#6651ad');
  }
  ctx.fillStyle = 'white';
  for (const [x,y] of [[-60,250],[825,530],[88,330],[673,104],[710,248],[620,190],[130,525],[676,607],[185,62]]) {
    ctx.save();
    ctx.translate(x,y);
    ctx.fill(new Path2D('M0 -31 Q3 -3 23 0 Q3 3 0 31 Q-3 3 -23 0 Q-3 -3 0 -31'));
    ctx.restore();
  }
  ctx.strokeStyle = '#ffffffbb';
  ctx.lineWidth = 12;
  ctx.stroke(new Path2D('M-61 129 Q-54 97 -24 88'));
}

// Each row partitions the scene's back-to-front shape IDs into seven turns.
// The first member supplies the shared palette. Sky is handled separately.
export const groups = [
  [[1,5,9],[2],[3],[4,8],[6],[7],[10]],
  [[1,8],[2],[3],[7,4],[5,6],[9],[10]],
  [[1,5],[2],[3,10],[4,7,8],[6],[9],[11]],
  [[1,9],[2],[3],[4,6],[5,10],[7],[8]],
  [[1,6,11],[2],[3],[4,8],[5,7],[9],[10,12]]
];

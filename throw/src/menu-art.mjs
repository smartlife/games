// One generated coin illustration is shared by prices and the wallet.
export const COIN_URL=new URL('../assets/ui/gold-coin.webp',import.meta.url).href;
const coinImage=new Image();coinImage.src=COIN_URL;await coinImage.decode();

const castles={
 vanguard:{
  stone:'#aab6ad',accent:'#356761',
  wall:[[-77,54],[-77,-33],[-64,-33],[-64,-18],[-51,-18],[-51,-33],[-38,-33],[-38,-5],[38,-5],[38,-33],[51,-33],[51,-18],[64,-18],[64,-33],[77,-33],[77,54]],
  windows:[[-57,1],[57,1]]
 },
 'valors-charge':{
  stone:'#ddc394',accent:'#a2493e',
  wall:[[-78,54],[-78,6],[-57,-17],[-36,6],[-28,6],[-28,-26],[0,-60],[28,-26],[28,6],[36,6],[57,-17],[78,6],[78,54]],
  windows:[[-57,15],[0,-22],[57,15]]
 },
 'relentless-valor':{
  stone:'#8a98af',accent:'#613b71',
  wall:[[-78,54],[-78,6],[-63,-35],[-47,6],[-28,6],[-28,-13],[-18,-13],[0,-64],[18,-13],[28,-13],[28,6],[47,6],[63,-35],[78,6],[78,54]],
  windows:[[-63,10],[0,-13],[63,10]]
 }
};

function drawMusicArt(c,icon){
 c.translate(384,80);
 c.strokeStyle='#453a38';c.lineWidth=5;
 const castle=castles[icon];
 if(castle){
  const wall=c.createLinearGradient(0,-55,0,58);
  wall.addColorStop(0,castle.stone);wall.addColorStop(1,castle.accent);
  c.fillStyle=wall;c.beginPath();
  castle.wall.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));
  c.closePath();c.fill();c.stroke();
  c.strokeStyle='#fff0cb77';c.lineWidth=2;
  for(const y of [20,32,44]){
   c.beginPath();c.moveTo(-72,y);c.lineTo(72,y);c.stroke();
  }
  c.fillStyle='#382e34';
  for(const [x,y] of castle.windows){
   c.beginPath();c.roundRect(x-5,y,10,16,[5,5,0,0]);c.fill();
  }
  c.fillStyle='#382e34';c.beginPath();c.roundRect(-16,21,32,33,[16,16,0,0]);c.fill();
  c.fillStyle=castle.accent;c.beginPath();c.moveTo(-28,2);c.lineTo(-13,2);c.lineTo(-13,29);c.lineTo(-20,23);c.lineTo(-28,29);c.closePath();c.fill();
  return;
 }
 c.fillStyle='#d8b67f';
 c.beginPath();c.moveTo(-68,-20);c.lineTo(-43,-20);c.lineTo(-8,-48);c.lineTo(-8,48);c.lineTo(-43,20);c.lineTo(-68,20);c.closePath();c.fill();c.stroke();
 if(icon==='music'){
  c.lineWidth=7;
  for(const radius of [24,44,64]){
   c.beginPath();c.arc(-4,0,radius,-.67,.67);c.stroke();
  }
 }else{
  c.strokeStyle='#963c38';c.lineWidth=10;c.beginPath();
  c.moveTo(11,-21);c.lineTo(52,21);c.moveTo(52,-21);c.lineTo(11,21);c.stroke();
 }
}

/** Locally painted menu illustrations: no text substitutes for item silhouettes. */
export function drawMenuArt(c,item){
 const icon=item.icon??item.id;
 c.save();c.lineJoin='round';c.lineCap='round';
 if(item.priceOnly){
 }else if(item.magic){drawRelic(c,icon);
 }else if(icon==='planet'){
  c.translate(384,80);c.rotate(-.32);
  c.shadowColor='#211944';c.shadowBlur=7;
  c.strokeStyle='#603c36';c.lineWidth=17;
  c.beginPath();c.ellipse(0,0,103,23,0,0,Math.PI*2);c.stroke();
  c.strokeStyle='#ffd479';c.lineWidth=10;c.stroke();
  const sky=c.createRadialGradient(-24,-32,3,4,6,69);
  sky.addColorStop(0,'#b4fff7');sky.addColorStop(.43,'#36bed3');sky.addColorStop(1,'#392584');
  c.fillStyle=sky;c.strokeStyle='#dffbff';c.lineWidth=4;
  c.beginPath();c.arc(0,0,63,0,Math.PI*2);c.fill();c.stroke();
  c.shadowBlur=0;c.save();c.clip();
  c.strokeStyle='#c4faff88';c.lineWidth=8;
  for(const y of [-35,-16,40]){
    c.beginPath();c.moveTo(-67,y-10);c.quadraticCurveTo(0,y+13,67,y-10);c.stroke();
  }
  c.restore();c.strokeStyle='#ffdf80';c.lineWidth=10;
  c.beginPath();c.ellipse(0,0,103,23,0,0,Math.PI);c.stroke();
 }else if(icon==='halloween'){
  c.translate(384,80);
  c.fillStyle='#29183e';c.strokeStyle='#ffaf49';c.lineWidth=6;
  c.beginPath();c.roundRect(-116,-63,232,126,22);c.fill();c.stroke();
  c.fillStyle='#ff912b';
  for(const x of [-16,0,16]){c.beginPath();c.ellipse(x,-22,21,25,0,0,7);c.fill();}
  c.fillStyle='#33152b';
  for(const sign of [-1,1]){c.beginPath();c.moveTo(sign*24,-35);c.lineTo(sign*6,-23);c.lineTo(sign*20,-21);c.fill();}
  c.fillRect(-12,-15,24,5);
  c.fillStyle='#fff1bc';c.textAlign='center';c.font='bold 34px system-ui';c.fillText('Halloween',0,43);
 }else if(icon==='start'||icon==='hard'||icon==='speed'||icon==='next'){
  c.translate(384,80);
  const brick=c.createLinearGradient(0,-65,0,65);brick.addColorStop(0,'#d7bea0');brick.addColorStop(.55,'#b19779');brick.addColorStop(1,'#806851');
  c.fillStyle='#66503c';c.fillRect(-114,-57,228,122);
  c.fillStyle=brick;c.fillRect(-114,-65,228,120);
  c.strokeStyle='#ead7b9';c.lineWidth=5;c.strokeRect(-110,-61,220,112);
  c.strokeStyle='#846c53';c.lineWidth=3;c.beginPath();c.moveTo(-100,39);c.lineTo(98,39);c.moveTo(98,39);c.lineTo(98,-48);c.stroke();
  c.fillStyle='#fff2cb';c.shadowColor='#443322';c.shadowBlur=5;
  if(icon==='hard'||item.text){c.font='bold 48px system-ui';c.textAlign='center';c.textBaseline='middle';c.fillText(item.text??'Hard',0,0,192);}
  else{c.beginPath();c.moveTo(-23,-34);c.lineTo(36,0);c.lineTo(-23,34);c.closePath();c.fill();}
  if(icon==='speed'){
    c.shadowBlur=0;c.fillStyle='#ffce38';c.strokeStyle='#6b4918';c.lineWidth=3;
    for(const offset of [-140,0]){
      c.save();c.translate(offset,0);
    c.beginPath();c.moveTo(72,-43);c.lineTo(45,5);c.lineTo(67,5);c.lineTo(52,43);c.lineTo(95,-12);c.lineTo(73,-12);c.lineTo(88,-43);c.closePath();c.fill();c.stroke();
      c.restore();
    }
  }
 }else if(icon==='music'||icon==='no-music'||Object.hasOwn(castles,icon)){
  drawMusicArt(c,icon);
 }else if(icon==='back'){
  c.translate(384,80);c.fillStyle='#717b83';c.strokeStyle='#b8c4c3';c.lineWidth=5;
  c.beginPath();c.moveTo(-105,-45);c.lineTo(-42,-65);c.lineTo(75,-48);c.lineTo(110,0);c.lineTo(68,56);c.lineTo(-70,60);c.lineTo(-114,12);c.closePath();c.fill();c.stroke();
  c.fillStyle='#424e59';c.beginPath();c.moveTo(-105,-45);c.lineTo(-65,12);c.lineTo(68,56);c.lineTo(-70,60);c.lineTo(-114,12);c.closePath();c.fill();
  c.fillStyle='#e6ffc5';c.shadowColor='#afff80';c.shadowBlur=16;
  if(icon==='back'){c.shadowBlur=0;c.strokeStyle='#d5d0bd';c.lineWidth=13;c.beginPath();c.moveTo(43,0);c.lineTo(-43,0);c.lineTo(-12,-29);c.moveTo(-43,0);c.lineTo(-12,29);c.stroke();}
  else if(icon==='start'){c.beginPath();c.moveTo(-20,-38);c.lineTo(43,0);c.lineTo(-20,38);c.closePath();c.fill();}
  else{c.strokeStyle='#e6ffc5';c.lineWidth=14;c.beginPath();c.moveTo(-38,0);c.lineTo(-9,27);c.lineTo(45,-30);c.stroke();}
 }else if(['warriors','warrior','merge','page-next','page-prev'].includes(icon)){
  const person=(x,scale=1)=>{c.save();c.translate(x,80);c.scale(scale,scale);
   c.fillStyle='#dcb58b';c.strokeStyle='#594a3d';c.lineWidth=5;c.beginPath();c.arc(0,-43,22,0,Math.PI*2);c.fill();c.stroke();
   c.strokeStyle='#657d8c';c.lineWidth=20;c.beginPath();c.moveTo(0,-12);c.lineTo(0,28);c.moveTo(-32,10);c.lineTo(0,-7);c.lineTo(32,10);c.moveTo(-21,62);c.lineTo(0,28);c.lineTo(21,62);c.stroke();
   c.fillStyle='#bba271';c.fillRect(-18,17,36,8);c.restore();};
  if(icon==='merge'){person(343,.65);person(422,.65);c.strokeStyle='#ad803b';c.lineWidth=6;c.beginPath();c.moveTo(369,135);c.lineTo(384,146);c.lineTo(399,135);c.stroke();}
  else if(icon.startsWith('page-')){c.strokeStyle='#655642';c.lineWidth=15;c.beginPath();const d=icon==='page-next'?1:-1;c.moveTo(384-35*d,80);c.lineTo(384+35*d,80);c.lineTo(384+10*d,55);c.moveTo(384+35*d,80);c.lineTo(384+10*d,105);c.stroke();}
  else person(384);
  if(item.level>=2){c.fillStyle='#ad803b';c.font='bold 36px system-ui';c.textAlign='center';c.fillText(item.level===6?'VI':item.level===5?'V':item.level===4?'IV':item.level===3?'III':'II',384,33);}
 }else if(icon==='medkit'){
  c.fillStyle='#d5c4a1';c.strokeStyle='#655642';c.lineWidth=6;c.fillRect(315,28,138,108);c.strokeRect(315,28,138,108);
  c.strokeRect(355,12,58,16);c.fillStyle='#a43e35';c.fillRect(370,43,28,78);c.fillRect(345,68,78,28);
 }else if(icon==='weapons'){
  c.translate(384,80);c.rotate(.6);
  c.fillStyle='#c9dce5';c.strokeStyle='#526975';c.lineWidth=4;
  c.beginPath();c.moveTo(0,-69);c.lineTo(15,-43);c.lineTo(12,22);c.lineTo(-12,22);c.lineTo(-15,-43);c.closePath();c.fill();c.stroke();
  c.strokeStyle='#f5ffff';c.lineWidth=3;c.beginPath();c.moveTo(0,-54);c.lineTo(0,16);c.stroke();
  c.fillStyle='#b58b45';c.fillRect(-34,20,68,11);c.fillStyle='#654332';c.fillRect(-9,31,18,31);
  c.fillStyle='#c59e53';c.beginPath();c.arc(0,65,10,0,Math.PI*2);c.fill();
 }else if(['shield','armor','head','torso','legs'].includes(icon)){
  c.translate(384,80);c.fillStyle=item.tier===2?'#aeb8bc':'#966036';c.strokeStyle=item.tier===2?'#4b555a':'#503723';c.lineWidth=6;
  c.beginPath();
  if(icon==='head'){c.arc(0,-5,51,Math.PI,0);c.lineTo(51,38);c.lineTo(14,48);c.lineTo(14,3);c.lineTo(-14,3);c.lineTo(-14,48);c.lineTo(-51,38);c.closePath();}
  else if(icon==='legs'){c.rect(-54,-56,43,112);c.rect(11,-56,43,112);}
  else if(icon==='torso'){c.moveTo(-56,-57);c.lineTo(-24,-62);c.quadraticCurveTo(0,-27,24,-62);c.lineTo(56,-57);c.quadraticCurveTo(35,-15,58,3);c.lineTo(48,57);c.lineTo(-48,57);c.lineTo(-58,3);c.quadraticCurveTo(-35,-15,-56,-57);c.closePath();}
  else{c.moveTo(-62,-55);c.lineTo(62,-55);c.lineTo(52,22);c.lineTo(0,62);c.lineTo(-52,22);c.closePath();}
  if(icon==='shield')c.fillStyle='#98602f';
  c.fill();c.stroke();
  if(icon==='torso'){c.strokeStyle=item.tier===2?'#ddbe78':'#d0a06a';c.lineWidth=4;c.beginPath();c.moveTo(0,-20);c.lineTo(0,44);c.moveTo(-43,37);c.lineTo(43,37);c.stroke();for(const x of [-38,38]){c.fillStyle='#c6a368';c.fillRect(x-4,-47,8,14);}}
  if(icon==='shield'){c.strokeStyle='#523719';c.lineWidth=3;for(const x of [-25,0,25]){c.beginPath();c.moveTo(x,-45);c.lineTo(x,30);c.stroke();}}
 }else if(icon==='spear'){
  c.strokeStyle='#362b22';c.lineWidth=18;c.beginPath();c.moveTo(58,131);c.lineTo(270,36);c.stroke();
  c.strokeStyle='#bd8b54';c.lineWidth=11;c.stroke();
  c.fillStyle='#d7e5e8';c.strokeStyle='#637b88';c.lineWidth=4;c.beginPath();c.moveTo(313,15);c.lineTo(263,70);c.lineTo(267,39);c.lineTo(244,26);c.closePath();c.fill();c.stroke();
  c.strokeStyle='#f5f5d5';c.lineWidth=4;c.beginPath();c.moveTo(239,40);c.lineTo(250,61);c.stroke();
 }else if(icon==='mace'){
  c.translate(174,80);c.fillStyle='#afbec8';c.strokeStyle='#526675';c.lineWidth=4;
  for(let i=0;i<10;i++){const a=i*Math.PI/5;c.save();c.rotate(a);c.beginPath();c.moveTo(-13,-39);c.lineTo(0,-71);c.lineTo(13,-39);c.closePath();c.fill();c.stroke();c.restore();}
  const g=c.createRadialGradient(-18,-22,3,0,0,49);g.addColorStop(0,'#f0f7f5');g.addColorStop(.45,'#a4b7c5');g.addColorStop(1,'#455b70');c.fillStyle=g;c.beginPath();c.arc(0,0,48,0,Math.PI*2);c.fill();c.stroke();
 }else{
  c.fillStyle='#e8fbd7';c.font='700 100px system-ui';c.textAlign='center';c.textBaseline='middle';c.fillText(icon==='back'?'✕':'✓',384,80);
 }
 c.restore();
 if(item.price===undefined&&item.detail&&item.priceOnly){
  c.save();
  if(item.magic){
   c.fillStyle='#27103cf7';c.strokeStyle='#efbc6a';c.lineWidth=4;
   c.beginPath();c.roundRect(391,13,372,134,22);c.fill();c.stroke();
   c.fillStyle=item.disabled?'#ff9d9d':'#ffdf90';c.font='bold 33px system-ui';c.textBaseline='middle';
   c.fillText(item.detail,411,56,238);
   if(item.cost){drawCrystal(c,683,54,23);c.fillText(String(item.cost),715,56);}
   c.fillStyle='#fff4db';c.font='bold 29px system-ui';c.fillText(item.effect,411,104,331);
   c.restore();return;
  }
  c.fillStyle='#304d4f';c.font='700 34px system-ui';c.textAlign='left';c.textBaseline='middle';
  const lines=item.detail.split('\n'),width=Math.max(...lines.map(line=>c.measureText(line).width));
  c.font=`700 ${Math.min(34,34*338/Math.max(1,width))}px system-ui`;lines.forEach((line,i)=>c.fillText(line,420,60+i*43));c.restore();
 }
 if(item.price!==undefined){
  c.save();c.drawImage(coinImage,420,43,74,74);
  c.fillStyle='#304d4f';c.font='800 96px system-ui';c.textAlign='left';c.textBaseline='middle';c.fillText(String(item.price),505,82);
  if(item.count!==undefined){c.font='800 56px system-ui';c.textAlign='center';c.fillStyle='#304d4f';c.fillText('×'+item.count,345,82);}
  if(item.detail){c.font='700 25px system-ui';c.textAlign='left';c.fillStyle='#304d4f';c.fillText(item.detail,432,140);}
  c.restore();
 }
}

// The same crystal appears on the battlefield, in the wallet and at the market.
export function drawCrystal(c,x,y,r){
 c.save();c.translate(x,y);c.scale(r/64,r/64);
 const glass=c.createRadialGradient(-23,-26,1,0,0,63);
 ['#ffffff','#9cffff','#9063ff','#401472','#ecadff'].forEach((color,i)=>glass.addColorStop([0,.2,.52,.86,1][i],color));
 c.fillStyle=glass;c.strokeStyle='#3b145f';c.lineWidth=4;
 c.beginPath();c.arc(0,0,61,0,2*Math.PI);c.fill();c.stroke();
 c.fillStyle='#fff';c.fill(new Path2D('M10 -29 L16 -6 L34 0 L16 6 L10 29 L4 6 L-14 0 L4 -6 Z'));
 c.restore();
}
function drawRelic(c,icon){
 c.translate(384,80);c.lineWidth=6;c.strokeStyle='#34143e';
 const gold='#ffda78';
 if(icon==='magic'){drawCrystal(c,0,0,63);return;}
 if(icon==='tome'){
  c.rotate(-.18);
  for(const [offset,color] of [[9,'#ffecb7'],[0,'#5b2691']]){
   c.fillStyle=color;c.beginPath();c.roundRect(-49,offset-61,98,116,11);c.fill();c.stroke();
  }
  c.fillStyle=gold;c.fillRect(-37,-56,6,106);c.strokeStyle=gold;c.lineWidth=3;c.strokeRect(-23,-44,61,79);
  drawCrystal(c,7,-5,27);
 }else if(icon==='ward'){
  c.fillStyle='#145879';const shield=new Path2D('M0 -66 L57 -46 Q60 38 0 68 Q-60 38 -57 -46 Z');
  c.fill(shield);c.stroke(shield);c.scale(.86,.86);c.strokeStyle=gold;c.stroke(shield);
  c.fillStyle='#a3fff8';c.fill(new Path2D('M12 -37 A36 36 0 1 0 34 17 Q-13 17 12 -37'));
 }else{
  const gem=new Path2D('M-65 -19 L-35 -57 H35 L65 -19 L0 65 Z');
  c.fillStyle='#ae124d';c.fill(gem);c.stroke(gem);
  c.fillStyle='#ff719c';c.fill(new Path2D('M-59 -20 L-34 -53 H34 L59 -20 Z'));
  c.fillStyle='#fa3053';c.fill(new Path2D('M-29 -19 L0 -53 L29 -19 L0 57 Z'));
  c.fillStyle='#fff';c.fillRect(-19,-8,38,11);c.fillRect(-5,-22,11,39);
 }
}

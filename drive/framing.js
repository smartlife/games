// The target is fixed in camera space. Its shoulder span leaves room for
// the head, wrists and pelvis even on a narrow camera.
export function target(width,height) {
  const span=Math.min(height*0.405,width*0.46);
  return {span,x:width/2,y:height*0.46};
}

// Coordinates in shoulder spans, with the origin at the shoulder midpoint.
// The outside edge follows relaxed arms and the wrists at full brake.
function outline(ctx) {
  ctx.beginPath();
  ctx.moveTo(-0.15,-0.15);
  ctx.bezierCurveTo(-0.15,-0.23,-0.29,-0.24,-0.29,-0.55);
  ctx.bezierCurveTo(-0.29,-1.01,0.29,-1.01,0.29,-0.55);
  ctx.bezierCurveTo(0.29,-0.24,0.15,-0.23,0.15,-0.15);
  ctx.bezierCurveTo(0.16,-0.08,0.48,-0.13,0.578,0.04);
  ctx.bezierCurveTo(0.68,0.23,0.715,0.65,0.755,1.06);
  ctx.bezierCurveTo(0.76,1.206,0.535,1.206,0.525,1.06);
  ctx.lineTo(0.458,0.44);
  ctx.quadraticCurveTo(0.39,0.72,0.415,1.09);
  ctx.quadraticCurveTo(0,1.16,-0.415,1.09);
  ctx.quadraticCurveTo(-0.39,0.72,-0.458,0.44);
  ctx.lineTo(-0.525,1.06);
  ctx.bezierCurveTo(-0.535,1.206,-0.76,1.206,-0.755,1.06);
  ctx.bezierCurveTo(-0.715,0.65,-0.68,0.23,-0.578,0.04);
  ctx.bezierCurveTo(-0.48,-0.13,-0.16,-0.08,-0.15,-0.15);
  ctx.closePath();
}

function ring(ctx,x,y,r,color,progress=1) {
  ctx.beginPath();
  ctx.arc(x,y,r,-Math.PI/2,Math.PI*(progress*2-0.5));
  ctx.strokeStyle=color;
  ctx.stroke();
}

// Mirror the whole feed, then dim only the area outside the stationary contour.
// All four landmarks must be visible for the outline and timer to turn green.
export function framing(ctx,video,sample,missing,progress,fitted,t) {
  const w=innerWidth,h=innerHeight,vw=video.videoWidth,vh=video.videoHeight;
  if (!vw || !vh) return;
  const ready=sample?.fits && !missing.length;
  const scale=Math.min(w/vw,h/vh);
  const width=vw*scale,height=vh*scale;
  const x=(w-width)/2,y=(h-height)/2;
  const {span,x:cx,y:cy}=target(width,height);
  const mint='#56ffce', red='#ff5264', white='#fffdf3';
  ctx.fillStyle='#08142a';
  ctx.fillRect(0,0,w,h);
  ctx.save();
  ctx.translate(x,y);
  ctx.save();
  ctx.translate(width,0);
  ctx.scale(-1,1);
  ctx.drawImage(video,0,0,width,height);
  ctx.restore();
  ctx.save();
  ctx.translate(cx,cy);
  ctx.scale(span,span);
  outline(ctx);
  ctx.rect(-cx/span,-cy/span,width/span,height/span);
  ctx.fillStyle='#07132980';
  ctx.fill('evenodd');
  outline(ctx);
  ctx.lineWidth=0.037;
  ctx.strokeStyle='#06182c99';
  ctx.stroke();
  ctx.lineWidth=0.018;
  ctx.strokeStyle=ready ? mint : white;
  ctx.stroke();
  for(const [i,k] of [-1,1].entries()) {
    const side=i?'right':'left';
    if(missing.includes(side+'_shoulder')) {
      ctx.beginPath();
      ctx.moveTo(k*0.32,-0.09);
      ctx.quadraticCurveTo(k*0.565,-0.075,k*0.606,0.12);
      ctx.strokeStyle=red;
      ctx.lineWidth=0.032;
      ctx.stroke();
    }
    if(missing.includes(side+'_hip')) {
      ctx.lineWidth=0.035;
      ctx.strokeStyle=red;
      ctx.beginPath();
      ctx.moveTo(k*0.415,0.91);
      ctx.quadraticCurveTo(k*0.41,1.1,k*0.25,1.11);
      ctx.stroke();
    }
    if(missing.includes(side+'_wrist')) {
      ctx.lineWidth=0.025;
      ring(ctx,k*0.64,1.06,0.077,red);
    }
  }
  ctx.restore();
  // Project the measured shoulder span and center into the mirrored feed.
  // The amber silhouette pauses at the player, then eases into the fixed guide.
  if (!ready && sample?.zone) {
    const {left,right,centerY}=sample.zone;
    const size=(right-left)*scale/2;
    const px=width-(left+right)*scale/2, py=centerY*scale;
    const phase=(t%2.3)/2.3;
    const u=Math.min(1,Math.max(0,(phase-0.23)/0.60));
    const mix=u*u*(3-2*u);
    const r=size+(span-size)*mix;
    ctx.save();
    ctx.beginPath();
    ctx.rect(0,0,width,height);
    ctx.clip();
    ctx.translate(px+(cx-px)*mix,py+(cy-py)*mix);
    ctx.scale(r,r);
    ctx.globalAlpha=Math.min(1,phase*10,(1-phase)*6);
    outline(ctx);
    ctx.fillStyle='#ffb14e20';
    ctx.fill();
    ctx.lineWidth=span*0.012/r;
    ctx.strokeStyle='#ffaf47';
    ctx.shadowColor='#622409';
    ctx.shadowBlur=4;
    ctx.stroke();
    ctx.restore();
  }
  if(ready) {
    ctx.lineWidth=span*0.035;
    ring(ctx,cx,cy+span*0.61,span*0.16,'#091127aa');
    ring(ctx,cx,cy+span*0.61,span*0.16,mint,progress);
  }
  ctx.restore();
}

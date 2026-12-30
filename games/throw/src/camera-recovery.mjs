/** Camera framing recovery uses the same required landmarks as hand input:
 * both shoulders and the active elbow/wrist. A continuous second of missing
 * points shows the guide; a continuous second of complete tracking hides it.
 * The view fades in/out over exactly 300 ms via CSS. A second without a new
 * inference also counts as loss, so a frozen video cannot complete recovery.
 * Gameplay stays blocked from the first visible frame through the full 300 ms
 * fade out; visibility alone would unlock input while the guide is fading.
 */
export const ARM_POINT_NAMES={11:'left shoulder',12:'right shoulder',13:'left elbow',14:'right elbow',15:'left wrist',16:'right wrist'};
export function requiredArmPoints(side){return side==='L'?[11,12,13,15]:[11,12,14,16];}
export function missingArmPoints(landmarks,side,valid){
  return requiredArmPoints(side).filter(i=>{
    const p=landmarks?.[i];
    return !valid(landmarks,i)||p.x<0||p.x>1||p.y<0||p.y>1;
  });
}

export class CameraRecoveryState {
  constructor(side){this.required=requiredArmPoints(side);this.reset();}
  reset(){this.visible=false;this.blocking=false;this.hideStartedAt=null;this.missing=[...this.required];this.lastSample=null;this.changedAt=null;this.incomplete=null;}
  setMissing(missing,now){
    const incomplete=missing.length>0;
    if(incomplete!==this.incomplete){this.incomplete=incomplete;this.changedAt=now;}
    this.missing=[...missing];
  }
  start(now){this.reset();this.lastSample=now;this.setMissing(this.required,now);}
  observe(missing,now){
    if(this.lastSample!==null&&now-this.lastSample>=1000)this.setMissing(this.required,this.lastSample);
    this.lastSample=now;this.setMissing(missing,now);
  }
  update(now){
    if(this.lastSample===null)return false;
    const wasVisible=this.visible;
    if(now-this.lastSample>=1000)this.setMissing(this.required,this.lastSample);
    if(now-this.changedAt>=1000)this.visible=this.incomplete;
    if(this.visible){this.blocking=true;this.hideStartedAt=null;}
    else if(wasVisible)this.hideStartedAt=now;
    else if(this.hideStartedAt!==null&&now-this.hideStartedAt>=300){this.blocking=false;this.hideStartedAt=null;}
    return this.visible;
  }
}

export class CameraRecoveryView {
  constructor(element,video,side){
    this.element=element;this.video=video;this.state=new CameraRecoveryState(side);
    this.canvas=element.querySelector('canvas');this.ctx=this.canvas.getContext('2d');
    this.regions=[...element.querySelectorAll('[data-point]')];
    this.description=element.querySelector('[data-missing-description]');
  }
  setSide(side){
    this.stop();
    this.state=new CameraRecoveryState(side);
  }
  start(now){this.state.start(now);}
  // CSS can finish later than its nominal duration on a busy render thread.
  // Never accept input while any part of the actual fade is still visible.
  get blocking(){return this.state.blocking||Number(getComputedStyle(this.element).opacity)>0;}
  stop(){this.state.reset();this.element.classList.remove('visible');this.element.setAttribute('aria-hidden','true');}
  observe(missing,now){this.state.observe(missing,now);}
  update(now){
    const visible=this.state.update(now);
    this.element.classList.toggle('visible',visible);this.element.setAttribute('aria-hidden',String(!visible));
    for(const region of this.regions)region.classList.toggle('missing',this.state.missing.includes(Number(region.dataset.point)));
    const description=this.state.missing.length?'Bring into view: '+this.state.missing.map(i=>ARM_POINT_NAMES[i]).join(', '):'Arm visible — hold this position';
    if(this.description.textContent!==description)this.description.textContent=description;
    // Keep painting during the fade out; the camera preview uses contain-fit so
    // portrait and landscape displays never crop a required hand off-screen.
    if(!visible&&now-this.state.changedAt>1400)return;
    if(this.video.readyState<2||!this.video.videoWidth)return;
    const w=this.element.clientWidth,h=this.element.clientHeight;
    if(this.canvas.width!==w||this.canvas.height!==h){this.canvas.width=w;this.canvas.height=h;}
    const scale=Math.min(w/this.video.videoWidth,h/this.video.videoHeight);
    const vw=this.video.videoWidth*scale,vh=this.video.videoHeight*scale;
    this.ctx.clearRect(0,0,w,h);this.ctx.save();this.ctx.translate(w,0);this.ctx.scale(-1,1);
    this.ctx.drawImage(this.video,(w-vw)/2,(h-vh)/2,vw,vh);this.ctx.restore();
  }
}

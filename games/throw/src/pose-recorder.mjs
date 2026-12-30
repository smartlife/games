/** Bounded, local-only JSON capture of inference input and gameplay context.
 * No camera pixels or audio are recorded. Null landmarks preserve tracking gaps.
 */
export class PoseRecorder {
  constructor(maxFrames=1800){this.maxFrames=maxFrames;this.active=false;this.frames=[];}
  start(now,metadata){this.started=now;this.metadata=metadata;this.frames=[];this.active=true;}
  capture(now,frame){
    if(!this.active)return false;
    this.frames.push(structuredClone({timeMs:now-this.started,...frame}));
    return this.frames.length>=this.maxFrames;
  }
  stop(){this.active=false;return {format:'throw-fight-pose-track',version:1,...this.metadata,frames:this.frames};}
}

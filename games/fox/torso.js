import { readBody, CONTROL_POINTS } from '../../engine/upperBody.js';

// Detector coordinates can extend outside the camera. The CSS preview crop
// does not limit the usable camera area in Fox.
export function inside(x,y,[width,height]) {
  return x>=0 && x<=width && y>=0 && y<=height;
}

// Require both hips and both shoulders in the current sample. Measuring the
// vertical span of their midpoints avoids yaw-dependent shoulder foreshortening.
export function torsoHeight(points) {
  const joints=['left_shoulder','right_shoulder','left_hip','right_hip'].map(name=>points.get(name));
  if(!joints.every(p=>p?.score>=.3))return null;
  const [l,r,a,b]=joints;
  const height=(a.y+b.y-l.y-r.y)/2;
  return height>=12 ? height : null;
}

// Keep wrist sensitivity close to the reference track's median width/height
// ratio. Only wrists may use a cached scale or the pre-calibration fallback.
export const wristScale=.60;
export function readFox(pose,previous,video) {
  const keypoints=(pose?.keypoints??[]).filter(p=>inside(p.x,p.y,video));
  const points=new Map(keypoints.map(p=>[p.name,p]));
  const height=torsoHeight(points);
  const shoulders=['left_shoulder','right_shoulder'].map(name=>points.get(name));
  const calibrated=height??previous?.height;
  if(!calibrated){
    const sample=readBody({keypoints},previous);
    if(sample.body)sample.body.elbowDirections=[null,null];
    return sample;
  }
  const current=shoulders.every(p=>p?.score>=.3);
  const reference=current ? {height:calibrated,shoulders,center:(shoulders[0].x+shoulders[1].x)/2} : previous;
  const scale=wristScale*calibrated;
  const accepted=name=>points.get(name)?.score>=.3?points.get(name):null;
  const wrists=['left_wrist','right_wrist'].map(accepted);
  const elbows=['left_elbow','right_elbow'].map(accepted);
  const body={reference,wrists,torsoHeight:height,
    points:wrists.map((p,i)=>p&&({x:(reference.center-p.x)/scale,y:(p.y-reference.shoulders[i].y)/scale})),
    elbowDirections:elbows.map((p,i)=>height&&p&&({x:(shoulders[i].x-p.x)/height,y:(p.y-shoulders[i].y)/height}))
  };
  return {body,missing:CONTROL_POINTS.filter(name=>!accepted(name))};
}

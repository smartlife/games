/** Adult anthropometric starting prior, separate from the stylized game rig.
 * Segment/stature ratios: I. P. Herman, Physics of the Human Body, Table 1.6.
 * https://dspace.mchs.mw/api/core/bitstreams/a257c30c-03f6-4de4-a47c-a546a4dc3ee8/content
 * Upper arm .186H and forearm .146H are also described at:
 * https://bmedesign.engr.wisc.edu/projects/s20/forearm_trainer/file/view/dc37641a-5f12-440b-806e-1f6e0f1eab8c/CFT-Final_Report.pdf
 * Torso .288H is an engineering shoulder-to-hip approximation (.818-.530).
 * These population averages are initialization, not measured personal anatomy;
 * skin landmarks do not coincide exactly with the anatomical joint centers. */
export const HUMAN_RATIOS=Object.freeze({torso:.288,shoulderWidth:.259,upperArm:.186,forearm:.146,thigh:.245,shin:.246});
export function humanLengths(height=1.75,ratios={}){
 if(!Number.isFinite(height)||height<=0)throw Error('Human height must be positive');
 const values={...HUMAN_RATIOS,...ratios};
 for(const [name,value] of Object.entries(values))if(!Number.isFinite(value)||value<=0)throw Error('Invalid human proportion: '+name);
 return Object.fromEntries(Object.entries(values).map(([key,value])=>[key,value*height]));
}

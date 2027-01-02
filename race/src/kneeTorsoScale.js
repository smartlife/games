/** Shared asymmetric torso EMA, updated once per processed video sample. */
export class KneeTorsoScale {
  constructor({torsoLengthenTau=.5,torsoShortenTau=2}={}) {
    this.lengthenTau=torsoLengthenTau;this.shortenTau=torsoShortenTau;this.reset();
  }
  reset() { this.value=null;this.updatedAt=null; }
  seed(observed,time) {
    if(this.value===null&&Number.isFinite(observed)&&observed>0&&Number.isFinite(time)){
      this.value=observed;this.updatedAt=time;
    }
    return this.value;
  }
  update(observed,time) {
    if(this.value===null)return this.seed(observed,time);
    if(!Number.isFinite(observed)||observed<=0||!Number.isFinite(time)||time<=this.updatedAt)return this.value;
    const tau=observed>this.value?this.lengthenTau:this.shortenTau;
    this.value+=(observed-this.value)*(-Math.expm1(-(time-this.updatedAt)/tau));
    this.updatedAt=time;return this.value;
  }
}

// The visible 32-sided shield and swept projectile query share this XY outline.
import {SHIELD} from './shop.mjs';
export const SHIELD_OUTLINE=Object.freeze(Array.from({length:32},(_,i)=>[Math.cos(i*Math.PI/16)*SHIELD.rx,Math.sin(i*Math.PI/16)*SHIELD.ry]));
export function firstShieldHit(a,b,polygon,radius){
 if(!polygon?.length)return null;
 const dx=b.x-a.x,dy=b.y-a.y;let best=Infinity,contact=null,inside=false;
 for(let i=0,j=polygon.length-1;i<polygon.length;j=i++){
  const p=polygon[i],q=polygon[j];
  if((p.y>a.y)!==(q.y>a.y)&&a.x<(q.x-p.x)*(a.y-p.y)/(q.y-p.y)+p.x)inside=!inside;
 }
 const accept=(t,p)=>{if(t>=0&&t<=1&&t<best){best=t;contact=p;}};
 for(let i=0;i<polygon.length;i++){
  const p=polygon[i],q=polygon[(i+1)%polygon.length],ex=q.x-p.x,ey=q.y-p.y,len=Math.hypot(ex,ey);
  const ux=ex/len,uy=ey/len,nx=-uy,ny=ux;
  const distance=(a.x-p.x)*nx+(a.y-p.y)*ny,rate=dx*nx+dy*ny;
  const along=(a.x-p.x)*ux+(a.y-p.y)*uy;
  const closest=Math.max(0,Math.min(len,along));
  if(Math.hypot(a.x-p.x-ux*closest,a.y-p.y-uy*closest)<=radius)accept(0,{x:p.x+ux*closest,y:p.y+uy*closest});
  if(Math.abs(rate)>1e-12)for(const sign of [-1,1]){
   const t=(sign*radius-distance)/rate,k=along+t*(dx*ux+dy*uy);
   if(k>=0&&k<=len)accept(t,{x:p.x+ux*k,y:p.y+uy*k});
  }
  const x=a.x-p.x,y=a.y-p.y,A=dx*dx+dy*dy,B=2*(x*dx+y*dy),C=x*x+y*y-radius*radius,D=B*B-4*A*C;
  if(A>1e-12&&D>=0)accept((-B-Math.sqrt(D))/(2*A),{...p});
 }
 if(inside)accept(0,{...a});
 return Number.isFinite(best)?{t:best,position:{x:a.x+dx*best,y:a.y+dy*best},point:contact}:null;
}

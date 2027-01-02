/** Inverse standard-normal CDF. Open endpoints avoid infinite launch values. */
export function normalQuantile(probability){
  const p=Math.max(1e-12,Math.min(1-1e-12,probability));
  // Invert a standard normal CDF approximation with a fixed bisection budget.
  const cdf=x=>{
    const a=Math.abs(x),t=1/(1+.2316419*a);
    const tail=Math.exp(-a*a/2)/Math.sqrt(2*Math.PI)*t*(.319381530+t*(-.356563782+t*(1.781477937+t*(-1.821255978+t*1.330274429))));
    return x<0?tail:1-tail;
  };
  let low=-8,high=8;
  for(let i=0;i<48;i++){const mid=(low+high)/2;if(cdf(mid)<p)low=mid;else high=mid;}
  return (low+high)/2;
}
export const NORMAL_95=normalQuantile(.95);

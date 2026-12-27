import type { Circle, Point, Size } from './types';

export interface DetectionImage extends Size { data: Uint8ClampedArray; hint?: Point }
export interface CircleCandidate {
  circle: Circle;
  contour: Point[];
  support: number;
  residual: number;
  score: number;
}
export interface DetectionResult { candidates: CircleCandidate[]; reason: 'found' | 'no-edge' | 'no-circle' }
type Edge = { x: number; y: number; nx: number; ny: number; strength: number };
const bound = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n));

/** Geometry proposal only. RGB processing here NEVER supplies measurement pixels. */
function gradients(image: DetectionImage) {
  const { width: w, height: h, data } = image;
  const blurred = new Float32Array(w * h * 3);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) for (let c = 0; c < 3; c++) {
    let sum = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const p = ((y + dy) * w + x + dx) * 4, alpha = data[p + 3] / 255;
      sum += data[p + c] * alpha + 255 * (1 - alpha);
    }
    blurred[(y * w + x) * 3 + c] = sum / 9;
  }
  const gx = new Float32Array(w * h), gy = new Float32Array(w * h), magnitude = new Float32Array(w * h);
  const values: number[] = [];
  for (let y = 3; y < h - 3; y++) for (let x = 3; x < w - 3; x++) {
    let best = 0, bx = 0, by = 0;
    for (let c = 0; c < 3; c++) {
      const at = (dx: number, dy: number) => blurred[((y + dy) * w + x + dx) * 3 + c];
      const vx = (-at(-1,-1) + at(1,-1) - 2*at(-1,0) + 2*at(1,0) - at(-1,1) + at(1,1))/4;
      const vy = (-at(-1,-1) - 2*at(0,-1) - at(1,-1) + at(-1,1) + 2*at(0,1) + at(1,1))/4;
      const m = Math.hypot(vx, vy);
      if (m > best) { best = m; bx = vx; by = vy; }
    }
    const p = y * w + x; gx[p] = bx; gy[p] = by; magnitude[p] = best;
    if (best > 1) values.push(best);
  }
  values.sort((a,b)=>a-b);
  const threshold = Math.max(4, Math.min(24, (values[Math.floor(values.length * .85)] ?? 0) * .5));
  const edges: Edge[] = [];
  for (let y = 3; y < h - 3; y++) for (let x = 3; x < w - 3; x++) {
    const p = y*w+x, m = magnitude[p];
    if (m < threshold) continue;
    const nx = gx[p]/m, ny = gy[p]/m;
    const p1 = Math.round(y+ny)*w+Math.round(x+nx), p2 = Math.round(y-ny)*w+Math.round(x-nx);
    if (m < magnitude[p1] || m < magnitude[p2]) continue;
    edges.push({x:x+.5,y:y+.5,nx,ny,strength:m});
  }
  if (edges.length > 22000) { edges.sort((a,b)=>b.strength-a.strength); edges.length=22000; }
  return { gx, gy, magnitude, threshold, edges };
}

function fit(points: Point[]): { cx:number; cy:number; r:number } | null {
  if (points.length < 12) return null;
  const ox=points.reduce((s,p)=>s+p.x,0)/points.length, oy=points.reduce((s,p)=>s+p.y,0)/points.length;
  const rows = [[0,0,0,0],[0,0,0,0],[0,0,0,0]];
  for(const p of points){const x=p.x-ox,y=p.y-oy,v=[x,y,1],z=-(x*x+y*y);for(let i=0;i<3;i++){for(let j=0;j<3;j++)rows[i][j]+=v[i]*v[j];rows[i][3]+=v[i]*z;}}
  for(let i=0;i<3;i++){
    let k=i;for(let j=i+1;j<3;j++)if(Math.abs(rows[j][i])>Math.abs(rows[k][i]))k=j;
    [rows[i],rows[k]]=[rows[k],rows[i]];if(Math.abs(rows[i][i])<1e-8)return null;
    const d=rows[i][i];for(let j=i;j<4;j++)rows[i][j]/=d;
    for(let k2=0;k2<3;k2++)if(k2!==i){const f=rows[k2][i];for(let j=i;j<4;j++)rows[k2][j]-=f*rows[i][j];}
  }
  const cx=-rows[0][3]/2,cy=-rows[1][3]/2,r2=cx*cx+cy*cy-rows[2][3];
  return r2>0?{cx:cx+ox,cy:cy+oy,r:Math.sqrt(r2)}:null;
}

/** Inverse mapping includes the independent X/Y resize factors and pixel-edge origin. */
export function mapCandidate(candidate: CircleCandidate, reduced: Size, original: Size): CircleCandidate {
  const sx=original.width/reduced.width,sy=original.height/reduced.height;
  const circle:Circle={shape:'circle',cx:candidate.circle.cx*sx,cy:candidate.circle.cy*sy,r:candidate.circle.r*Math.min(sx,sy)};
  // Approximate contours are evidence, not a pixel mask. Never silently clip the radius.
  return {...candidate,circle,contour:candidate.contour.map(p=>({x:p.x*sx,y:p.y*sy}))};
}

/** Bounded RGB edge/gradient voting, radial contour search and least-squares fit.
 * No cyan threshold, object labels, trained model, network or per-photo coordinates.
 * A circle is a geometric candidate only; the user must identify the material.
 */
export function detectCircles(image: DetectionImage): DetectionResult {
  const {width:w,height:h,data}=image;
  if(!Number.isSafeInteger(w)||!Number.isSafeInteger(h)||w<24||h<24||w>512||h>512||data.length!==w*h*4)throw new Error('Invalid detection image');
  const hint=image.hint;
  if(hint&&(!Number.isFinite(hint.x)||!Number.isFinite(hint.y)||hint.x<0||hint.y<0||hint.x>w||hint.y>h))throw new Error('Invalid hint');
  const g=gradients(image);
  if(g.edges.length<24)return{candidates:[],reason:'no-edge'};
  const step=2,aw=Math.ceil(w/step),ah=Math.ceil(h/step),seed: {cx:number;cy:number;r:number;votes:number}[]=[];
  const maxR=Math.floor(Math.min(w,h)*.49),minR=Math.max(8,Math.round(Math.min(w,h)*.025));
  for(let r=minR;r<=maxR;r+=3){
    const votes=new Uint16Array(aw*ah);
    for(const e of g.edges)for(const sign of [-1,1]){
      const cx=e.x+e.nx*r*sign,cy=e.y+e.ny*r*sign;
      if(cx<r||cy<r||cx>w-r||cy>h-r)continue;
      if(hint&&Math.hypot(cx-hint.x,cy-hint.y)>Math.max(6,r*.28))continue;
      const p=Math.floor(cy/step)*aw+Math.floor(cx/step);votes[p]++;
    }
    const peaks:typeof seed=[];
    for(let y=Math.ceil(r/step);y<Math.floor((h-r)/step);y++)for(let x=Math.ceil(r/step);x<Math.floor((w-r)/step);x++){
      let sum=0;for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++)sum+=votes[(y+dy)*aw+x+dx]??0;
      if(sum<8)continue;
      if(peaks.length>=8&&sum<=peaks[peaks.length-1].votes)continue;
      if(peaks.some(p=>Math.hypot(p.cx-(x+.5)*step,p.cy-(y+.5)*step)<6&&p.votes>=sum))continue;
      peaks.push({cx:(x+.5)*step,cy:(y+.5)*step,r,votes:sum});peaks.sort((a,b)=>b.votes-a.votes);peaks.length=Math.min(8,peaks.length);
    }
    seed.push(...peaks);
  }
  seed.sort((a,b)=>b.votes/Math.sqrt(b.r)-a.votes/Math.sqrt(a.r));
  const unique:typeof seed=[];
  for(const s of seed){if(!unique.some(p=>Math.hypot(p.cx-s.cx,p.cy-s.cy)<Math.max(6,s.r*.15)&&Math.abs(p.r-s.r)<s.r*.2))unique.push(s);if(unique.length===70)break;}
  const candidates:CircleCandidate[]=[];
  for(const start of unique){
    let circle={...start};let points:Point[]=[];let strengths:number[]=[];
    for(let iteration=0;iteration<2;iteration++){
      points=[];strengths=[];
      for(let i=0;i<72;i++){
        const angle=i*Math.PI*2/72,nx=Math.cos(angle),ny=Math.sin(angle);let best=0,point:Point|null=null,mag=0;
        const reach=iteration===0?.25:.18;
        for(let d=circle.r*(1-reach);d<=circle.r*(1+reach);d+=.8){
          const x=Math.floor(circle.cx+nx*d),y=Math.floor(circle.cy+ny*d);
          if(x<3||y<3||x>=w-3||y>=h-3)continue;
          const p=y*w+x,m=g.magnitude[p],alignment=m?Math.abs((g.gx[p]*nx+g.gy[p]*ny)/m):0;
          if(alignment<.7||m<g.threshold)continue;
          const value=Math.min(m,40)*alignment*Math.exp(-Math.pow((d-circle.r)/(circle.r*.2),2));
          if(value>best){best=value;mag=m;point={x:x+.5,y:y+.5};}
        }
        if(point){points.push(point);strengths.push(mag);}
      }
      const next=fit(points);if(!next)break;
      if(Math.hypot(next.cx-start.cx,next.cy-start.cy)>start.r*.3||next.r<start.r*.65||next.r>start.r*1.35)break;
      circle={...next,votes:start.votes};
    }
    const limit=Math.min(circle.cx,circle.cy,w-circle.cx,h-circle.cy);
    if(circle.r>limit||circle.r<minR)continue;
    const supporting=points.filter(p=>Math.abs(Math.hypot(p.x-circle.cx,p.y-circle.cy)-circle.r)<=Math.max(2,circle.r*.12));
    const support=supporting.length/72;
    const residual=points.length?Math.sqrt(points.reduce((s,p)=>s+Math.pow(Math.hypot(p.x-circle.cx,p.y-circle.cy)-circle.r,2),0)/points.length)/circle.r:1;
    if(support<.65||residual>.16)continue;
    const contrast=strengths.reduce((s,v)=>s+Math.min(v,40),0)/Math.max(1,strengths.length);
    const score=support*(1-bound(residual/.25,0,.9))*(.65+.35*Math.min(1,contrast/20));
    const item:CircleCandidate={circle:{shape:'circle',cx:circle.cx,cy:circle.cy,r:circle.r},contour:points,support,residual,score};
    if(!candidates.some(p=>Math.hypot(p.circle.cx-circle.cx,p.circle.cy-circle.cy)<circle.r*.35&&Math.abs(p.circle.r-circle.r)<circle.r*.35))candidates.push(item);
  }
  candidates.sort((a,b)=>b.score-a.score);
  return {candidates:candidates.slice(0,5),reason:candidates.length?'found':'no-circle'};
}

// Page coordinates: the page is scaled to A units wide and deskewed by `angle` about its centre.
const A=1700;
const median=a=>a.length?[...a].sort((x,y)=>x-y)[a.length>>1]:0;

function binarise(img){
  const {width:W,height:H,data:d}=img,g=new Float32Array(W*H),out=new Uint8Array(W*H),I=new Float64Array((W+1)*(H+1));
  for(let i=0;i<W*H;i++)g[i]=.3*d[4*i]+.59*d[4*i+1]+.11*d[4*i+2];
  for(let y=0;y<H;y++){let s=0;for(let x=0;x<W;x++){s+=g[y*W+x];I[(y+1)*(W+1)+x+1]=I[y*(W+1)+x+1]+s}}
  const r=30;
  for(let y=0;y<H;y++){const a=Math.max(0,y-r),b=Math.min(H,y+r);for(let x=0;x<W;x++){
    const c=Math.max(0,x-r),e=Math.min(W,x+r),m=(I[b*(W+1)+e]-I[a*(W+1)+e]-I[b*(W+1)+c]+I[a*(W+1)+c])/((b-a)*(e-c));
    out[y*W+x]=(g[y*W+x]<m*.85||g[y*W+x]<70)?1:0}}
  return{W,H,b:out};
}

function skew({W,H,b}){
  const pts=[];for(let y=0;y<H;y++)for(let x=2;x<W-6;x+=5){const i=y*W+x;if(b[i]&&b[i-2]&&b[i+2]&&b[i+5])pts.push(x-W/2,y)}
  const score=t=>{const h=new Float64Array(H+400);for(let i=0;i<pts.length;i+=2){const y=Math.round(pts[i+1]-pts[i]*t)+200;if(y>=0&&y<h.length)h[y]++}let s=0;for(const v of h)s+=v*v;return s};
  let best=0,bs=score(0)*1.002;
  for(const [span,st] of [[4,.25],[.25,.05]]){const c=best;for(let a=c-span;a<=c+span+1e-9;a+=st){const s=score(Math.tan(a*Math.PI/180));if(s>bs){bs=s;best=a}}}
  return Math.abs(best)<.04?0:best;
}

function findStaves({W,H,b}){
  const minRun=Math.round(W*.018),h=new Float64Array(H);
  for(let y=0;y<H;y++){let run=0;for(let x=0;x<=W;x++){if(x<W&&b[y*W+x])run++;else{if(run>=minRun)h[y]+=run;run=0}}}
  const thr=W*.09,L=[];
  // Average only the peak rows, so a beam touching the line does not pull its position away.
  for(let y=0;y<H;y++)if(h[y]>thr){let e=y;while(e<H&&h[e]>thr)e++;const v=Math.max(...h.slice(y,e));let a=0,m=0;for(let k=y;k<e;k++)if(h[k]>v*.7){a+=h[k];m+=h[k]*k}L.push({y:m/a,v});y=e}
  const near=(y,t)=>{let k=null;for(const l of L)if(Math.abs(l.y-y)<=t&&(!k||l.v>k.v))k=l;return k};
  const C=[];
  for(const a of L)for(const c of L){const d=c.y-a.y;if(d<6||d>45)continue;const g=[a,c];
    for(let k=2;k<5;k++){const n=near(g[k-1].y+d,Math.max(1.6,d*.14));if(!n||g.includes(n))break;g.push(n)}
    if(g.length===5){const m=Math.min(...g.map(l=>l.v));C.push({y0:g[0].y,y4:g[4].y,sp:(g[4].y-g[0].y)/4,ys:g.map(l=>l.y),q:m})}}
  C.sort((p,q)=>q.q-p.q);const S=[];
  for(const c of C)if(!S.some(s=>c.y0<s.y4+s.sp&&c.y4>s.y0-s.sp))S.push(c);
  const typ=median(S.map(s=>s.sp));
  return S.filter(s=>s.sp>typ*.6&&s.sp<typ*1.6).sort((p,q)=>p.y0-q.y0).filter(s=>{
    let from=-1,last=-1,best=[0,0];const gap=s.sp*3;
    for(let x=0;x<W;x++){let n=0;for(const y of s.ys){const r=Math.round(y);for(let k=-2;k<=2;k++)if(b[(r+k)*W+x]){n++;break}}
      if(n>=4){if(from<0||x-last>gap)from=x;last=x;if(last-from>best[1]-best[0])best=[from,last]}}
    [s.x0,s.x1]=best;return s.x1-s.x0>s.sp*8});
}

function barlines({W,H,b},s,multi){
  const {y0,y4,sp,x0,x1,ys}=s,out=[],dark=(x,a,c)=>{let n=0,t=0;for(let y=Math.round(a);y<=Math.round(c);y++){t++;if(y>=0&&y<H&&(b[y*W+x]||b[y*W+x+1]||b[y*W+x-1]))n++}return t?n/t:0};
  // Longest vertical ink run beside a line: a notehead or beam gives over half a space, a staff line or repeat dot less.
  const side=x=>{let n=0,m=0;for(let y=Math.round(y0-sp*.6);y<=y4+sp*.6;y++){n=b[y*W+x]?n+1:0;if(n>m)m=n}return m/sp};
  // Hollow noteheads: share of ink inside any one space, away from the staff lines.
  const hollow=x=>{let m=0;for(let i=0;i<4;i++){let n=0,t=0;for(let y=Math.round(ys[i]+sp*.2);y<=ys[i+1]-sp*.2;y++){t++;n+=b[y*W+x]}m=Math.max(m,n/t)}return m};
  // Repeat dots: one small blob in each of the two middle spaces, nothing in the outer two.
  const dots=(from,dir)=>{
    const blob=i=>{let l=0,h=0,n=0;for(let k=Math.round(sp*.15);k<=sp*1.35;k++){const x=from+dir*k;if(x<0||x>=W)break;let v=0;for(let y=Math.round(ys[i]+sp*.25);y<=ys[i+1]-sp*.25;y++)v+=b[y*W+x];if(v>sp*.12){if(!l)l=k;h=k;n++}}return{l,h,n}};
    const p=blob(1),q=blob(2),o=blob(0),z=blob(3);
    return p.n>=sp*.2&&q.n>=sp*.2&&p.n<sp*.75&&q.n<sp*.75&&Math.abs(p.l-q.l)<sp*.25&&Math.abs(p.h-q.h)<sp*.25&&o.n<sp*.15&&z.n<sp*.15};
  const runs=[];
  for(let x=Math.round(x0+sp*2);x<=Math.min(W-2,x1+3);x++)if(dark(x,y0,y4)>=.96){const r=runs[runs.length-1];if(r&&x-r[1]<=1)r[1]=x;else runs.push([x,x])}
  const groups=[];
  for(const r of runs){const g=groups[groups.length-1];if(g&&r[0]-g[1]<sp*.8)g[1]=r[1];else groups.push([...r])}
  for(const [a,c] of groups){
    const w=c-a,m=runs.find(r=>r[0]>=a),x=Math.round((m[0]+m[1])/2);
    if(w>sp*2.2)continue;
    if(dark(x,y0-sp*.95,y0-sp*.4)>.25)continue;
    if(!multi&&dark(x,y4+sp*.4,y4+sp*.95)>.25)continue;
    let ink=0;for(const o of [.2,.28,.36]){const d=Math.max(2,Math.round(sp*o));if(a-d>0)ink=Math.max(ink,side(a-d));if(c+d<W&&c<x1-sp)ink=Math.max(ink,side(c+d))}
    if(ink>(w>sp*.6?1.2:.6))continue;
    if(w<=sp*.6&&[.2,.28].some(o=>{const d=Math.max(2,Math.round(sp*o));return hollow(a-d)>.4||c+d<W&&c<x1-sp&&hollow(c+d)>.4}))continue;
    if(!out.length||c-out[out.length-1].c>sp*1.5)out.push({a,c,en:w>sp*.3&&dots(a,-1),st:w>sp*.3&&dots(c,1)});
  }
  return out;
}

// Ending brackets: a long thin straight line above the staff with a hook down at its left end.
function brackets({W,b},s,top){
  const {y0,sp,x0,x1}=s,out=[],on=(x,y)=>b[y*W+x]||b[(y+1)*W+x];
  for(let y=Math.max(1,Math.round(top));y<y0-sp*.9;y++)for(let x=Math.round(x0),a=-1,miss=0;x<=x1+2;x++){
    if(x<=x1&&on(x,y)){if(a<0)a=x;miss=0;continue}
    if(a<0)continue;if(x<=x1&&++miss<3)continue;
    const e=x-miss,from=a;a=-1;miss=0;if(e-from<sp*4)continue;
    const t=Math.round(sp*.35);let clear=0,n=0;for(let k=from+t;k<e-t;k+=2){n++;if(!b[(y-t)*W+k]&&!b[(y+1+t)*W+k])clear++}
    if(clear<n*.75)continue;
    let hook=0;for(let k=from-2;k<=from+sp*.3;k++){let h=0;while(h<sp*3&&(b[(y+h)*W+k]||b[(y+h)*W+k+1]))h++;hook=Math.max(hook,h)}
    if(hook<sp*.7)continue;
    if(!out.some(o=>Math.abs(o.x0-from)<sp&&Math.abs(o.y-y)<sp))out.push({x0:from,x1:e,y});
  }
  return out.sort((p,q)=>p.x0-q.x0);
}

function repeats(s,bars,br){
  const {sp,x0,x1}=s,marks=[],keep=[];
  for(const k of bars){
    if(k.en)marks.push({x:k.a-sp,t:'end'});if(k.st)marks.push({x:k.c+sp,t:'start'});
    if(k.st&&!k.en){if(k.a-x0>sp*6.5)keep.push(k.a-sp*.3)}else keep.push(k.c);
  }
  return{bars:keep,marks,br};
}

function detectRows(m){
  const {W,H,b}=m,S=findStaves(m),G=[];
  for(const s of S){const g=G[G.length-1],p=g&&g[g.length-1];let join=false;
    if(p&&s.y0-p.y4<p.sp*16)for(let x=Math.round(Math.max(1,p.x0-p.sp*2));x<=p.x0+p.sp&&!join;x++){let n=0,t=0;for(let y=Math.round(p.y4);y<=s.y0;y++){t++;if(b[y*W+x]||b[y*W+x+1]||b[y*W+x-1])n++}join=n/t>.96}
    join?g.push(s):G.push([s])}
  const ink=(y,x0,x1)=>{let n=0;for(let x=Math.round(x0);x<x1;x++)n+=b[y*W+x];return n};
  const cut=(from,to,x0,x1)=>{from=Math.max(0,Math.round(from));to=Math.min(H-1,Math.round(to));let best=null,run=null,min=[1e9,from];
    for(let y=from;y<=to;y++){const n=ink(y,x0,x1);if(n<min[0])min=[n,y];if(n<=1){run=run||[y,y];run[1]=y;if(!best||run[1]-run[0]>best[1]-best[0])best=[...run]}else run=null}
    return best&&best[1]-best[0]>=2?(best[0]+best[1])/2:min[1]};
  // An ending bracket belongs to the staff below it, so the cut between two lines goes above it.
  const br=G.map((g,i)=>brackets(m,g[0],G[i-1]?Math.max(G[i-1].at(-1).y4+g[0].sp,g[0].y0-g[0].sp*12):g[0].y0-g[0].sp*9)),between=i=>{const p=G[i-1].at(-1),a=G[i][0];return cut(p.y4+p.sp,Math.max(p.y4+p.sp*1.5,Math.min(a.y0-a.sp,...br[i].map(q=>q.y-a.sp*.3))),Math.min(p.x0,a.x0),Math.max(p.x1,a.x1))};
  return G.map((g,i)=>{const a=g[0],z=g[g.length-1],sp=median(g.map(s=>s.sp)),x0=Math.min(...g.map(s=>s.x0)),x1=Math.max(...g.map(s=>s.x1)),pv=G[i-1]&&G[i-1].at(-1),nx=G[i+1]&&G[i+1][0];
    let top=pv&&a.y0-pv.y4<sp*22?between(i):null,bot=nx&&nx.y0-z.y4<sp*22?between(i+1):null;
    if(top==null){top=Math.max(0,a.y0-sp*8);let blank=0;for(let y=Math.round(Math.min(a.y0-sp*3,...br[i].map(q=>q.y)));y>top;y--){blank=ink(y,x0,x1)<=1?blank+1:0;if(blank>sp*2.2){top=y+blank/2;break}}}
    if(bot==null){bot=Math.min(H,z.y4+sp*8);let blank=0;for(let y=Math.round(z.y4+sp*3);y<bot;y++){blank=ink(y,x0,x1)<=1?blank+1:0;if(blank>sp*2.2){bot=y-blank/2;break}}}
    // Ink per 3-unit column without the staff lines, so a long measure can be split between notes.
    const L=Math.max(0,x0-sp*(g.length>1?2:.6)),Rt=Math.min(W,x1+sp*.4),T=Math.max(top,a.y0-sp*12),B=Math.min(bot,z.y4+sp*9),ls=g.flatMap(s=>s.ys),prof=[],hi=[],lo=[];
    const ys=[];for(let y=Math.round(T);y<Math.min(H,B);y++)if(!ls.some(l=>Math.abs(l-y)<=sp*.2))ys.push(y);
    for(let x=L;x<Rt;x+=3){let n=0,h=null,l=null;const c=Math.min(W-1,Math.round(x));for(const y of ys)if(b[y*W+c]){n++;if(b[(y+1)*W+c]){h??=y;l=y+1}}prof.push(n);hi.push(h);lo.push(l)}
    return{prof,hi,lo,sp,y0:a.y0,y1:z.y4,top:Math.max(top,a.y0-sp*12),bottom:Math.min(bot,z.y4+sp*9),left:Math.max(0,x0-sp*(g.length>1?2:.6)),right:Math.min(W,x1+sp*.4),...repeats(a,g.map(s=>barlines(m,s,g.length>1)).reduce((p,q)=>p.filter(x=>q.some(z=>Math.abs(z.c-x.c)<sp*.6))),br[i])}});
}

// Order in which the measures are played. Each measure is a Set of marks.
function unroll(M){
  const out=[],done=new Set;let i=0,start=0,pass=1,jumped=false;
  while(i<M.length&&out.length<5000){
    const m=M[i],p=jumped?2:pass;
    if(m.has('start')&&start!==i){start=i;pass=1}
    if(m.has('v1')&&!m.has('v2')&&p>1||m.has('v2')&&!m.has('v1')&&p<2&&M.slice(start,i).some(k=>k.has('v1'))){i++;continue}
    out.push(i);
    if(m.has('end')&&!jumped){if(!done.has(i)){done.add(i);pass=2;i=start;continue}start=i+1;pass=1}
    else if(m.has('v2')&&!M[i+1]?.has('v2')){start=i+1;pass=1}
    if(jumped&&m.has('fine'))break;
    if(jumped&&m.has('tocoda')){const c=M.findIndex((k,j)=>j>i&&k.has('coda'));if(c>0){i=c;continue}}
    if(!jumped&&(m.has('dc')||m.has('ds'))){const s=m.has('ds')?M.findIndex(k=>k.has('segno')):0;jumped=true;i=Math.max(0,s);continue}
    i++;
  }
  return out;
}

// First and second endings count only as a pair: a bracket right after a repeat end, and one that began shortly before it.
function endings(rows){
  const F=[],at=(r,x)=>F.findIndex(m=>m.r===r&&x>=m.x0&&x<m.x1);
  for(const r of rows){const e=[r.left,...r.bars.filter(b=>b<r.right-r.sp*1.6),r.right];for(let j=1;j<e.length;j++)F.push({r,x0:e[j-1],x1:e[j],end:r.marks.some(k=>k.t==='end'&&k.x>=e[j-1]&&k.x<e[j])})}
  const B=rows.flatMap(r=>(r.br||[]).map(q=>({from:at(r,q.x0+r.sp*1.5),to:at(r,Math.min(q.x1-r.sp,r.right-1))}))).filter(q=>q.from>=0&&q.to>=q.from);
  const put=(i,t)=>F[i].r.marks.push({x:(F[i].x0+F[i].x1)/2,t});
  for(const q of B){if(!F[q.from-1]?.end)continue;const one=B.filter(p=>p.from<q.from&&p.from>q.from-9&&!F.slice(p.from,q.from-1).some(m=>m.end)).pop();if(!one)continue;
    for(let i=one.from;i<q.from;i++)put(i,'v1');for(let i=q.from;i<=q.to;i++)put(i,'v2')}
  for(const r of rows)delete r.br;
}

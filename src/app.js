{
const $=i=>document.getElementById(i),stage=$('stage'),cv=$('cv'),cx=cv.getContext('2d');
const PDF=window.pdfjsLib,WORKER='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
// HOME is set only in the Home Screen build. There the worker is fetched as text, so the offline cache can supply it.
const HOME=window.HOME,installed=!!HOME&&(navigator.standalone===true||matchMedia('(display-mode:standalone),(display-mode:fullscreen)').matches);
if(PDF)PDF.GlobalWorkerOptions.workerSrc=WORKER;
const worker=PDF&&HOME?fetch(WORKER,{integrity:HOME.sri}).then(r=>r.ok?r.text():Promise.reject()).then(t=>{PDF.GlobalWorkerOptions.workerSrc=URL.createObjectURL(new Blob([t],{type:'text/javascript'}))}).catch(()=>{}):null;
const PX=132/25.4*1.75; // css px of one staff space on normal printed music, at the iPad's 132 px per inch
const S={size:2.5,view:'two',step:'bar1',wstep:'line',paper:'white',thick:'0',rep:'on',auto:'off',ud:'step',y:.5,fwd:[],back:[],last:''};
try{Object.assign(S,JSON.parse(localStorage.getItem('bigscore')||'{}'))}catch{}
if(S.fit===undefined)S.fit=S.size===2.5;
// Two bars per row became the standard layout. A device that saved an older choice changes over once.
if(!S.two){S.view='two';S.two=1}
const flow=()=>S.view!=='strip';
const keep=()=>{try{localStorage.setItem('bigscore',JSON.stringify(S))}catch{}};
let split=false,piece=null,pages=[],M=[],V=[],up=0,dn=0,vy=0,room=7,segs=[],lines=[],big=[],cur=0,off=0,anim=0,cache=new Map(),busy=false,W=0,H=0,D=1,gen=0,msgT=0;
const say=(t,ms=2600)=>{$('msg').textContent=t;clearTimeout(msgT);if(ms)msgT=setTimeout(()=>$('msg').textContent='',ms)};
const plural=(n,w)=>`${n} ${w}${n===1?'':'s'}`;
const tick=()=>new Promise(r=>setTimeout(r));

const db=()=>new Promise((ok,no)=>{const r=indexedDB.open('bigscore',1);r.onupgradeneeded=()=>r.result.createObjectStore('p',{keyPath:'id'});r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
const store=async(mode,fn)=>{const d=await db();return new Promise((ok,no)=>{const t=d.transaction('p',mode),q=fn(t.objectStore('p'));t.oncomplete=()=>{d.close();ok(q.result)};t.onerror=t.onabort=()=>{d.close();no(t.error)}})};
const save=async()=>{if(!piece||piece.demo)return true;try{await store('readwrite',s=>s.put(piece));return true}catch{return false}};

const loadImg=url=>new Promise((ok,no)=>{const i=new Image;i.onload=()=>ok(i);i.onerror=()=>no(Error('img'));i.src=url});
async function openFiles(files){
  const out=[];
  for(const f of files){
    if(f.type==='application/pdf'){
      if(!PDF)throw Error('The PDF tool did not load. Connect to the internet and open the app again');
      await worker;const doc=await PDF.getDocument({data:f.buf.slice(0),isEvalSupported:false}).promise;
      for(let n=1;n<=doc.numPages;n++){const p=await doc.getPage(n),v=p.getViewport({scale:1});out.push({pdf:p,k:A/v.width,h:A*v.height/v.width,angle:0})}
    }else{const u=URL.createObjectURL(new Blob([f.buf],{type:f.type})),i=await loadImg(u);out.push({img:i,photo:f.type!=='image/svg+xml',h:A*i.naturalHeight/i.naturalWidth,angle:0})}
  }
  return out;
}
// Photo or scan: divide by the local paper brightness, so shadows and grey paper become white.
function whiten(c){
  const w=c.width,h=c.height,g=c.getContext('2d'),m=g.getImageData(0,0,w,h),d=m.data,N=24,B=Math.max(8,Math.ceil(w/N)),M=Math.ceil(h/B),P=new Float32Array((N+1)*(M+1));
  for(let y=0;y<=M;y++)for(let x=0;x<=N;x++){const v=[];for(let b=Math.max(0,(y-.5)*B|0);b<Math.min(h,(y+.5)*B);b+=5)for(let a=Math.max(0,(x-.5)*B|0);a<Math.min(w,(x+.5)*B);a+=5)v.push(d[4*(b*w+a)+1]);v.sort((p,r)=>p-r);P[y*(N+1)+x]=Math.max(60,v[v.length*.7|0]||200)}
  for(let y=0;y<h;y++){const v=y/B,y0=v|0,fy=v-y0;for(let x=0;x<w;x++){const u=x/B,x0=u|0,fx=u-x0,k=y0*(N+1)+x0,k2=Math.min(M,y0+1)*(N+1)+x0,p=(P[k]*(1-fx)+P[k+1]*fx)*(1-fy)+(P[k2]*(1-fx)+P[k2+1]*fx)*fy,o=4*(y*w+x);for(let t=0;t<3;t++)d[o+t]=(d[o+t]*255/p-70)*1.9}}
  g.putImageData(m,0,0);return c;
}
// Straighten a curved page: move each column of pixels up or down by the bend traced at the staves above and below it.
function flatten(c,{step,rows}){
  const w=c.width,h=c.height,s=w/A,g=c.getContext('2d'),m=g.getImageData(0,0,w,h),a=m.data,n=g.createImageData(w,h),o=n.data,L=rows.length;
  const dy=new Float32Array(L);
  for(let x=0;x<w;x++){
    const u=Math.max(0,x/s/step-.5),k=Math.min(rows[0].d.length-1,u|0),k2=Math.min(rows[0].d.length-1,k+1),f=u-(u|0);
    for(let j=0;j<L;j++)dy[j]=(rows[j].d[k]*(1-f)+rows[j].d[k2]*f)*s;
    for(let y=0,j=0;y<h;y++){while(j<L&&rows[j].y*s<y)j++;
      const p=j?rows[j-1].y*s:0,d=!j?dy[0]:j===L?dy[L-1]:dy[j-1]+(dy[j]-dy[j-1])*(y-p)/(rows[j].y*s-p),v=Math.max(0,Math.min(h-1.001,y+d)),r=v|0,t=v-r,i=4*(r*w+x),i2=i+4*w,q=4*(y*w+x);
      for(let e=0;e<3;e++)o[q+e]=a[i+e]*(1-t)+a[i2+e]*t;o[q+3]=255}}
  g.putImageData(n,0,0);return c;
}
// A PDF page that is really a photo or a scan.
async function scanned(p){const o=await p.getOperatorList(),O=PDF.OPS,I=[O.paintImageXObject,O.paintJpegXObject,O.paintImageMaskXObject];return o.fnArray.some((f,i)=>I.includes(f)&&(o.argsArray[i][1]||o.argsArray[i][0]?.width||0)>600)}
// Whitened, straightened pages. Only the last few are kept, to save memory.
const flat=new Map;
function sheet(p){
  let v=flat.get(p);if(v){flat.delete(p);flat.set(p,v);return v}
  v=(async()=>{const s=p.pdf?1.4:Math.min(4000/Math.max(A,p.h),Math.max(1,p.img.naturalWidth/A)),c=whiten(await raw(p,0,0,A,p.h,s));return p.flat?.rows?flatten(c,p.flat):c})();
  flat.set(p,v);v.catch(()=>flat.delete(p));
  for(const [k,o] of flat){if(flat.size<=3)break;flat.delete(k);o.then(c=>c.width=0,()=>{})}
  return v;
}
async function crop(p,x,y,w,h,s){
  if(!p.photo)return raw(p,x,y,w,h,s);
  const q=await sheet(p),k=q.width/A,c=document.createElement('canvas');c.width=Math.max(1,Math.round(w*s));c.height=Math.max(1,Math.round(h*s));
  const g=c.getContext('2d');g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);g.imageSmoothingQuality='high';g.drawImage(q,x*k,y*k,w*k,h*k,0,0,c.width,c.height);return c;
}
async function raw(p,x,y,w,h,s){
  const c=document.createElement('canvas');c.width=Math.max(1,Math.round(w*s));c.height=Math.max(1,Math.round(h*s));
  const g=c.getContext('2d',{willReadFrequently:false}),a=-p.angle*Math.PI/180,C=Math.cos(a),N=Math.sin(a),mx=A/2,my=p.h/2;
  const m=[s*C,s*N,-s*N,s*C,s*(mx-C*mx+N*my-x),s*(my-N*mx-C*my-y)];
  g.fillStyle='#fff';g.fillRect(0,0,c.width,c.height);
  if(p.pdf)await p.pdf.render({canvasContext:g,viewport:p.pdf.getViewport({scale:p.k}),transform:m,background:'#fff'}).promise;
  else{g.setTransform(...m);g.imageSmoothingQuality='high';g.drawImage(p.img,0,0,A,p.h);g.setTransform(1,0,0,1,0,0)}
  return c;
}
async function detect(marksOnly){
  const rows=[];
  for(let i=0;i<pages.length;i++){const p=pages[i];say(`Reading page ${i+1} of ${pages.length}…`,0);await tick();
    if(!marksOnly){p.angle=0;p.flat=null;flat.delete(p);if(p.pdf)p.photo=await scanned(p.pdf)}const read=async()=>{const c=await crop(p,0,0,A,p.h,1),r=binarise(c.getContext('2d').getImageData(0,0,c.width,c.height));c.width=0;return r};
    let b=await read();const t=marksOnly?0:skew(b);if(t){p.angle=t;flat.delete(p);b=await read()}
    const bend=!marksOnly&&p.photo&&curves(b);if(bend){p.flat=bend;flat.delete(p);b=await read();if(refine(bend,b)){flat.delete(p);b=await read()}}
    for(const r of detectRows(b,bend))rows.push({page:i,...r})}
  endings(rows);piece.v=3;
  // A score saved by an earlier version keeps its hand corrections and only gains what it lacks.
  if(marksOnly){for(const r of piece.rows){const q=rows.find(q=>q.page===r.page&&Math.abs(q.y0-r.y0)<r.sp*1.5);r.marks??=q?.marks||[];if(q&&Math.abs(q.left-r.left)<1){r.hi=q.hi;r.lo=q.lo}}say('');return}
  piece.rows=rows;piece.angles=pages.map(p=>p.angle);piece.flats=pages.map(p=>p.photo?p.flat||{}:null);say('');
}
async function open(p,again){
  pause();const g=++gen;say('Opening…',0);
  try{const pg=await openFiles(p.files);if(g!==gen)return;
    piece=p;pages=pg;cache.clear();flat.clear();cur=0;segs=[];lines=[];M=[];V=[];cancelAnimationFrame(anim);
    if(!p.rows||again)await detect();else{pages.forEach((q,i)=>{q.angle=p.angles[i]||0;q.flat=p.flats?.[i];q.photo||=!!q.flat});if(p.v!==3)await detect(true)}
    const ok=await save();S.last=p.demo?'':p.id;keep();
    $('name').textContent=p.name;$('libBtn').hidden=!!p.demo&&!await store('readonly',s=>s.count()).catch(()=>0);if(g!==gen)return;layout(p.pos);
    if(!p.rows.length){say('No staff lines found. Add the lines here by hand.',5000);showFix()}
    else say(p.demo?'This is an example. Tap ☰ at the top left to import your music.':ok?`Found ${plural(p.rows.length,'line')}, ${plural(M.length,'bar')}${count('end')?`, ${plural(count('end'),'repeat')}`:''}`:'Opened, but this device can’t save it. You will need to import it again next time.',4000);
  }catch(e){say(e.name==='PasswordException'?'This PDF has a password, so it can’t be opened.':'Can’t open this file: '+(e.message||e),6000)}
}

// A bar line this close to the end of a line starts no new bar: what follows is the page edge or the next line's time signature.
const tail=r=>r.right-r.sp*4.2;
const unit=()=>S.size*PX,count=t=>M.filter(m=>m.marks.has(t)).length,NEAR=(s,at)=>s.r===at.row&&s.x0<=at.x+1&&s.x1>at.x+1;
function quiet(r,x,span,most){
  if(!r.prof)return x;let best=x,bs=1e9;
  for(let c=Math.max(x-span,r.left);c<=Math.min(x+span,most);c+=3){const k=Math.round((c-r.left)/3),v=Math.max(r.prof[k-1]||0,r.prof[k]||0,r.prof[k+1]||0)+Math.abs(c-x)/span*r.sp*.6;if(v<bs){bs=v;best=c}}
  return best;
}
// Height of the ink above and below the top staff line, in screen px, for one stretch of a row.
function reach(r,x0,x1,f){
  let a=r.y0,b=r.y1;if(!r.hi){a=r.top;b=r.bottom}
  else for(let k=Math.max(0,Math.floor((x0-r.left)/3));k<=(x1-r.left)/3&&k<r.hi.length;k++){if(r.hi[k]!=null&&r.hi[k]<a)a=r.hi[k];if(r.lo[k]!=null&&r.lo[k]>b)b=r.lo[k]}
  a=Math.max(r.top,a-r.sp*.7);b=Math.min(r.bottom,b+r.sp*.7);return{a:Math.max(0,r.y0-a)*f,b:(Math.max(b,r.y1)-r.y0)*f};
}
// The largest size at which the highest and lowest notes of the whole piece fit the screen.
function fitSize(){
  let a=0,b=0;for(const r of piece.rows){const q=reach(r,r.left,r.right,1/r.sp);a=Math.max(a,q.a);b=Math.max(b,q.b)}
  return Math.floor(Math.max(1,Math.min(5,W/230,$('main').clientHeight*(S.view==='wrap'?.46:.92)/((a+b||9)*PX)))*10)/10;
}
function layout(pos){
  const at=pos||zoom||(segs[cur]&&{row:segs[cur].r,x:segs[cur].x0,v:segs[cur].v});
  W=stage.clientWidth;H=stage.clientHeight;D=Math.min(2,devicePixelRatio||1);if(cv.width!==Math.round(W*D)||cv.height!==Math.round(H*D)){cv.width=Math.round(W*D);cv.height=Math.round(H*D)}
  segs=[];lines=[];M=[];if(!piece?.rows||!W)return;
  const two=S.view==='two';if(S.fit&&!two)S.size=fitSize();
  const U=two?PX:unit(),max=flow()?W-32:S.step==='half'?W*.45:W-lead()-W*.03;split=false;
  piece.rows.forEach((r,i)=>{const f=U/r.sp;big[i]=f;const e=[r.left,...r.bars.filter(b=>b>r.left+r.sp*2&&b<tail(r)).map(b=>b+r.sp*.12),r.right];
    for(let j=1;j<e.length;j++){const mk={marks:new Set((r.marks||[]).filter(k=>k.x>=e[j-1]&&k.x<e[j]).map(k=>k.t)),segs:[]};M.push(mk);const long=(e[j]-e[j-1])*f,n=long<=max?1:Math.ceil(long/(max*.8)),_=n>1&&(split=true),w=(e[j]-e[j-1])/n;
      let a=e[j-1];for(let k=0;k<n;k++){const z=k===n-1?e[j]:quiet(r,e[j-1]+(k+1)*w,w*.3,a+(max/f)),s={r:i,f,x0:a,x1:z,w:(z-a)*f,bar:k===0,...reach(r,a,z,f)};a=z;mk.segs.push(s)}}});
  const seen=[],gap=U*1.6;let X=0,was=-1;V=[];
  for(const m of S.rep==='off'?M.map((_,i)=>i):unroll(M.map(m=>m.marks))){
    const v=seen[m]=(seen[m]||0)+1;M[m].segs.forEach((t,k)=>{const jump=k===0&&was>=0&&m!==was+1;if(jump)X+=gap;if(!k)V.push({from:segs.length,X});segs.push({...t,X,m,v,jump,vi:V.length-1});X+=t.w});was=m}
  V.push({from:segs.length,X});up=Math.max(0,...segs.map(s=>s.a));dn=Math.max(0,...segs.map(s=>s.b));
  // A bar too long for one row is cut into parts, and each part gets its own row.
  const part=s=>M[s.m].segs.length>1;let L=null;segs.forEach((s,i)=>{const g=s.jump?gap:0;if(!L||L.w+g+s.w>W-32||two&&(L.n===2||part(s)||part(segs[i-1])))lines.push(L={from:i,to:i,w:0,up:0,dn:0,n:0,u:U});
    s.lx=L.w+g;s.line=lines.length-1;L.w+=g+s.w;L.to=i;L.n++;L.up=Math.max(L.up,s.a);L.dn=Math.max(L.dn,s.b)});
  if(two)fill();
  cur=0;if(at)cur=Math.max(0,segs.findIndex(s=>NEAR(s,at)&&s.v===at.v),segs.findIndex(s=>NEAR(s,at))*(segs.some(s=>NEAR(s,at)&&s.v===at.v)?0:1));
  if(zoom){const s=segs[cur];off=s.X+(zoom.x-s.x0)*s.f-lead();vy+=(rest()-vy)*.25;sizeUi();draw();return}
  off=target();vy=rest();if(auto.on)auto.b=segs[cur]?.vi||0;ui();draw();
}
// Two bars per row: widen each row to the screen. A row of rests stops near the usual size, a bar on its own stops at it,
// and two rows always fit the height.
function fill(){
  const wide=l=>(W-32)/l.w,usual=median(lines.filter(l=>l.n===2).map(wide))||2;big=[];
  for(const l of lines){const z=Math.max(1,Math.min(wide(l),usual*(l.n===2?1.35:1),(H*.48-10)/(l.up+l.dn+PX)));l.w*=z;l.up*=z;l.dn*=z;l.u*=z;
    for(let i=l.from;i<=l.to;i++){const s=segs[i];s.lx*=z;s.w*=z;s.f*=z;s.a*=z;s.b*=z;big[s.r]=Math.max(big[s.r]||0,s.f)}}
}
const smooth=()=>S.auto==='smooth'&&S.view==='strip'&&!matchMedia('(prefers-reduced-motion:reduce)').matches;
const lead=()=>smooth()?W*.2:Math.min(70,W*.07);
// Where the top staff line sits. The staff stays put unless the current notes would leave the screen.
function rest(){
  const s=segs[cur];if(!s)return 0;
  // The top row moves down when its first notes would sit under the menu button.
  if(flow()){const l=lines[s.line],g=segs[l.from],y=Math.max(10+l.up,62+reach(piece.rows[g.r],g.x0,Math.min(g.x1,g.x0+50/g.f),g.f).a);return y+l.dn+10<=H?y:l.up+l.dn+20<=H?10+l.up:s.a+s.b+12>H?(H-s.a-s.b)/2+s.a:Math.min(10+l.up,Math.max(H-6-s.b,6+s.a))}
  const mid=(piece.rows[s.r].y1-piece.rows[s.r].y0)*s.f;if(up+dn+12<=H)return 6+up+(H-up-dn-12)*S.y;
  let a=s.a,b=s.b;const n=segs[cur+1];if(n&&Math.max(a,n.a)+Math.max(b,n.b)+12<=H){a=Math.max(a,n.a);b=Math.max(b,n.b)}
  const y=(H-mid)/2;return a+b+12>H?(H-a-b)/2+a:Math.min(H-6-b,Math.max(6+a,y));
}
const target=()=>segs[cur]?segs[cur].X-lead():0;

const key=i=>i+'|'+S.thick+'|'+D;
async function need(list){
  if(busy)return;busy=true;const g=gen;
  try{for(const i of list){const k=key(i),r=piece.rows[i],old=cache.get(k);if(!r||(old&&zoom))continue;
    const f=big[i],w=r.right-r.left,h=r.bottom-r.top,s=Math.min(f*D,Math.sqrt(11e6/(w*h)));if(old&&Math.abs(old.s/s-1)<.002)continue;
    let c=await crop(pages[r.page],r.left,r.top,w,h,s);
    const t=+S.thick*.07*r.sp*s;
    if(t){const o=document.createElement('canvas');o.width=c.width;o.height=c.height;const q=o.getContext('2d');q.drawImage(c,0,0);q.globalCompositeOperation='darken';for(const [a,b] of [[1,0],[-1,0],[0,1],[0,-1],[.7,.7],[-.7,.7],[.7,-.7],[-.7,-.7]])q.drawImage(c,a*t,b*t);c.width=0;c=o}
    if(g!==gen||k!==key(i)){c.width=0;busy=false;draw();return}
    const was=cache.get(k);if(was){was.c.width=0;cache.delete(k)}cache.set(k,{c,s});for(const [q,v] of cache)if(cache.size>room){if(q===k)break;v.c.width=0;cache.delete(q)}
    busy=false;draw();return}
  }catch(e){if(g===gen)say('Can’t draw this line: '+(e.message||e))}
  busy=false;
}
function blit(i,x0,x1,px,py,f,u=1e9,d=1e9){
  const r=piece.rows[i],c=cache.get(key(i));if(!c)return false;cache.delete(key(i));cache.set(key(i),c);
  const s=c.s,a=Math.max(r.top,r.y0-u/f),z=Math.min(r.bottom,r.y0+d/f);cx.drawImage(c.c,(x0-r.left)*s,(a-r.top)*s,(x1-x0)*s,(z-a)*s,px,py-(r.y0-a)*f,(x1-x0)*f,(z-a)*f);return true;
}
function draw(){
  cx.setTransform(D,0,0,D,0,0);cx.fillStyle='#fff';cx.fillRect(0,0,W,H);
  const s=segs[cur],m=$('mark');m.hidden=!s||flow();$('where').textContent='';if(!s)return;
  const want=new Set;let end=cur;
  if(S.view==='strip'){
    const U=unit(),y=vy;
    for(let i=0;i<segs.length;i++){const q=segs[i],x=q.X-off;let e=q;while(segs[i+1]&&!segs[i+1].jump&&segs[i+1].r===q.r&&segs[i+1].x0===e.x1)e=segs[++i];if(x>W)break;if(e.X+e.w-off<0)continue;want.add(q.r);end=i;if(q.jump)turn(x-U*.8,y,U);blit(q.r,q.x0,e.x1,x,y,q.f)}
    const a=Math.max(0,y-up-6),z=Math.min(H,Math.max(y+dn+6,a+20));
    m.style.cssText=`left:${s.X-off}px;width:${s.w}px;top:${a}px;height:${z-a}px`;
  }else{
    let y=vy;for(let l=s.line;l<lines.length&&y-lines[l].up<H;l++){const n=lines[l];if(l>s.line)y+=n.up;for(let j=n.from;j<=n.to;j++){const q=segs[j];want.add(q.r);end=j;if(q.jump)turn(16+q.lx-n.u*.8,y,n.u);blit(q.r,q.x0,q.x1,16+q.lx,y,q.f,n.up,n.dn)}y+=n.dn+n.u}
    if(auto.on||auto.count){m.hidden=false;const l=lines[s.line];m.style.cssText=`left:${16+s.lx}px;width:${s.w}px;top:${Math.max(0,vy-l.up-4)}px;height:${l.up+l.dn+8}px`}
  }
  const part=M[s.m].segs,pn=part.findIndex(q=>q.x0===s.x0)+1;$('where').textContent=`Bar ${s.m+1} of ${M.length}${part.length>1?`, part ${pn}`:''}${s.v>1?`, time ${s.v}`:''}`;
  room=Math.max(7,want.size+3);const base=want.size;for(let k=end+1;k<segs.length&&want.size<base+2&&want.size<Math.max(5,base);k++)want.add(segs[k].r);
  need([...want]);
}
const turn=(x,y,U)=>{cx.fillStyle='#0a5cff';cx.fillRect(x-U*.25,y-U*1.5,U*.5,U*7)};
const full=()=>{let l=segs[cur].line,y=rest()-lines[l].up,n=0;for(;l<lines.length;l++){y+=lines[l].up+lines[l].dn;if(y>H)break;y+=lines[l].u;n++}return Math.max(1,n)};
function go(d){
  const s=segs[cur];if(!s)return;let n=cur;if(!lock||lock.released)wake();
  if(S.auto!=='off'){if(d>0)return auto.on||auto.count?pause():start();const b=Math.max(0,s.vi-1);if(auto.on){auto.b=b;auto.t=performance.now()}else pause();move(V[b].from,auto.on);return}
  if(flow()){const j=S.wstep==='page'?Math.max(1,full()-1):1,l=Math.max(0,Math.min(lines.length-1,s.line+d*j));n=lines[l].from}
  else if(S.step==='half'){n+=d;while(segs[n+d]&&Math.abs(segs[n+d].X-s.X)<=W*.5)n+=d}
  else{let k=S.step==='bar2'?2:1;while(k&&segs[n+d]){n+=d;if(segs[n].bar||S.step==='bar1')k--}}
  n=Math.max(0,Math.min(segs.length-1,n));
  if(n===cur){if(d>0)say('This is the end');return}
  move(n);
}
// Auto-scroll: every measure lasts beats x 60 / bpm seconds. auto.b is the measure in playing order, auto.t when it began.
const auto={on:false,count:0,b:0,t:0,raf:0,last:0};
const span=()=>(piece.beats||4)*60000/(piece.bpm||60);
function start(){
  if(!segs[cur])return;if(auto.fin){auto.fin=false;move(0)}
  cancelAnimationFrame(auto.raf);auto.count=piece.beats||4;auto.b=segs[cur].vi;say('');const t0=performance.now();if(cur!==V[auto.b].from)move(V[auto.b].from);
  const beat=t=>{const left=auto.count0-Math.floor(Math.max(0,t-t0)*(piece.bpm||60)/60000);if(!auto.count)return;
    if(left<=0){auto.count=0;$('count').textContent='';auto.on=true;auto.t=auto.last=t;autoUi();auto.raf=requestAnimationFrame(run);return}
    if($('count').textContent!==String(left))$('count').textContent=left;auto.raf=requestAnimationFrame(beat)};
  auto.count0=auto.count;autoUi();draw();auto.raf=requestAnimationFrame(beat);
}
function pause(){cancelAnimationFrame(auto.raf);const was=auto.on||auto.count;auto.on=false;auto.count=0;$('count').textContent='';autoUi();if(was)draw()}
function run(t){
  if(!auto.on)return;if(t-auto.last>1000)auto.t+=t-auto.last;const dt=Math.max(0,t-auto.last);auto.last=t;
  const D=span();while(t-auto.t>=D){auto.t+=D;auto.b++}
  if(auto.b>=V.length-1){auto.fin=true;pause();say('The end. Press again to start from the top.',5000);return}
  const v=V[auto.b],x=v.X+Math.max(0,t-auto.t)/D*(V[auto.b+1].X-v.X);let n=v.from;while(n+1<V[auto.b+1].from&&segs[n+1].X<=x)n++;
  if(smooth()){if(n!==cur){cur=n;place()}cancelAnimationFrame(anim);const want=x-lead();off+=(want-off)*(Math.abs(want-off)>W*.02?Math.min(1,dt/90):1);vy+=(rest()-vy)*Math.min(1,dt/160);draw()}
  else if(n!==cur)move(n,true);
  auto.raf=requestAnimationFrame(run);
}
function place(){piece.pos={row:segs[cur].r,x:segs[cur].x0,v:segs[cur].v};clearTimeout(move.t);move.t=setTimeout(save,1500)}
function move(n,keep){
  $('msg').textContent='';auto.fin=false;if(!keep&&auto.on)pause();cur=n;piece.pos={row:segs[n].r,x:segs[n].x0,v:segs[n].v};clearTimeout(move.t);move.t=setTimeout(save,1500);
  glide();
}
function glide(){
  cancelAnimationFrame(anim);const a=off,b=target(),c=vy,e=rest(),t0=performance.now(),T=flow()||matchMedia('(prefers-reduced-motion:reduce)').matches?0:220;
  const f=t=>{const q=T?Math.min(1,Math.max(0,(t-t0)/T)):1;const k=1-(1-q)**3;off=a+(b-a)*k;vy=c+(e-c)*k;draw();if(q<1)anim=requestAnimationFrame(f)};f(performance.now());
}

// Look up or down by hand. The next step brings the staff back.
const tall=()=>flow()?lines[segs[cur].line].up+lines[segs[cur].line].dn+20>H:up+dn+12>H;
const peek=y=>{if(!segs[cur])return;cancelAnimationFrame(anim);off=target();if(S.view==='strip'&&!tall()){S.y=Math.max(0,Math.min(1,(y-6-up)/Math.max(1,H-up-dn-12)));keep();vy=rest();draw();return}
  const u=flow()?lines[segs[cur].line].up:up,d=flow()?lines[segs[cur].line].dn:dn;vy=Math.max(Math.min(H-6-d,rest()),Math.min(Math.max(6+u,rest()),y));draw()};
function autoUi(){
  const on=S.auto!=='off',live=auto.on||auto.count>0;$('tempo').hidden=!on;$('stepG').hidden=on;$('run').textContent=live?'Pause':'Start';
  $('bpm').value=piece?.bpm||60;$('bpmOut').textContent=`Speed: ${piece?.bpm||60} beats a minute`;$('beatOut').textContent=`${plural(piece?.beats||4,'beat')} a bar`;
}
const STEPS={strip:[['bar1','1 bar'],['bar2','2 bars'],['half','Half a screen']],wrap:[['line','1 line'],['page','1 screen']],two:[['line','1 row'],['page','1 screen']]};
const sizeUi=()=>{$('sizeOut').textContent=S.size.toFixed(1)+'×';if(!slide)$('zoom').value=Math.log(S.size);$('zoom').setAttribute('aria-valuetext',S.size.toFixed(1)+' times printed size')};
function ui(){
  autoUi();
  sizeUi();
  $('sizeG').hidden=S.view==='two';$('sizeNote').hidden=S.view!=='two';
  const k=flow()?'wstep':'step',g=$('stepG');g.dataset.k=k;g.querySelectorAll('button,p').forEach(b=>b.remove());
  for(const [v,t] of STEPS[S.view]){const b=document.createElement('button');b.dataset.v=v;b.textContent=t;g.append(b)}
  if(split&&S.view==='strip'&&S.step!=='half'){const p=document.createElement('p');p.textContent='Some bars are wider than the screen, so they take more than one press.';g.append(p)}
  document.documentElement.dataset.paper=S.paper;$('fitBtn').setAttribute('aria-pressed',String(!!S.fit));$('impBtn').classList.toggle('main',!!piece?.demo);
  document.querySelectorAll('#panel [data-v]').forEach(b=>b.setAttribute('aria-pressed',String(S[b.parentNode.dataset.k]===b.dataset.v)));
  const dark=S.paper==='black'||S.paper==='yellow';stage.classList.toggle('dark',dark);
  stage.style.background={white:'#fff',cream:'#fbe9b7',black:'#fff',yellow:'#ffe53b'}[S.paper];
  cv.style.filter=dark?'contrast(1.25) invert(1) hue-rotate(180deg)':'contrast(1.25)';
}
$('panel').addEventListener('click',e=>{const b=e.target.closest('[data-v]');if(!b)return;const k=b.parentNode.dataset.k;if(k==='auto')pause();S[k]=b.dataset.v;keep();layout();if(k==='auto'&&S.auto!=='off')say('Forward pedal: start or pause. Back pedal: go back one bar.',5000)});
$('bpm').addEventListener('input',e=>{if(!piece)return;const D=span(),t=performance.now(),q=(t-auto.t)/D;piece.bpm=+e.target.value;if(auto.on)auto.t=t-q*span();autoUi();clearTimeout(move.t);move.t=setTimeout(save,800)});
$('bpm').addEventListener('change',e=>e.target.blur());
const beats=d=>{if(!piece)return;pause();piece.beats=Math.max(1,Math.min(12,(piece.beats||4)+d));autoUi();save()};$('beatM').onclick=()=>beats(-1);$('beatP').onclick=()=>beats(1);$('run').onclick=()=>{play(true,true);go(1)};
// Changing the note size. While it changes, the bar he is on stays where it is and the existing pictures stretch.
let zoom=null,sizing=0,goal=0;
const clampSize=v=>Math.max(1,Math.min(7,v));
function zoomTo(v){
  if(!segs[cur])return;if(S.view==='two')return say('Two bars fill each row. For another note size, choose a different layout in the menu.',4000);
  if(!zoom){const s=segs[cur];cancelAnimationFrame(anim);zoom={row:s.r,x:s.x0,v:s.v,from:S.size,raf:0}}
  S.fit=false;S.size=clampSize(v);if(!zoom.raf)zoom.raf=requestAnimationFrame(()=>{zoom.raf=0;zoomFrame()});
}
// Wrapped lines would break in new places at every frame, so there the picture is scaled and wrapped again at the end.
function zoomFrame(){
  if(S.view==='wrap'){cv.style.transformOrigin=`16px ${vy}px`;cv.style.transform=`scale(${S.size/zoom.from})`;sizeUi()}else layout();
}
function zoomEnd(fit){
  if(!zoom)return;cancelAnimationFrame(zoom.raf);if(S.view==='strip')layout();const at=zoom,a=off,b=vy;zoom=null;cv.style.transform='';
  S.fit=!!fit;S.size=Math.round(S.size*100)/100;keep();layout(at);if(S.view==='strip'){off=a;vy=b;glide()}
}
function sizeBy(to,fit){
  cancelAnimationFrame(sizing);slide=null;goal=clampSize(to);const from=S.size,t0=performance.now(),T=matchMedia('(prefers-reduced-motion:reduce)').matches?0:240+450*Math.abs(Math.log(goal/from));
  const f=t=>{const q=T?Math.min(1,Math.max(0,(t-t0)/T)):1;zoomTo(from*(goal/from)**(1-(1-q)**3));if(q<1)sizing=requestAnimationFrame(f);else{sizing=0;zoomEnd(fit)}};f(performance.now());
}
const setSize=v=>{S.fit=false;S.size=clampSize(v);keep();layout()};
// The size follows the slider with a short lag, so tapping far along the track glides too.
let slide=null;
$('zoom').addEventListener('input',e=>{
  if(slide){slide.to=+e.target.value;slide.done=false;return}
  cancelAnimationFrame(sizing);const m=slide={to:+e.target.value,at:Math.log(S.size),last:performance.now(),done:false};
  const f=t=>{if(slide!==m)return;const dt=Math.min(20,Math.max(0,t-m.last)),far=(m.to-m.at)*(1-Math.exp(-dt/90)),most=dt*.004;m.at+=Math.max(-most,Math.min(most,far));m.last=t;const there=Math.abs(m.to-m.at)<.002;if(there)m.at=m.to;zoomTo(Math.exp(m.at));
    if(there&&m.done){slide=null;sizing=0;zoomEnd()}else sizing=requestAnimationFrame(f)};sizing=requestAnimationFrame(f)});
$('zoom').addEventListener('change',e=>{if(slide)slide.done=true;e.target.blur()});
// A tap is one small step. Holding keeps going until the finger lifts.
for(const [id,d] of [['minus',-1],['plus',1]]){
  const b=$(id);let wait=0,held=false;
  b.addEventListener('pointerdown',()=>{held=false;wait=setTimeout(()=>{held=true;cancelAnimationFrame(sizing);slide=null;let last=performance.now();const f=t=>{zoomTo(S.size*Math.exp(d*Math.min(60,Math.max(0,t-last))*.0007));last=t;sizing=requestAnimationFrame(f)};sizing=requestAnimationFrame(f)},320)});
  const stop=()=>{clearTimeout(wait);if(held&&sizing){cancelAnimationFrame(sizing);sizing=0;zoomEnd()}};
  for(const t of ['pointerup','pointercancel','pointerleave'])b.addEventListener(t,stop);
  b.onclick=()=>{if(held){held=false;return}sizeBy(Math.round(((sizing?goal:S.size)+d*.2)*10)/10)};
}
$('fitBtn').onclick=()=>{if(segs[cur])sizeBy(fitSize(),true)};

const FWD=['ArrowRight','ArrowDown','PageDown',' ','Enter'],BACK=['ArrowLeft','ArrowUp','PageUp','Backspace'];let odd='';
addEventListener('keydown',e=>{
  const playing=document.body.classList.contains('play'),sheet=document.querySelector('.sheet.on');
  if(e.metaKey||e.ctrlKey||e.altKey||e.key==='Shift')return;
  if(e.key==='Escape'){if(sheet)sheet.classList.remove('on');else{pause();play(!playing)}return}
  if(sheet)return;
  // Tab turns the music while only the music is showing. In the menu it moves between buttons as usual.
  if(e.key==='Tab'){if(playing){e.preventDefault();if(!e.repeat)go(e.shiftKey?-1:1)}return}
  if((e.key===' '||e.key==='Enter')&&e.target.closest?.('button:focus-visible,label')&&!document.body.classList.contains('play'))return;
  const d=S.fwd.includes(e.key)?1:S.back.includes(e.key)?-1:FWD.includes(e.key)?1:BACK.includes(e.key)?-1:0;
  if(S.ud==='pan'&&(e.key==='ArrowUp'||e.key==='ArrowDown')&&!S.fwd.includes(e.key)&&!S.back.includes(e.key)){e.preventDefault();$('asF').hidden=$('asB').hidden=true;$('pedal').textContent=e.key==='ArrowUp'?'Received: up':'Received: down';if(flow()&&!tall())return go(e.key==='ArrowUp'?-1:1);peek(vy+(e.key==='ArrowUp'?1:-1)*H*.25);return}
  if(e.repeat){if(d)e.preventDefault();return}
  $('asF').hidden=$('asB').hidden=!!d;
  if(d){e.preventDefault();$('pedal').textContent=d>0?'Received: forward':'Received: back';go(d)}
  else{odd=e.key;$('pedal').textContent=`Received the key “${e.key}”. It isn’t set up yet.`}
},true);
const learn=(to,from)=>{S[from]=S[from].filter(k=>k!==odd);S[to]=[...new Set([...S[to],odd])];keep();$('asF').hidden=$('asB').hidden=true;$('pedal').textContent='Done. Press it again to test.'};
$('asF').onclick=()=>learn('fwd','back');$('asB').onclick=()=>learn('back','fwd');
document.addEventListener('click',e=>{const b=e.target.closest('button');if(b&&!b.matches(':focus-visible'))b.blur()});

let lock=null;
const wake=async()=>{try{lock=await navigator.wakeLock.request('screen')}catch{lock=null}};
// Playing shows only the music. The menu is the other state.
function play(on,quiet){
  document.body.classList.toggle('play',on);
  if(on){wake();if(!installed&&!quiet)try{document.documentElement.requestFullscreen?.()?.catch?.(()=>{})}catch{}
    if(!quiet)say(S.auto==='off'?'Press the pedal, or tap right to go forward, left to go back.':'Forward pedal: start or pause. Back pedal: go back one bar.',4000)}
  else{lock?.release?.().catch(()=>{});lock=null;$('msg').textContent='';draw()}
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();if(!document.hidden&&document.body.classList.contains('play'))wake()});
$('playBtn').onclick=()=>play(true);$('menu').onclick=()=>{pause();play(false)};
let down=null,pinch=null;const touches=new Map,spread=()=>{const [a,b]=[...touches.values()];return Math.max(20,Math.hypot(a.x-b.x,a.y-b.y))};
const lift=e=>{touches.delete(e.pointerId);if(pinch&&touches.size<2){pinch=null;zoomEnd()}};
stage.addEventListener('pointerdown',e=>{if(e.target.closest('button'))return;touches.set(e.pointerId,{x:e.clientX,y:e.clientY});stage.setPointerCapture(e.pointerId);
  if(touches.size===2){down=null;cancelAnimationFrame(sizing);sizing=0;slide=null;if(auto.on||auto.count)pause();pinch={d:spread(),size:S.size}}if(pinch)return;down={x:e.clientX,y:e.clientY,off,vy,dir:''}});
stage.addEventListener('pointermove',e=>{if(touches.has(e.pointerId))touches.set(e.pointerId,{x:e.clientX,y:e.clientY});if(pinch&&touches.size===2)return zoomTo(pinch.size*spread()/pinch.d);if(!down)return;const dx=e.clientX-down.x,dy=e.clientY-down.y;
  if(!down.dir&&Math.hypot(dx,dy)>12){down.dir=Math.abs(dy)>Math.abs(dx)?'y':'x';cancelAnimationFrame(anim);if(auto.on||auto.count)pause();down.off=off;down.vy=vy}
  if(down.dir==='y'&&segs[cur]&&(tall()||S.view==='strip'))peek(down.vy+dy);
  if(down.dir==='x'&&S.view==='strip'){off=down.off-dx;draw()}});
stage.addEventListener('pointerup',e=>{lift(e);if(!down)return;const d=down,dx=e.clientX-d.x,dy=e.clientY-d.y;down=null;if(!segs[cur])return;
  if(!d.dir&&!document.body.classList.contains('play'))return play(true);
  if(!d.dir)return go(e.clientX-stage.getBoundingClientRect().left<W/3?-1:1);
  if(d.dir==='y'&&(tall()||S.view==='strip'))return;
  if(flow()){const f=(d.dir==='y'?dy:dx)<0?1:-1,l=Math.max(0,Math.min(lines.length-1,segs[cur].line+f));return move(lines[l].from)}
  let n=0;segs.forEach((s,i)=>{if(s.X-lead()<=off+s.w*.5)n=i});move(n)});
stage.addEventListener('pointercancel',e=>{lift(e);down=null;off=target();vy=rest();draw()});
new ResizeObserver(()=>layout()).observe(stage);

$('file').addEventListener('change',async e=>{
  const fs=[...e.target.files];e.target.value='';if(!fs.length)return;$('lib').classList.remove('on');
  try{const files=[];for(const f of fs)files.push({type:f.type||(/\.pdf$/i.test(f.name)?'application/pdf':'image/jpeg'),buf:await f.arrayBuffer()});
    await open({id:Date.now()+'-'+Math.random().toString(36).slice(2,7),name:fs[0].name.replace(/\.[^.]+$/,''),files,at:Date.now()})}
  catch(x){say('Can’t read this file: '+(x.message||x),6000)}
});
$('libBtn').onclick=async()=>{pause();const L=$('list');L.textContent='';$('lib').classList.add('on');let all=[];
  try{all=await store('readonly',s=>s.getAll())}catch{}
  if(!all.length)L.textContent='No saved music yet. Press Import music above.';
  all.sort((a,b)=>b.at-a.at).forEach(p=>{const d=document.createElement('div'),t=document.createElement('span'),o=document.createElement('button'),x=document.createElement('button');d.className='item';t.textContent=p.name;o.textContent='Open';x.textContent='Delete';
    o.onclick=()=>{$('lib').classList.remove('on');open(p)};
    x.onclick=async()=>{if(x.dataset.sure){await store('readwrite',s=>s.delete(p.id));d.remove();if(piece?.id===p.id)demo()}else{x.dataset.sure=1;x.textContent='Really delete?'}};
    d.append(t,o,x);L.append(d)})};
$('libDone').onclick=()=>$('lib').classList.remove('on');

const MARKS=[['bar','Barline'],['start','Repeat start'],['end','Repeat end'],['v1','1st ending'],['v2','2nd ending'],['dc','D.C.'],['ds','D.S.'],['segno','Segno'],['tocoda','To Coda'],['coda','Coda'],['fine','Fine']];let tool='bar';
$('tools').innerHTML=MARKS.map(([k,t])=>`<button data-t="${k}">${t}</button>`).join('');
const pick=t=>{tool=t;document.querySelectorAll('#tools button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.t===t)))};pick('bar');
$('tools').onclick=e=>{const b=e.target.closest('button');if(b){addMode(false);pick(b.dataset.t)}};
let adding=false;const addMode=v=>{adding=v;$('addRow').setAttribute('aria-pressed',String(v))};
async function showFix(){
  pause();
  $('fix').classList.add('on');const box=$('pages');box.textContent='';addMode(false);
  for(let i=0;i<pages.length;i++){const d=document.createElement('div');d.className='pg';d.dataset.i=i;box.append(d);
    d.append(await crop(pages[i],0,0,A,pages[i].h,1100/A));boxes(d,i);
    d.addEventListener('click',e=>{if(!adding)return;e.stopPropagation();const y=(e.clientY-d.getBoundingClientRect().top)/d.clientWidth*A,sp=median(piece.rows.map(r=>r.sp))||14;
      piece.rows.push({page:i,sp,y0:y-2*sp,y1:y+2*sp,top:Math.max(0,y-6*sp),bottom:Math.min(pages[i].h,y+6*sp),left:median(piece.rows.map(r=>r.left))||A*.06,right:median(piece.rows.map(r=>r.right))||A*.94,bars:[],marks:[]});
      piece.rows.sort((a,b)=>a.page-b.page||a.y0-b.y0);addMode(false);boxes(d,i)},true)}
}
function boxes(d,i){
  d.querySelectorAll('.row').forEach(r=>r.remove());const h=pages[i].h,pc=v=>v*100+'%';
  for(const r of piece.rows.filter(r=>r.page===i)){
    const b=document.createElement('div');b.className='row';const put=()=>{b.style.left=pc(r.left/A);b.style.width=pc((r.right-r.left)/A);b.style.top=pc(r.top/h);b.style.height=pc((r.bottom-r.top)/h)};put();
    const bars=()=>{b.querySelectorAll('i').forEach(n=>n.remove());r.bars.forEach(x=>{const n=document.createElement('i');n.style.left=pc((x-r.left)/(r.right-r.left));b.append(n)});
      b.querySelectorAll('em').forEach(n=>n.remove());const e=[r.left,...r.bars.filter(x=>x<tail(r)),r.right];for(let k=1;k<e.length;k++){const t=MARKS.filter(([m])=>(r.marks||[]).some(q=>q.t===m&&q.x>=e[k-1]&&q.x<e[k])).map(m=>m[1]);if(!t.length)continue;const n=document.createElement('em');n.textContent=t.join(' ');n.style.left=pc((e[k-1]-r.left)/(r.right-r.left));n.style.maxWidth=pc((e[k]-e[k-1])/(r.right-r.left));b.append(n)}};bars();
    b.onclick=e=>{if(e.target!==b)return;const q=b.getBoundingClientRect(),x=r.left+(e.clientX-q.left)/q.width*(r.right-r.left),at=[r.left,...r.bars.filter(v=>v<tail(r)),r.right],z=at.findIndex((v,n)=>n&&x<v);if(tool!=='bar'){if(z<1)return;r.marks=r.marks||[];const had=r.marks.filter(m=>m.t===tool&&m.x>=at[z-1]&&m.x<at[z]);if(had.length)r.marks=r.marks.filter(m=>!had.includes(m));else r.marks.push({t:tool,x:(at[z-1]+at[z])/2});bars();return}const k=r.bars.findIndex(v=>Math.abs(v-x)<r.sp*1.3);k>=0?r.bars.splice(k,1):r.bars.push(x);r.bars.sort((a,z)=>a-z);bars()};
    for(const c of 'tb'){const u=document.createElement('u');u.className=c;u.onpointerdown=e=>{e.preventDefault();u.setPointerCapture(e.pointerId);u.onpointermove=m=>{const y=(m.clientY-d.getBoundingClientRect().top)/d.clientWidth*A;if(c==='t')r.top=Math.max(0,Math.min(y,r.y0));else r.bottom=Math.min(h,Math.max(y,r.y1));put()}};u.onpointerup=()=>u.onpointermove=null;b.append(u)}
    const x=document.createElement('button');x.textContent='Remove line';x.onclick=()=>{piece.rows.splice(piece.rows.indexOf(r),1);b.remove()};b.append(x);d.append(b)}
}
$('fixBtn').onclick=showFix;$('addRow').onclick=()=>addMode(!adding);
$('fixDone').onclick=()=>{$('fix').classList.remove('on');gen++;cache.clear();save();layout()};
$('redo').onclick=async()=>{$('fix').classList.remove('on');await open(piece,true);showFix()};

const demo=()=>open({id:'demo',demo:true,name:'Example: Bach Cello Suite No. 1, Prelude',files:[{type:'image/svg+xml',buf:new TextEncoder().encode($('demo').textContent.trim()).buffer}]});
ui();
(async()=>{let p=null;if(S.last)try{p=await store('readonly',s=>s.get(S.last))}catch{}await(p?open(p):demo());if(document.body.classList.contains('play'))play(true,true)})();
if(HOME){
  navigator.storage?.persist?.().catch(()=>{});
  navigator.serviceWorker?.register('sw.js').then(()=>navigator.serviceWorker.ready).then(()=>{$('offline').textContent=' Ready to use offline.'}).catch(()=>{});
  let seen=false;try{seen=localStorage.getItem('hint')==='1'}catch{}
  $('hint').hidden=installed||seen;$('hintX').onclick=()=>{$('hint').hidden=true;try{localStorage.setItem('hint','1')}catch{}};
}
window.__t={auto,restAt:l=>{const c=cur;cur=lines[l].from;const y=rest();cur=c;return y},crop,pages:()=>pages,size:setSize,get zooming(){return !!zoom},unit,get V(){return V},get off(){return off},get vy(){return vy},get H(){return H},get W(){return W},lead,get lines(){return lines},unroll,get M(){return M},get piece(){return piece},get segs(){return segs},get cur(){return cur},get cache(){return cache},S};
}

const http=require('http'),fs=require('fs'),path=require('path'),{WebSocketServer}=require('ws');
const W=6000,DT=1/30,MAXC=16,FOOD=1500,VIR=28,BOTS=20;
const rnd=(a,b)=>a+Math.random()*(b-a),R=m=>Math.sqrt(m)*6,clamp=(v,a,b)=>v<a?a:v>b?b:v;
let uid=1,tick=0;const players=new Map(),food=[],viruses=[],ejected=[];
const REC=path.join(__dirname,'records.json');let records=[];try{records=JSON.parse(fs.readFileSync(REC))}catch{}
const newFood=()=>({id:uid++,x:rnd(0,W),y:rnd(0,W),c:uid%7});
const newVirus=(x=rnd(200,W-200),y=rnd(200,W-200))=>({id:uid++,x,y,m:100,fed:0,vx:0,vy:0});
for(let i=0;i<FOOD;i++)food.push(newFood());for(let i=0;i<VIR;i++)viruses.push(newVirus());
const cell=(p,x,y,m)=>({id:uid++,p,x,y,m,vx:0,vy:0,cx:0,cy:0,merge:0,dead:false});
function makePlayer(name,skin,bot){const p={id:uid++,name,skin,bot,cells:[],tx:0,ty:0,max:0,eaten:0,born:0,ws:null,gone:0,lastW:0};players.set(p.id,p);return p}
function spawn(p){let x,y,i=0;do{x=rnd(100,W-100);y=rnd(100,W-100)}while(i++<20&&[...players.values()].some(o=>o.cells.some(c=>Math.hypot(c.x-x,c.y-y)<R(c.m)+300)));
 p.cells=[cell(p,x,y,p.bot?rnd(20,150):20)];p.tx=x;p.ty=y;p.max=20;p.eaten=0;p.born=Date.now()}
function center(p){let m=0,x=0,y=0;for(const c of p.cells){m+=c.m;x+=c.x*c.m;y+=c.y*c.m}return{x:x/m||0,y:y/m||0,m}}
function child(c,m,a,speed){const n=cell(c.p,c.x,c.y,m);n.vx=Math.cos(a)*speed;n.vy=Math.sin(a)*speed;const t=Date.now()+(30+m*.023)*1000;n.merge=c.merge=t;c.p.cells.push(n)}
function split(p){for(const c of [...p.cells]){if(p.cells.length>=MAXC)break;if(c.m<36)continue;c.m/=2;child(c,c.m,Math.atan2(p.ty-c.y,p.tx-c.x),900)}}
function eject(p){if(Date.now()-p.lastW<100)return;p.lastW=Date.now();for(const c of p.cells){if(c.m<35)continue;c.m-=16;const a=Math.atan2(p.ty-c.y,p.tx-c.x)+rnd(-.08,.08),r=R(c.m)+14;
 ejected.push({id:uid++,x:c.x+Math.cos(a)*r,y:c.y+Math.sin(a)*r,vx:Math.cos(a)*850,vy:Math.sin(a)*850,m:12,c:p.skin})}if(ejected.length>400)ejected.splice(0,ejected.length-400)}
function move(o){o.x=clamp(o.x+o.vx*DT,0,W);o.y=clamp(o.y+o.vy*DT,0,W);o.vx*=.9;o.vy*=.9}
function think(p){const me=center(p),big=Math.max(...p.cells.map(c=>c.m));let flee=null,prey=null,fd=500,pd=700;
 for(const o of players.values())if(o!==p)for(const c of o.cells){const d=Math.hypot(c.x-me.x,c.y-me.y)-R(c.m);
  if(c.m>big*1.25&&d<fd){fd=d;flee=c}else if(big>c.m*1.3&&d<pd){pd=d;prey=c}}
 if(flee){p.tx=me.x*2-flee.x;p.ty=me.y*2-flee.y;if(p.tx<0||p.tx>W)p.tx=W/2;if(p.ty<0||p.ty>W)p.ty=W/2}
 else if(prey){p.tx=prey.x;p.ty=prey.y;if(p.cells.length<3&&big>prey.m*2.8&&pd<280&&Math.random()<.1)split(p)}
 else{let best=1e9;for(const f of food){const d=(f.x-me.x)**2+(f.y-me.y)**2;if(d<best){best=d;p.tx=f.x;p.ty=f.y}}}
 if(big>133)for(const v of viruses){const d=Math.hypot(v.x-me.x,v.y-me.y);if(d<R(big)+120){p.tx=me.x*2-v.x;p.ty=me.y*2-v.y}}}
const canEat=(a,m,x,y,r)=>a.m>=m*1.25&&Math.hypot(a.x-x,a.y-y)<R(a.m)-r*.4;
function step(){const now=Date.now();tick++;
 for(const p of players.values()){
  if(p.gone&&now>p.gone){players.delete(p.id);continue}
  if(p.bot){if(!p.cells.length){spawn(p)}if(tick%6===p.id%6)think(p)}
  for(const c of p.cells){const dx=p.tx-c.x,dy=p.ty-c.y,d=Math.hypot(dx,dy)||1,s=750*c.m**-.3*Math.min(1,d/(R(c.m)+20));
   c.cx+=(dx/d*s-c.cx)*.18;c.cy+=(dy/d*s-c.cy)*.18;c.x+=c.cx*DT;c.y+=c.cy*DT;move(c);if(c.m>20)c.m*=1-.002*DT}
  for(let i=0;i<p.cells.length;i++)for(let j=i+1;j<p.cells.length;j++){const a=p.cells[i],b=p.cells[j];if(a.dead||b.dead)continue;
   let dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy)||1;const sum=R(a.m)+R(b.m);
   if(now>a.merge&&now>b.merge){if(d<Math.max(R(a.m),R(b.m))){const m=a.m+b.m;a.x+=dx*b.m/m;a.y+=dy*b.m/m;a.m=m;b.dead=true}}
   else if(d<sum&&Math.hypot(b.vx,b.vy)<250){const push=(sum-d)/d,wa=b.m/(a.m+b.m);a.x-=dx*push*wa;a.y-=dy*push*wa;b.x+=dx*push*(1-wa);b.y+=dy*push*(1-wa)}}
  p.cells=p.cells.filter(c=>!c.dead)}
 for(const e of ejected){move(e);for(const v of viruses)if(!e.dead&&Math.hypot(e.x-v.x,e.y-v.y)<R(v.m)){e.dead=true;v.m+=12;
   if(++v.fed>=7){v.fed=0;v.m=100;const s=Math.hypot(e.vx,e.vy)||1;if(viruses.length<VIR*2){const n=newVirus(v.x,v.y);n.vx=e.vx/s*800;n.vy=e.vy/s*800;viruses.push(n)}}}}
 viruses.forEach(move);
 const all=[...players.values()].flatMap(p=>p.cells).sort((a,b)=>b.m-a.m);
 for(const a of all){if(a.dead)continue;const r=R(a.m),p=a.p;
  for(let i=0;i<food.length;i++){const f=food[i];if(Math.abs(f.x-a.x)<r&&Math.abs(f.y-a.y)<r&&Math.hypot(f.x-a.x,f.y-a.y)<r){a.m+=1;food[i]=newFood()}}
  for(const e of ejected)if(!e.dead&&canEat(a,e.m,e.x,e.y,R(e.m))){a.m+=e.m;e.dead=true}
  for(const b of all)if(b.p!==p&&!b.dead&&canEat(a,b.m,b.x,b.y,R(b.m))){a.m+=b.m;b.dead=true;p.eaten++}
  for(let i=viruses.length-1;i>=0;i--){const v=viruses[i];if(a.m>v.m*1.33&&canEat(a,v.m,v.x,v.y,R(v.m))){a.m+=v.m;viruses.splice(i,1);
    const n=Math.min(MAXC-p.cells.length,8,Math.floor(a.m/20));if(n>0){const m=a.m/(n+1);a.m=m;for(let k=0;k<n;k++)child(a,m,rnd(0,7),rnd(500,800))}}}}
 for(let i=ejected.length-1;i>=0;i--)if(ejected[i].dead)ejected.splice(i,1);
 if(viruses.length<VIR)viruses.push(newVirus());
 for(const p of players.values()){const had=p.cells.length;p.cells=p.cells.filter(c=>!c.dead);const m=center(p).m;p.max=Math.max(p.max,m);
  if(had&&!p.cells.length&&!p.bot)die(p)}
 if(tick%2===0)broadcast()}
const send=(ws,o)=>{if(ws&&ws.readyState===1&&ws.bufferedAmount<1e6)ws.send(JSON.stringify(o))};
function die(p){const score=Math.round(p.max);records.push({name:p.name,score});records.sort((a,b)=>b.score-a.score);records.length=Math.min(records.length,10);
 fs.writeFile(REC,JSON.stringify(records),()=>{});send(p.ws,{t:'dead',max:score,eaten:p.eaten,time:Math.round((Date.now()-p.born)/1000),records})}
function broadcast(){const list=[...players.values()].filter(p=>p.cells.length),lb=list.map(p=>[p.name,Math.round(center(p).m),p.id]).sort((a,b)=>b[1]-a[1]).slice(0,10);
 for(const p of players.values()){if(!p.ws||!p.cells.length)continue;const me=center(p),k=Math.min(1,64/p.cells.reduce((s,c)=>s+R(c.m),0))**.4,vw=950/k+200;
  const see=o=>Math.abs(o.x-me.x)<vw+R(o.m||1)&&Math.abs(o.y-me.y)<vw+R(o.m||1),r=Math.round,cells=[],names={};
  for(const o of list)for(const c of o.cells)if(see(c)){cells.push([c.id,r(c.x),r(c.y),r(R(c.m)),o.id,r(c.m)]);names[o.id]=[o.name,o.skin]}
  send(p.ws,{t:'s',c:cells,p:names,f:food.filter(see).map(f=>[f.id,r(f.x),r(f.y),f.c]),v:viruses.filter(see).map(v=>[v.id,r(v.x),r(v.y),r(R(v.m))]),
   e:ejected.filter(see).map(e=>[e.id,r(e.x),r(e.y),e.c]),me:[p.id,r(me.x),r(me.y),r(me.m)],lb})}}
const server=http.createServer((q,s)=>{if(q.url.split('?')[0]!=='/'){s.writeHead(404);return s.end()}s.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});fs.createReadStream(path.join(__dirname,'public/index.html')).pipe(s)});
new WebSocketServer({server,maxPayload:512}).on('connection',ws=>{let p=null,lastSplit=0;
 ws.on('message',raw=>{let d;try{d=JSON.parse(raw)}catch{return}if(!d)return;
  if(d.t==='join'){const old=[...players.values()].find(o=>o.token&&o.token===d.token);
   if(p&&p!==old)players.delete(p.id);
   if(old&&old.cells.length){p=old;p.gone=0}else{if(old)players.delete(old.id);if(d.resume)return send(ws,{t:'lost'});
    p=makePlayer(String(d.name||'Микроб').slice(0,15),(d.skin|0)%8,false);p.token=String(d.token).slice(0,40);spawn(p)}
   p.ws=ws;send(ws,{t:'ok',world:W})}
  else if(!p||!p.cells.length)return;
  else if(d.t==='m'&&Number.isFinite(d.x)&&Number.isFinite(d.y)){const c=center(p);p.tx=c.x+clamp(d.x,-3000,3000);p.ty=c.y+clamp(d.y,-3000,3000)}
  else if(d.t==='split'&&Date.now()-lastSplit>150){lastSplit=Date.now();split(p)}
  else if(d.t==='w')eject(p)});
 ws.on('close',()=>{if(p&&p.ws===ws){p.ws=null;p.gone=Date.now()+15000;const c=center(p);p.tx=c.x;p.ty=c.y}})});
['Амёба','Нуклон','Зигота','Бацилла','Спора','Вакуоль','Кокк','Плазма','Мицелий','Вибрион'].forEach((n,i)=>{for(let k=0;k<BOTS/10;k++)spawn(makePlayer(n+(k?' II':''),(i+k)%8,true))});
setInterval(step,1000*DT);
server.listen(process.env.PORT||3000,()=>console.log('http://localhost:'+(process.env.PORT||3000)));

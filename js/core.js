'use strict';
/* ---------- tiny helpers ---------- */
const $=(s,r=document)=>r.querySelector(s),$$=(s,r=document)=>[...r.querySelectorAll(s)];
class Safe{constructor(s){this.s=s}toString(){return this.s}}
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const ren=v=>v==null||v===false||v===true?'':v instanceof Safe?v.s:Array.isArray(v)?v.map(ren).join(''):esc(v);
const h=(st,...v)=>new Safe(st.reduce((a,x,i)=>a+x+(i<v.length?(typeof v[i]==='boolean'&&/aria-[a-z]+="$/.test(x)?String(v[i]):ren(v[i])):''),''));
const uid=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,8);
const clone=o=>o===undefined?undefined:JSON.parse(JSON.stringify(o));
const same=(a,b)=>JSON.stringify(norm(a))===JSON.stringify(norm(b));
const norm=v=>v===undefined||v===''||v===null||v===false||(Array.isArray(v)&&!v.length)?null:Array.isArray(v)?v.map(norm):typeof v==='object'?Object.fromEntries(Object.keys(v).sort().filter(k=>norm(v[k])!==null).map(k=>[k,norm(v[k])])):v;
const sum=(a,f=x=>x)=>a.reduce((t,x)=>t+(f(x)||0),0);
const by=(f,d=1)=>(a,b)=>{const x=f(a)??'',y=f(b)??'';return (x===''?1:0)-(y===''?1:0)||(typeof x==='number'&&typeof y==='number'?x-y:String(x).localeCompare(String(y),undefined,{numeric:true}))*d};
const pad=n=>String(n).padStart(2,'0');
const ymd=d=>d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate());
const today=()=>ymd(new Date());
const pdate=s=>{const[a,b,c]=String(s).slice(0,10).split('-').map(Number);return new Date(a,b-1,c)};
const addDays=(s,n)=>{const d=pdate(s);d.setDate(d.getDate()+n);return ymd(d)};
const addMonths=(s,n)=>{const d=pdate(s),day=d.getDate();d.setDate(1);d.setMonth(d.getMonth()+n);d.setDate(Math.min(day,new Date(d.getFullYear(),d.getMonth()+1,0).getDate()));return ymd(d)};
const daysTo=s=>Math.round((pdate(s)-pdate(today()))/864e5);
const fdate=(s,o={month:'short',day:'numeric',year:'numeric'})=>s?pdate(s).toLocaleDateString('en-PH',o):'';
const ftime=t=>{if(!t)return'';const[a,b]=t.split(':').map(Number);return((a+11)%12+1)+':'+pad(b)+(a<12?' am':' pm')};
const mins=t=>{const[a,b]=(t||'0:0').split(':').map(Number);return a*60+b},hhmm=m=>pad(Math.floor(((m%1440)+1440)%1440/60))+':'+pad(((m%60)+60)%60);
const fstamp=t=>t?new Date(t).toLocaleString('en-PH',{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'}):'';
const rel=d=>{const n=daysTo(d);return n===0?'today':n===1?'tomorrow':n===-1?'yesterday':n>0?`in ${n} days`:`${-n} days ago`};
const CUR={PHP:'₱',USD:'$',EUR:'€',GBP:'£',JPY:'¥',SGD:'S$',AUD:'A$'};
const cur=()=>W().currency||'PHP';
const money=(c,code=false)=>{const n=(c||0)/100,s=Math.abs(n).toLocaleString('en-PH',{minimumFractionDigits:c%100?2:0,maximumFractionDigits:2});return(n<0?'−':'')+(code?cur()+' ':(CUR[cur()]||cur()+' '))+s};
/* money is stored as whole centavos; text is parsed digit by digit so nothing passes through floating point */
const parseMoney=s=>{s=String(s??'').replace(/[^\d.\-]/g,'');if(!/\d/.test(s))return null;const neg=s[0]==='-';const[a,b='']=s.replace(/-/g,'').split('.');const v=Number(a||0)*100+Number((b+'00').slice(0,2));return neg?-v:v};
const safeUrl=u=>/^https?:\/\/[^\s]+\.[^\s]+$/i.test(u||'')?u:null;
const plural=(n,w,p)=>n+' '+(n===1?w:p||w+'s');
/* ---------- store: one shared source of truth ---------- */
const COLS=['settings','members','cats','guests','venues','layouts','suppliers','payments','expenses','funding','menus','crew','rooms','vehicles','logistics','events','tasks','timeline','program','entourage','contingency','contacts','incidents','boards','attire','inventory','documents','requirements','decisions','closeout','trash','log'];
const S={mode:'load',d:Object.fromEntries(COLS.map(c=>[c,new Map()])),ready:new Set(),me:null,uid:null,prefs:{},pending:0,err:null,last:null,demo:false,assets:null,dl:null,mcp:null,stale:false};
const all=c=>[...S.d[c].values()];
const get=(c,id)=>S.d[c].get(id);
const live=c=>all(c).filter(x=>!x.archived);
const W=()=>S.d.settings.get('wedding')||{};
let A=null;const TAB=uid();
function memAdapter(seed){const d={};for(const c of COLS)d[c]=new Map(Object.entries(seed?.[c]||{}));const subs={};
  const fire=c=>subs[c]?.(new Map([...d[c]].map(([k,v])=>[k,{...clone(v),id:k}])));
  return{d,sub(c,cb){subs[c]=cb;setTimeout(()=>fire(c))},async get(c,id){return d[c].has(id)?clone(d[c].get(id)):null},async set(c,id,v){d[c].set(id,clone(v));fire(c)},async del(c,id){d[c].delete(id);fire(c)},async lock(){},async upload(f){return{id:URL.createObjectURL(f),contentType:f.type,sizeBytes:f.size}},async delAsset(){}}}
function dbAdapter(db){return{
  sub(c,cb,er){let q=db.collection(c);if(c==='log')q=q.orderBy('day','desc').limit(80);q.onSnapshot(s=>cb(new Map(s.docs.map(x=>[x.id,{...x.data(),id:x.id}])),s.metadata.fromCache),er)},
  async get(c,id){const s=await db.doc(c+'/'+id).get();return s.exists?clone(s.data()):null},
  set:(c,id,v)=>db.doc(c+'/'+id).set(v),del:(c,id)=>db.doc(c+'/'+id).delete(),
  async lock(c,id){for(let i=0;i<8;i++){try{if((await db.doc(c+'/'+id).acquire({holder:TAB,ttlMs:1200})).acquired)return}catch(e){if(e.code!=='resource_exhausted')return}await new Promise(r=>setTimeout(r,250+Math.random()*200))}throw{code:'busy',message:'Someone else is saving this record right now. Try again in a moment.'}},
  upload:b=>S.assets.upload(b),delAsset:id=>S.assets.delete(id)}}
const DEEP={layouts:['objects','assign'],boards:['items'],settings:['ordered','delivered','tables']};
function flat(o,c){const r={};for(const k in o){if(k==='id'||k[0]==='_')continue;if(DEEP[c]?.includes(k)&&o[k]&&typeof o[k]==='object'){for(const j in o[k])r[k+'/'+j]=o[k][j]}else r[k]=o[k]}return r}
function diff(a,b,c){const x=flat(a||{},c),y=flat(b||{},c),r={};for(const k of new Set([...Object.keys(x),...Object.keys(y)]))if(!same(x[k],y[k]))r[k]=y[k]===undefined?null:y[k];return r}
function applyPatch(o,p){const r=clone(o);for(const k in p){const i=k.indexOf('/');if(i>0){const a=k.slice(0,i),b=k.slice(i+1);r[a]=r[a]||{};if(p[k]===null)delete r[a][b];else r[a][b]=p[k]}else if(p[k]===null)delete r[k];else r[k]=p[k]}return r}
const queue={};
const serial=(k,f)=>{const p=(queue[k]||Promise.resolve()).catch(()=>{}).then(f);queue[k]=p;return p};
const stamp=()=>({_by:S.uid,_at:Date.now()});
class Cancelled extends Error{}
/* three-way merge: edits to different fields combine, edits to the same field ask a person */
async function save(c,data,base,o={}){
  const id=data.id||uid(),isNew=!base&&!S.d[c].has(id);base=isNew?{}:base||clone(get(c,id));
  const patch=diff(base,data,c);if(!isNew&&!Object.keys(patch).length)return id;
  const before=get(c,id);S.d[c].set(id,{...applyPatch(before||{},patch),...stamp(),id});changed();
  S.pending++;S.err=null;syncUI();
  try{await serial(c+'/'+id,async()=>{
    if(isNew){await A.set(c,id,{...applyPatch({},patch),_r:1,_cby:S.uid,_cat:Date.now(),...stamp()});return}
    await A.lock(c,id);const curr=await A.get(c,id);
    if(!curr){if(o.upsert)return A.set(c,id,{...applyPatch({},patch),_r:1,...stamp()});throw{message:'Another admin deleted this record while you were editing it.'}}
    const theirs=diff(base,curr,c);let use=patch;
    const clash=Object.keys(patch).filter(k=>k in theirs&&!same(theirs[k],patch[k]));
    if(clash.length){S.pending--;syncUI();let pick;try{pick=await resolveConflict(c,curr,clash,patch,theirs)}finally{S.pending++}
      if(!pick)throw new Cancelled();use={...patch};for(const k of clash)if(!pick.has(k))delete use[k];await A.lock(c,id)}
    const fresh=clash.length?await A.get(c,id):curr;
    const next=applyPatch(fresh||curr,use);if(o.check){const bad=o.check(next);if(bad)throw{message:bad}}
    await A.set(c,id,{...next,_r:(curr._r||1)+1,...stamp()})});
    S.last=Date.now();if(!o.quiet)logIt(isNew?'added':o.verb||'updated',c,id,data,isNew?null:patch,base)
  }catch(e){if(before)S.d[c].set(id,before);else S.d[c].delete(id);
    const now=await A.get(c,id).catch(()=>null);if(now)S.d[c].set(id,{...now,id});changed();
    if(!(e instanceof Cancelled)){S.err=errText(e);toast('Not saved. '+S.err,'bad')}S.pending--;syncUI();throw e}
  S.pending--;syncUI();return id}
const patchRec=(c,id,p,o)=>{const b=clone(get(c,id));return save(c,{...b,...p,id},b,o).catch(()=>{})};
async function remove(c,id){const r=get(c,id);if(!r)return;const{id:_,...rec}=r;S.pending++;syncUI();
  try{await A.set('trash',uid(),{c,rid:id,rec,name:nameOf(c,r),..._t()});await A.del(c,id);S.d[c].delete(id);logIt('deleted',c,id,r);S.last=Date.now();changed()}catch(e){S.err=errText(e);toast('Not deleted. '+S.err,'bad')}S.pending--;syncUI()}
const _t=()=>({at:Date.now(),by:S.uid});
const errText=e=>({resource_exhausted:'Too many changes at once. Wait a few seconds and try again.',quota_exceeded:'The planner storage is full. Remove old records or files first.',unavailable:'The connection dropped. Check your internet and try again.',revoked:'Your access changed. Reload the page.',invalid_argument:'You may have view-only access. Ask the owner to make you an Editor.'}[e?.code]||e?.message||'Something went wrong. Try again.');
/* ---------- activity log: one document per tab per day ---------- */
let logQ=[],logT,logDoc=null;
function logIt(act,c,id,rec,patch,base){if(c==='log'||c==='trash')return;
  const ch=patch&&Object.keys(patch).filter(k=>!['order'].includes(k)).slice(0,8).map(k=>({f:k,a:brief(flat(base||{},c)[k]),b:brief(patch[k])}));
  logQ.push({t:Date.now(),w:S.uid,n:S.me?.name||'',act,c,id,name:nameOf(c,rec),...(ch?.length?{ch}:{})});clearTimeout(logT);logT=setTimeout(flushLog,1500)}
const brief=v=>v==null?'':typeof v==='object'?(Array.isArray(v)?v.length+' items':'…'):String(v).slice(0,80);
async function flushLog(){if(!logQ.length||!A)return;const q=logQ;logQ=[];const day=today(),id=day+'_'+TAB;
  if(!logDoc||logDoc.id!==id)logDoc={id,e:[]};logDoc.e=[...logDoc.e,...q].slice(-500);try{await A.set('log',id,{day,e:logDoc.e})}catch{logQ=[...q,...logQ]}}
addEventListener('visibilitychange',()=>document.hidden&&flushLog());
const logs=()=>all('log').flatMap(d=>d.e||[]).sort((a,b)=>b.t-a.t);
const who=id=>get('members',id)?.name||'Someone';
/* ---------- scheduling renders ---------- */
let rq=0;const changed=()=>{if(!rq){rq=1;requestAnimationFrame(()=>{rq=0;render()})}};

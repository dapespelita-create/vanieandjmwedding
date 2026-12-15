'use strict';
/* ---------- every number in the planner is worked out here, from records ---------- */
const COMMITTED=['Reserved','Booked','Contract Signed'];
const posted=p=>(p.status||'Posted')==='Posted';
const signed=p=>posted(p)?(p.kind==='Refund'?-1:1)*(p.amount||0):0;
const paysOf=(k,id)=>all('payments').filter(p=>p[k]===id);
function supFin(s){const extras=sum((s.extras||[]).filter(x=>x.ok),x=>x.amount),pend=sum((s.extras||[]).filter(x=>!x.ok),x=>x.amount);
  const fee=s.fee??s.quote??0,disc=s.discount||0,adj=fee+extras-disc,ps=paysOf('supplierId',s.id).filter(p=>!p.expenseId),paid=sum(ps,signed),refunds=sum(ps.filter(p=>p.kind==='Refund'&&posted(p)),p=>p.amount);
  const down=sum(ps.filter(p=>p.label==='Downpayment'),signed),bal=adj-paid,off=s.booking==='Cancelled',com=COMMITTED.includes(s.booking);
  return{fee,extras,pend,disc,adj,paid,refunds,down,bal:off?0:bal,credit:bal<0?-bal:0,com,off,commit:com?adj:off?paid:0,est:!com&&!off?adj:0,state:off&&!paid?'Cancelled':paid<=0?'Unpaid':bal<=0?'Fully Paid':'Partially Paid',n:ps.length}}
function expFin(e){const paid=sum(paysOf('expenseId',e.id),signed),cancel=e.status==='Cancelled',com=!cancel&&(e.actual>0||e.status==='Confirmed'||paid>0),cost=e.actual||e.estimate||0;
  if(e.included)return{cost:0,paid:0,commit:0,est:0,bal:0,com:false,inc:true};
  return{cost,paid,com,commit:com?cost:cancel?paid:0,est:!com&&!cancel?e.estimate||0:0,bal:com?cost-paid:0,state:paid<=0?'Unpaid':cost-paid<=0?'Fully Paid':'Partially Paid'}}
function fin(){const sp=live('suppliers').map(s=>({r:s,c:'suppliers',cat:s.cat,f:supFin(s)})),ex=live('expenses').map(e=>({r:e,c:'expenses',cat:e.cat,f:expFin(e)})),rows=[...sp,...ex];
  const budget=W().budget||0,est=sum(rows,x=>x.f.est),commit=sum(rows,x=>x.f.commit),paid=sum(all('payments').filter(p=>!get('expenses',p.expenseId)?.included),signed);
  const owed=sum(rows.filter(x=>x.f.com),x=>Math.max(0,x.f.bal)),credit=sum(rows,x=>Math.max(0,-(x.f.com?x.f.bal:0)));
  const got=sum(live('funding'),f=>f.received),promised=sum(live('funding'),f=>f.promised);
  const cats=live('cats').filter(c=>c.kind==='spend').sort(by(c=>c.order)).map(c=>{const m=rows.filter(x=>x.cat===c.id);return{c,alloc:c.alloc||0,est:sum(m,x=>x.f.est),commit:sum(m,x=>x.f.commit),paid:sum(m,x=>x.f.paid)}});
  const un=rows.filter(x=>!get('cats',x.cat));if(un.length)cats.push({c:{id:'',name:'Uncategorized'},alloc:0,est:sum(un,x=>x.f.est),commit:sum(un,x=>x.f.commit),paid:sum(un,x=>x.f.paid)});
  return{rows,budget,est,commit,paid,owed,credit,got,promised,cats,free:budget-commit,cash:got-paid,alloc:sum(cats,x=>x.alloc),reserve:W().reserve||0}}
/* payment schedule: net payments fill instalments in due-date order */
function schedOf(s){const f=supFin(s);let left=f.paid;return[...(s.schedule||[])].sort(by(x=>x.due)).map(x=>{const p=Math.max(0,Math.min(left,x.amount||0));left-=p;return{...x,paid:p,left:(x.amount||0)-p}})}
function dues(){const r=[];for(const s of live('suppliers')){const f=supFin(s);if(!f.com||f.bal<=0)continue;for(const x of schedOf(s))if(x.left>0)r.push({c:'suppliers',id:s.id,name:s.name,label:x.label||'Instalment',due:x.due,amount:x.amount,paid:x.paid,left:Math.min(x.left,f.bal)})}
  for(const e of live('expenses')){const f=expFin(e);if(e.due&&!f.inc&&e.status!=='Cancelled'){const l=f.cost-f.paid;if(l>0)r.push({c:'expenses',id:e.id,name:e.name,label:f.com?'Expense':'Estimated expense',due:e.due,amount:f.cost,paid:f.paid,left:l})}}
  return r.sort(by(x=>x.due))}
/* ---------- guests ---------- */
const going=g=>g.rsvp==='Confirmed';
const guests=()=>live('guests');
function counts(){const g=guests(),n=f=>g.filter(f).length,as=activeLayout()?.assign||{};return{all:g.length,invited:n(x=>x.invite&&x.invite!=='Not Yet Invited'),yes:n(going),no:n(x=>x.rsvp==='Declined'),maybe:n(x=>x.rsvp==='Tentative'),wait:n(x=>!['Confirmed','Declined','Tentative','Cancelled'].includes(x.rsvp)),cancel:n(x=>x.rsvp==='Cancelled'),adult:n(x=>going(x)&&x.age!=='Child'&&x.age!=='Infant'),child:n(x=>going(x)&&(x.age==='Child'||x.age==='Infant')),vip:n(x=>x.vip&&!['Declined','Cancelled'].includes(x.rsvp)),seated:n(x=>going(x)&&as[x.id]),unseated:n(x=>going(x)&&!as[x.id]),here:n(x=>x.inAt),place:n(x=>x.placeholder)}}
const CREW=[['b','Breakfast'],['l','Lunch'],['d','Dinner'],['s','Snacks'],['w','Water & drinks']];
function crewTotals(){const r=live('crew'),o=S.d.settings.get('crewmeals')||{};return{heads:sum(r,x=>x.count),unconf:r.filter(x=>!x.confirmed).length,cost:sum(r,x=>sum(CREW,([k])=>x[k]||0)*(x.cost||0)),m:CREW.map(([k,l])=>{const need=sum(r,x=>x[k]),given=sum(r,x=>x['g'+k]);return{k,l,need,ordered:o.ordered?.[k]||0,delivered:o.delivered?.[k]||0,given,left:(o.delivered?.[k]||0)-given}})}}
/* ---------- seating ---------- */
const activeLayout=()=>get('layouts',W().activeLayout);
function seatOf(gid,l=activeLayout()){const a=l?.assign?.[gid];if(!a)return null;const o=l.objects?.[a.o];return o?{o,s:a.s,text:(o.label||'Table')+(a.s!=null?', seat '+(a.s+1):'')}:null}
const seatText=gid=>seatOf(gid)?.text||'';
function layoutStats(l){const t=Object.values(l?.objects||{}).filter(o=>o&&o.seats),cap=sum(t,o=>o.seats),ids=Object.keys(l?.assign||{}).filter(g=>get('guests',g)&&l.objects[l.assign[g].o]),resv=sum(t,o=>(o.reserved||[]).length);
  const per={};ids.forEach(g=>{const a=l.assign[g];(per[a.o]=per[a.o]||[]).push(g)});const over=t.filter(o=>(per[o.id]||[]).length+(o.reserved||[]).length>o.seats);
  const seen={},dup=[];for(const g of ids){const a=l.assign[g];if(a.s==null)continue;const k=a.o+'/'+a.s;if(seen[k])dup.push([seen[k],g,a]);seen[k]=g}
  const gone=ids.filter(g=>['Declined','Cancelled'].includes(get('guests',g).rsvp));return{tables:t.length,cap,seated:ids.length,resv,free:cap-ids.length-resv,per,over,dup,gone,unseated:guests().filter(g=>going(g)&&!l?.assign?.[g.id])}}
/* ---------- calendar: typed events plus every module deadline, derived so nothing is encoded twice ---------- */
function calItems(from,to){const r=[],w=W(),add=(date,title,kind,go,x={})=>{if(date&&date>=from&&date<=to)r.push({date,title,kind,go,...x})};
  add(w.date,'Wedding day','wedding',['timeline']);add(w.rsvpBy,'RSVP deadline','rsvp',['guests']);
  for(const e of live('events')){let d=e.date,i=0;while(d&&d<=to&&i<200){add(d,e.title,'event',['events',e.id],{start:e.start,end:e.end,cat:e.cat,rec:e,by:e.owner});if(!e.repeat||e.repeat==='Does not repeat')break;i++;d=e.repeat==='Weekly'?addDays(e.date,7*i):e.repeat==='Every 2 weeks'?addDays(e.date,14*i):addMonths(e.date,i);if(e.until&&d>e.until)break}}
  for(const t of live('tasks'))if(t.status!=='Done')add(t.due,t.title,'task',['tasks',t.id],{by:t.owner});
  for(const d of dues())add(d.due,`${d.name}: ${money(d.left)} due`,'payment',[d.c,d.id]);
  for(const x of live('requirements'))if(x.status!=='Complete'){add(x.due,x.name+' due','document',['requirements',x.id]);add(x.appt,x.name+' appointment','document',['requirements',x.id])}
  for(const x of live('attire')){add(x.fitting,x.name+' fitting','event',['attire',x.id]);add(x.pickup,x.name+' pickup','event',['attire',x.id]);add(x.ret,x.name+' return','event',['attire',x.id])}
  for(const x of live('decisions'))if(!['Approved','Rejected'].includes(x.status))add(x.due,'Decide: '+x.title,'task',['decisions',x.id]);
  for(const x of live('inventory'))if(['To Purchase','Ordered'].includes(x.status))add(x.due,x.name+' delivery','event',['inventory',x.id]);
  for(const x of live('closeout'))if(!x.done)add(x.due,x.title,'task',['closeout',x.id]);
  return r.sort((a,b)=>a.date.localeCompare(b.date)||(a.start||'').localeCompare(b.start||''))}
/* ---------- alerts: derived from records so they persist until the cause is fixed ---------- */
function alerts(){const r=[],w=W(),t=today(),add=(key,lvl,text,go,sub)=>r.push({key,lvl,text,go,sub});const off=S.prefs.offsets||[30,14,7,3,1,0],near=d=>{const n=daysTo(d);return n>=0&&n<=Math.max(...off,0)};const win=d=>{const n=daysTo(d);return[...off].sort((a,b)=>a-b).find(o=>n<=o)};
  for(const d of dues())if(d.due){if(d.due<t)add('od-'+d.id+d.due,2,`${d.name}: ${money(d.left)} overdue`,[d.c,d.id],d.label+', was due '+fdate(d.due));else if(near(d.due))add('pd-'+d.id+d.due+win(d.due),1,`${d.name}: ${money(d.left)} due ${rel(d.due)}`,[d.c,d.id],d.label)}
  for(const x of live('tasks'))if(x.status!=='Done'&&x.due){if(x.due<t)add('to-'+x.id+x.due,2,`Overdue task: ${x.title}`,['tasks',x.id],'Was due '+fdate(x.due)+(x.owner?', '+who(x.owner):''));else if(near(x.due)&&daysTo(x.due)<=7)add('td-'+x.id+x.due+win(x.due),0,`${x.title} is due ${rel(x.due)}`,['tasks',x.id],x.owner?who(x.owner):'No one assigned')}
  for(const e of live('events'))if(e.date&&daysTo(e.date)>=0&&daysTo(e.date)<=(e.remind??3))add('ev-'+e.id+e.date,0,`${e.title} ${rel(e.date)}`,['events',e.id],[ftime(e.start),e.place].filter(Boolean).join(', '));
  const c=counts(),f=fin(),l=activeLayout();
  if(c.wait&&(w.rsvpBy?daysTo(w.rsvpBy)<=14:c.invited))add('rs-'+c.wait,w.rsvpBy&&w.rsvpBy<t?2:1,`${plural(c.wait,'guest')} yet to reply`,['guests'],w.rsvpBy?'RSVP deadline '+fdate(w.rsvpBy):'No RSVP deadline set');
  if(l){const s=layoutStats(l);if(s.unseated.length)add('us-'+s.unseated.length,1,`${plural(s.unseated.length,'confirmed guest')} without a seat`,['seating'],l.name);if(s.cap&&c.yes>s.cap-s.resv)add('sc-'+c.yes,2,`Not enough seats: ${c.yes} confirmed, ${s.cap-s.resv} available`,['seating'],l.name);if(s.over.length)add('ov-'+s.over.length,2,`${s.over.map(o=>o.label).join(', ')} over capacity`,['seating'],l.name);if(s.dup.length)add('ds-'+s.dup.length,2,'Two guests share the same seat',['seating'],s.dup.map(d=>d.slice(0,2).map(g=>get('guests',g).name).join(' and ')).join('; '));if(s.gone.length)add('gn-'+s.gone.length,1,`${plural(s.gone.length,'seat')} held by guests who declined or cancelled`,['seating'],'Review seating and catering')}
  if(f.budget&&f.commit>f.budget)add('bo-'+f.commit,2,`Commitments are ${money(f.commit-f.budget)} over the approved budget`,['budget']);
  for(const x of f.cats)if(x.alloc&&x.commit+x.est>x.alloc)add('bc-'+x.c.id+x.commit,1,`${x.c.name} is ${money(x.commit+x.est-x.alloc)} over its allocation`,['budget']);
  const ct=crewTotals();if(ct.unconf)add('cm-'+ct.unconf,1,`${plural(ct.unconf,'crew team')} with unconfirmed meal counts`,['crew']);
  const g=S.d.settings.get('catering');if(g?.final&&g.snap!=null&&g.snap!==c.yes)add('gc-'+c.yes,2,`Confirmed guests changed from ${g.snap} to ${c.yes} after the caterer’s final count`,['catering'],'Guaranteed count: '+g.final);
  for(const s of live('suppliers'))if(COMMITTED.includes(s.booking)&&!docsOf('suppliers',s.id).some(d=>d.folder==='Contracts'))add('mc-'+s.id,0,`No contract on file for ${s.name}`,['suppliers',s.id]);
  for(const x of live('requirements'))if(x.status!=='Complete'&&x.due&&daysTo(x.due)<=30)add('rq-'+x.id+win(x.due),x.due<t?2:1,`${x.name} ${x.due<t?'is overdue':'due '+rel(x.due)}`,['requirements',x.id]);
  const dec=live('decisions').filter(x=>['Pending','Proposed','For revision'].includes(x.status||'Pending'));if(dec.length)add('dc-'+dec.length,1,`${plural(dec.length,'decision')} awaiting approval`,['decisions'],dec.slice(0,3).map(x=>x.title).join(', '));
  const dupR={};for(const p of all('payments'))if(posted(p)&&p.ref){const k=(p.method||'')+p.ref.trim().toLowerCase();if(dupR[k])add('dr-'+p.id,1,`Reference ${p.ref} is used on two payments`,['payments',p.id]);dupR[k]=1}
  return r.sort((a,b)=>b.lvl-a.lvl)}
const unread=()=>alerts().filter(a=>!S.prefs.read?.[a.key]);
const docsOf=(c,id)=>all('documents').filter(d=>(d.links||[]).some(l=>l.c===c&&l.id===id));
function progress(){const t=live('tasks');return t.length?Math.round(t.filter(x=>x.status==='Done').length/t.length*100):null}
/* ---------- wedding-day schedule, with approved programme items placed after the programme start ---------- */
function daySchedule(){const w=W();let m=w.programStart?mins(w.programStart):null;const r=live('timeline').map(x=>({...x,date:x.date||w.date||'',src:'timeline'}));
  if(m!=null)for(const p of live('program').sort(by(x=>x.order))){const d=Number(p.dur)||0;if(p.ok)r.push({id:p.id,title:p.title,start:hhmm(m),end:hhmm(m+d),src:'program',date:w.date||'',owner:p.owner,people:p.people,status:p.status,venue:w.receptionVenue,actS:p.actS,actE:p.actE});m+=d}
  return r.sort((a,b)=>a.date.localeCompare(b.date)||(a.start||'99').localeCompare(b.start||'99'))}
function clashes(rows){const r=[];rows.forEach((a,i)=>rows.slice(i+1).forEach(b=>{if(a.date!==b.date||!a.start||!b.start)return;const ae=a.end||hhmm(mins(a.start)+1),be=b.end||hhmm(mins(b.start)+1);if(mins(a.start)<mins(be)&&mins(b.start)<mins(ae)){const s=(a.suppliers||[]).find(x=>(b.suppliers||[]).includes(x));if(a.owner&&a.owner===b.owner)r.push([a,b,who(a.owner)]);else if(s&&a.venue!==b.venue)r.push([a,b,get('suppliers',s)?.name])}for(const[x,y]of[[a,b],[b,a]])if((y.deps||[]).includes(x.id)&&mins(y.start)<mins(x.end||x.start))r.push([x,y,'order: “'+y.title+'” depends on “'+x.title+'”'])}));return r}

// Management simulation. Timelines and risks are gameplay parameters.
const Career=(()=>{
 const limit=(n,a=0,b=100)=>Math.max(a,Math.min(b,n)),round=n=>Math.round(n*10000)/10000;
 const days=(a,b)=>(Date.parse(a)-Date.parse(b))/86400000;
 const latest=(...dates)=>dates.filter(Boolean).sort().pop()||'';
 function random(seed){
  let h=2166136261;
  for(const c of String(seed))h=Math.imul(h^c.charCodeAt(0),16777619);
  return ()=>{h=(h+0x6D2B79F5)|0;let t=Math.imul(h^h>>>15,1|h);t^=t+Math.imul(t^t>>>7,61|t);return ((t^t>>>14)>>>0)/4294967296};
 }
 const pick=(rng,min,max)=>min+Math.floor(rng()*(max-min+1));
 const regions={
  head:[.5,'chin headMovement composure fightIQ'],face:[1.2,'blocking'],body:[1,'body stamina'],
  hand:[.9,'punchPower clinchControl'],arm:[1,'punchSpeed groundControl'],shoulder:[.85,'punchPower submissionDefense'],
  leg:[1,'legs kickPower kickSpeed'],knee:[.8,'footwork takedowns takedownDefense'],ankle:[.75,'footwork rangeManagement'],
  wrist:[.75,'punchPower submissions'],elbow:[.75,'clinchStriking submissionDefense'],hip:[.75,'kickPower groundEscapes']
 };
 const part=r=>r.split(' ').pop(),side=r=>r.includes(' ')?r.split(' ')[0]:'';
 const paired=(r,rng)=>['head','face','body'].includes(r)?r:(rng()<.5?'left ':'right ')+r;
 const band=(n,thresholds)=>thresholds.filter(x=>n>x).length;
 const tier=n=>band(n,[10,25,40,60,80]);
 const wearTier=n=>band(n,[20,40,60,75,90]);
 function profile(f){
  if(f.med)return f.med;
  const rng=random('phys'+f.id+f.name),a=ensureFighterAttributes(f),traits={};
  for(const k of ['durability','cutResistance','boneStrength','jointDurability','injuryResistance','longevity','naturalRecovery']){
   const base=k==='naturalRecovery'?a.recovery:k==='durability'?(a.body+a.legs)/2:55;
   traits[k]=limit(Math.round(.5*base+.5*pick(rng,10,95)+pick(rng,-12,12)));
  }
  return f.med={traits,regions:{},records:[],knockouts:[],contacts:{},last:state.date};
 }
 // Each region holds temporary, long-term, permanent and pre-save permanent wear.
 function region(m,r){return m.regions[r]??=[0,0,0,0]}
 function permanentPenalty(n){return n<1?0:[1,2,4,7,12,20,30][band(n,[5,15,25,40,60,80])]}
 function effective(f){
  const a={...ensureFighterAttributes(f)},m=f.med;if(!m)return a;
  const penalties={};
  for(const [r,[temp,long,perm,start]] of Object.entries(m.regions)){
   const cost=temp*.12+[0,1,3,5,9,14][tier(long)]+Math.max(0,permanentPenalty(perm)-permanentPenalty(start));
   for(const key of regions[part(r)][1].split(' '))penalties[key]=Math.max(penalties[key]||0,cost);
  }
  for(const [key,v] of Object.entries(penalties))a[key]=limit(Math.round(a[key]-v),1,99);
  return a;
 }
 function wear(f){
  const m=profile(f);
  return Math.max(0,...Object.values(m.regions).map(v=>v[2]+v[1]*.35));
 }
 function decline(f){
  const m=profile(f);
  return (1+(50-m.traits.longevity)/250)*[1,1.05,1.15,1.3,1.6,2][band(wear(f),[19,39,59,74,89])];
 }
 function retire(f,reason){
  notice(f,'Medical retirement',reason);
  f.retirementDate=state.date;f.retiredFrom=f.promotion;f.status='Retired';f.promotion='Retired';
  state.contracts=state.contracts.filter(c=>c.id!==f.id);
  for(const title of Object.values(state.championships||{})){
   for(const key of ['championId','interimChampionId'])if(title[key]===f.id){
    title[key]=null;(title.history??=[]).push({date:state.date,description:f.name+' vacated the title following retirement.'});
   }
  }
  log(f.name+' retired after a medical review.');
 }
 function health(f){
  const m=profile(f),t=m.traits,g=gymById(f.gymLastAttendedId||f.gymId)?.ratings;
  const age=limit(100-((f.age||30)-18)*3),discipline=f.hiddenPersonalityFactors?.discipline??50,medical=(g?.medical??3)*20;
  return {age,discipline,medical,recovery:t.naturalRecovery};
 }
 function recovery(f,r,activity=1){
  const m=f.med,h=health(f),history=m.records.filter(x=>x.region===r).length;
  const score=.3*h.recovery+.2*h.age+.15*h.medical+.15*h.discipline+.1*limit(100-history*20)+.1*(50-(f.gymTrainingFatigue||0));
  return limit(1+(score-55)/110,.5,1.45)*activity;
 }
 function heal(f,to,activity=1){
  const m=profile(f),elapsed=days(to,m.last);if(!(elapsed>0))return;
  for(const [r,v] of Object.entries(m.regions)){
   if(!v[0]&&!v[1])continue;
   const speed=recovery(f,r,activity);
   v[0]=round(Math.max(0,v[0]-elapsed*speed*(v[4]||2)));
   let left=elapsed*speed*regions[part(r)][0]/30;
   while(left>0&&v[1]>0){
    const i=tier(v[1]),rate=[4,3.5,3,2.5,2,1.5][i],floor=[0,10,25,40,60,80][i];
    const needed=(v[1]-floor)/rate;
    if(left>=needed){v[1]=floor;left-=needed}else{v[1]=round(v[1]-rate*left);break}
   }
  }
  m.last=to;
 }
 function impact(f,r,raw,rng,incident=null,shock=0){
  const m=profile(f),t=m.traits,v=region(m,r),p=part(r);
  const prior=m.records.filter(x=>x.region===r&&x!==incident);
  const repeat=prior.length>0,ko=p==='head'&&m.knockouts.length>=2;
  const resistance=p==='face'?t.cutResistance-permanentPenalty(v[2]):p==='body'?f.attributes.body:p==='leg'?f.attributes.legs:['knee','elbow','ankle','wrist'].includes(p)?t.jointDurability:t.durability;
  const n=limit(raw*(1+(55-resistance)/300+v[2]/350));
  const i=wearTier(n),j=incident?.severity||0;
  const risk=(1+v[1]/200)*(repeat?1.25:1)*(prior.some(x=>x.operation)?1.15:1)*(v[0]>15?1.3:1)*(ko?1.5:1)*(1+(50-t.durability)/200);
  const roll=rng(),hit=roll<[0,.02,.1,.25,.5,.8][i]*risk,injured=roll<[0,.05,.2,.5,.85,1][j]*risk;
  const gain=Math.max(hit?pick(rng,[0,1,1,2,4,6][i],[0,1,3,5,9,14][i]):0,injured?pick(rng,[0,1,2,5,10,20][j],[0,3,6,12,25,40][j]):0);
  const old=tier(v[1]);
  v[1]=limit(v[1]+gain+shock);
  const surgeryRisk=incident?.operation?.outcome==='Unsuccessful'?1.75:1;
  const conversion=surgeryRisk*[0,.02,.05,.12,.25,.45][old]*(repeat?1.25:1)*(prior.filter(x=>x.operation).length>1?1.3:1)*(ko?1.75:1)*(v[2]>=1?1.15:1)*(1+(50-t.longevity)/200);
  const transfer=(n>=41||j>=3||shock)&&rng()<conversion?Math.min(v[1],pick(rng,[0,1,1,1,2,3][old],[0,1,2,3,5,8][old])):0;
  const wear=raw?([0,.02,.1,.3,.6,1][i]+rng()*[.02,.08,.2,.3,.4,.5][i])*(1+(100-t.durability-t.longevity)/350+((f.age||30)-30)/140):0;
  v[1]=round(v[1]-transfer);
  v[2]=round(limit(v[2]+Math.max(transfer,wear,j===5?pick(rng,3,10):0)));
  if(incident)incident.lasting=transfer>0||j===5;
  v[0]=round(limit(v[0]+n));const k=tier(v[0]);
  v[4]=round(v[0]/pick(rng,[1,3,7,14,21,35][k],[3,7,14,21,35,56][k]));
 }
 // Ranges in days. Each entry carries its own severity and surgical indication.
 const catalogue={};
 function define(p,name,ranges,base=1,op=0){
  for(const [i,[lo,hi]] of ranges.entries()){
   const type=name+(ranges.length>1?' · Grade '+(i+1):'');
   catalogue[type]={type,p,lo,hi,severity:Math.min(5,base+i),op:i===ranges.length-1?op:0};
  }
 }
 define('hand','Hand contusion',[[4,12]]);define('shoulder','Shoulder contusion',[[5,12]]);
 define('leg','Hamstring strain',[[7,28],[14,42],[45,120]],1,2);
 define('leg','Calf strain',[[7,28],[14,42],[35,75]]);
 define('hip','Groin strain',[[7,21],[14,35],[60,105]],1,1);
 define('knee','MCL sprain',[[7,21],[21,42],[42,84]],1,1);
 define('knee','ACL injury',[[21,56],[90,180],[270,540]],2,3);
 define('ankle','Ankle sprain',[[5,14],[14,28],[28,70]],1,1);
 define('shoulder','Rotator cuff tear',[[14,42],[42,120],[150,300]],2,2);
 define('face','Facial cut',[[3,7],[7,14],[14,28],[28,56],[56,120]],1,3);
 for(const [p,name,lo,hi,s,op] of [
  ['head','Concussion',30,90,3],['head','Severe concussion',90,180,4],['head','Brain haemorrhage',365,600,5,4],
  ['face','Black eye',5,14,1],['face','Broken nose',42,90,2,1],['face','Orbital fracture',90,150,4,2],['face','Jaw fracture',90,180,4,3],['face','Detached retina',180,365,5,4],
  ['wrist','Wrist sprain',14,42,2],['wrist','Wrist fracture',90,180,3,2],['hand','Finger fracture',28,56,2],['hand','Metacarpal fracture',84,140,3,1],
  ['shoulder','Dislocation',60,120,3,1],['elbow','Elbow dislocation',60,120,3,1],['arm','Biceps tear',120,240,4,3],
  ['arm','Forearm fracture',90,180,3,2],['shoulder','Clavicle fracture',84,150,3,2],
  ['body','Bruised ribs',14,28,1],['body','Rib fracture',42,84,3],['body','Intercostal strain',21,56,2],
  ['body','Abdominal strain',14,42,2],['body','Back strain',14,42,2],['body','Herniated disc',90,270,4,2],['body','Punctured lung',90,180,4,4],
  ['leg','Thigh contusion',7,28,1],['ankle','Broken toe',28,56,2],['ankle','Foot fracture',60,120,3,1],
  ['leg','Shin fracture',120,365,4,2],['leg','Complete tibial fracture',180,540,5,3],['knee','Meniscus tear',60,180,3,2],
  ['ankle','Achilles rupture',270,365,4,2],['leg','Hamstring tendon avulsion',150,240,4,3]
 ])define(p,name,[[lo,hi]],s,op);
 const levels=['','Minor','Moderate','Significant','Severe','Critical'];
 function notice(f,subject,body){
  if(f.promotion===state.player)sendInboxMessage({sender:'Medical team',type:'Medical',subject:f.name+' · '+subject,body,fighterId:f.id});
 }
 function operation(x,date,rng){
  const risk=limit(.04+x.severity*.025+(x.recurrences||0)*.02,0,.32),roll=rng();
  const outcome=roll<risk*.03?'Career-ending':roll<risk*.16?'Unsuccessful':roll<risk*.38?'Major complications':roll<risk?'Minor complications':roll>.87?'Excellent':'Successful';
  const procedure=/fracture|Broken/.test(x.type)?'Fracture fixation':/ACL/.test(x.type)?'Ligament reconstruction':/haemorrhage/.test(x.type)?'Emergency neurosurgery':/retina/.test(x.type)?'Retinal repair':'Surgical repair';
  x.operation={date,procedure,outcome};
  (x.operations??=[]).push(x.operation);
  return outcome;
 }
 function diagnose(f,type,r,date,source,rng,history=false,cause='Fight impact'){
  const spec=catalogue[type],m=profile(f),h=health(f),prior=m.records.filter(x=>x.region===r);
  const x={type,region:r,date,source,cause,severity:spec.severity,recurrences:prior.filter(y=>y.type.split(' ·')[0]===type.split(' ·')[0]).length,failed:0,checks:[],surgery:['Not required','Optional','Recommended','Required','Emergency'][spec.op]};
  if(/fracture|Broken/.test(type)){
   x.fracture=[spec.op>=3?'Displaced':rng()<.3?'Stress':'Non-displaced'];
   if(x.severity>=4&&rng()<.25)x.fracture.push('Comminuted');
   if(x.severity===5&&rng()<.15)x.fracture.push('Open');
   if(x.fracture.length>1){x.surgery='Required';x.severity=Math.max(4,x.severity)}
  }
  const score=.35*h.recovery+.2*limit(100-prior.length*18)+.15*h.medical+.15*h.age+.1*h.discipline+.05*(100-(m.regions[r]?.[2]||0));
  let duration=Math.round(spec.lo+(spec.hi-spec.lo)*limit(.55*rng()+.45*(1-score/100)+.06*x.recurrences,0,1));
  x.original=addDays(date,duration);
  const choice=(spec.op===2?.74:.29)+(h.discipline-50)/350-((f.age||30)-30)/160+prior.length*.04-(f.hiddenPersonalityFactors?.riskTolerance??50)/500-(f.salary>100000?-.05:.04);
  if(spec.op>=3||x.surgery==='Required'||spec.op>0&&rng()<choice){
   const outcome=operation(x,date,rng);
   if(outcome==='Excellent')duration=Math.max(spec.lo,Math.round(duration*.88));
   if(outcome==='Minor complications')duration+=14;
   if(outcome==='Major complications')duration+=60;
   if(outcome==='Unsuccessful'){duration+=90;x.revision=addDays(date,60)}
   if(outcome==='Career-ending'){if(history)x.operation.outcome='Major complications';else x.retirementReview=true;duration+=120}
  }
  x.clearance=x.severity>=3||!!x.operation;
  x.until=addDays(date,duration);
  x.light=addDays(date,Math.ceil(duration*.32));x.contact=addDays(date,Math.ceil(duration*.84));
  if(part(r)==='head')x.contact=x.until;
  m.records.push(x);
  if(!history&&source!=='Gym')notice(f,'Injury report',type+' · '+r+' · '+source+'. '+(x.operation?x.operation.procedure+' — '+x.operation.outcome+'. ':'')+(x.clearance?'Clearance review ':'Estimated recovery ')+x.until+'.');
  return x;
 }
 function choose(f,r,n,rng,force=false){
  const m=profile(f),p=part(r),t=m.traits;
  const resistance=p==='face'?t.cutResistance-permanentPenalty(region(m,r)[2]):['knee','shoulder','elbow','ankle','hip','wrist'].includes(p)?t.jointDurability:t.injuryResistance;
  const chance=(.004+n*n/24000)*(1+(50-resistance)/100+region(m,r)[2]/100);
  if(!force&&rng()>chance)return;
  const severity=limit(Math.floor((n+rng()*40)/30),1,5);
  const list=Object.values(catalogue).filter(x=>x.p===p&&x.severity<=severity&&(!/fracture|Broken/.test(x.type)||rng()>t.boneStrength/130)&&(x.severity<5||rng()<.025));
  return list.length?list[pick(rng,0,list.length-1)].type:null;
 }
 function block(f,date=state.date){
  const m=f?.med;if(!m)return '';
  if(m.retired)return 'Medically retired';
  const open=m.records.filter(x=>!x.actual);
  const pending=open.filter(x=>x.clearance).sort((a,b)=>b.until.localeCompare(a.until))[0];
  if(pending)return (pending.failed?'Medical clearance failed · Reassessment ':'Mandatory medical clearance required · Review ')+pending.until;
  const until=latest(m.suspension,...open.map(x=>x.until));
  if(until>date)return 'Medical Suspension until '+shortDate(until);
  return '';
 }
 function training(f,date){
  const m=f.med;if(!m)return 2;
  const active=m.records.filter(x=>!x.actual);
  if(m.retired||m.rest>date||active.some(x=>x.light>date))return 0;
  if(m.contact>date||active.some(x=>x.contact>date||x.clearance&&x.failed))return 1;
  return 2;
 }
 function review(f,x,date,rng,history=false){
  if(x.actual)return;
  if(x.revision&&date>=x.revision){
   delete x.revision;
   const result=operation(x,date,rng);
   if(result==='Unsuccessful'){x.revision=addDays(date,60);x.until=addDays(x.until,90)}
   if(result==='Career-ending'&&!history)x.retirementReview=true;
   if(!history)notice(f,'Revision surgery',x.type+' · '+result+'. Review '+x.until);
  }
  if(date<x.until||x.revision)return;
  if(!x.clearance){x.actual=date;return}
  const h=health(f),progress=limit(95-x.severity*4+x.failed*6-(x.operation?.outcome.includes('complications')?15:0));
  const chance=.35*progress+.2*(110-12*x.severity)+.15*h.recovery+.1*limit(100-x.recurrences*20)+.1*h.medical+.05*h.age+.05*h.discipline;
  const pass=history||(!x.retirementReview&&rng()<limit((chance+10+x.failed*5)/100,.35,.98));
  x.checks.push({date,pass});
  if(pass){
   x.actual=date;
   if(!history)notice(f,'Medical clearance passed',x.type+' · '+x.region+'. '+(block(f)||'Cleared by the medical team.'));
   return;
  }
  x.failed++;
  if(x.retirementReview||x.failed>=4&&x.severity>=4&&rng()<.25){
   f.med.retired=date;x.actual=date;x.retired=true;
   retire(f,x.type+' · Specialist assessment has ruled out a return to competition.');
   return;
  }
  const [lo,hi]=x.operation&&x.severity>=4?[30,90]:x.severity>=5?[30,60]:x.severity===4?[14,30]:[7,14];
  x.until=addDays(date,pick(rng,lo,hi));x.contact=x.until;
  if(x.failed===2){x.specialist=date;if(x.surgery!=='Not required'&&!x.operation){x.revision=addDays(date,1);x.until=addDays(x.until,60)}}
  notice(f,'Medical clearance failed',x.type+' · Matchmaking blocked. Next assessment '+x.until+'.');
 }
 function assess(f,damage,method,lost,actions,source,date,rng,history=false,maxDays=Infinity){
  const m=profile(f),hits={},bump=(r,n)=>hits[r]=(hits[r]||0)+n;
  let kd=0;
  for(const a of actions||[]){
   if(a.target!==f.id)continue;
   if(a.type==='knockdown'){kd++;bump('head',10)}
   if(a.phase==='submission'&&a.outcome==='threat')bump(paired(rng()<.5?'elbow':'shoulder',rng),6);
   if(a.type==='takedown'&&a.outcome==='success')bump('body',3);
   if(a.outcome!=='landed')continue;
   const p=a.type==='low kick'?'leg':/body|knee/.test(a.type)?'body':'head';
   bump(paired(p,rng),a.impactPoints||4);
   if(p==='head')bump('face',a.type==='jab'?3:2);
  }
  if(!Object.keys(hits).length){
   bump('head',damage*.78);bump('face',damage*.49);bump('body',damage*.44);bump(paired('leg',rng),damage*.38);
  }
  const stoppage=lost&&/KO|knockout/i.test(method),ko=stoppage&&!/TKO/i.test(method);
  if(stoppage){
   hits.head=Math.max(hits.head||0,ko?75:50);
   m.knockouts=m.knockouts.filter(d=>days(date,d)<=365);m.knockouts.push(date);
  }
  if(lost&&/sub/i.test(method))bump(paired(rng()<.5?'knee':'elbow',rng),pick(rng,8,48));
  const own=(actions||[]).filter(x=>x.actor===f.id&&x.outcome==='landed').length;
  if(own)bump(paired('hand',rng),own*.9);
  const injuries=[];
  for(const [r,n] of Object.entries(hits)){
   const raw=limit(n),shock=r==='head'?(ko?raw>=90?pick(rng,4,8):pick(rng,2,6):stoppage?pick(rng,1,4):kd>1?pick(rng,1,3):kd?pick(rng,0,1):0):0;
   let type=choose(f,r,raw,rng);
   if(r==='head'&&stoppage&&(!type||type==='Concussion'))type=ko&&raw>=90?'Severe concussion':'Concussion';
   let x;
   if(type&&catalogue[type].hi<=maxDays){
    x=diagnose(f,type,r,date,source,rng,history,method);
    injuries.push(x);
   }
   impact(f,r,raw,rng,x,shock);
  }
  const i=tier(damage);
  const duration=Math.min(maxDays,Math.max(pick(rng,[0,7,14,30,60,90][i],[7,14,30,60,90,180][i]),ko?damage>=90?90:60:stoppage?30:0)+(stoppage&&m.knockouts.length>1?30:0));
  m.suspension=latest(m.suspension,addDays(date,duration));
  m.rest=latest(m.rest,addDays(date,Math.ceil(duration*.22)));
  m.contact=latest(m.contact,addDays(date,Math.ceil(duration*(stoppage?1:.72))));
  if(damage>60&&!injuries.some(x=>x.clearance&&x.until>=m.suspension)){
   m.records.push({type:'Post-fight medical review',region:Object.keys(hits).sort((a,b)=>hits[b]-hits[a])[0],date,source,cause:method,severity:i===4?3:4,until:m.suspension,original:m.suspension,light:m.rest,contact:m.contact,clearance:true,checks:[],failed:0,recurrences:0,surgery:'Not required'});
  }
  m.intervals??=[];m.intervals.push([date,m.suspension]);
  if(!history){
   notice(f,'Post-fight restrictions',source+' · '+(block(f)||'No medical hold')+'. Review Injury History for training dates.');
  }
  return hits;
 }
 function afterFight(f,o,damage,method,lost,actions,e,b){
  const m=profile(f),key=state.date+'|'+e.id+'|'+o.id;
  if(m.lastBout===key)return;
  m.lastBout=key;
  assess(f,damage,method,lost,actions,e.name,state.date,random(key+'|'+f.id));
  m.slots=[...(m.slots||[]).slice(-5),[b.slot,e.type,!!b.title,e.promotion||f.promotion]];
  m.faced??={};m.faced[o.id]=[...(m.faced[o.id]||[]).slice(-4),[state.date,o.gymId,o.skill,o.fightingStyle,o.division]];
  f.lastDamage=damage;f.lastDamageDate=state.date;
 }
 function trainingInjury(f,location,severe,source){
  const rng=random('camp|'+state.date+f.id),p=location==='rib'?'body':location;
  const r=paired(p||['leg','knee','hand','shoulder','body'][pick(rng,0,4)],rng);
  const list=Object.values(catalogue).filter(x=>x.p===part(r)&&(severe?x.severity>=2&&x.severity<=4:x.severity===1));
  const type=list.length?list[pick(rng,0,list.length-1)].type:'Calf strain · Grade 1';
  const actual=part(r)===catalogue[type].p?r:paired(catalogue[type].p,rng);
  const x=diagnose(f,type,actual,state.date,source,rng,false,'Training');
  impact(f,actual,severe?60:15,rng,x);
  return x;
 }
 function tick(){
  init();
  const groups=new Map();
  for(const f of state.fighters){
   const m=f.med;if(m.processed===state.date||f.status==='Retired')continue;
   m.processed=state.date;
   const rng=random('care|'+state.date+'|'+f.id);
   m.knockouts=m.knockouts.filter(d=>days(state.date,d)<=365);
   for(const x of m.records)review(f,x,state.date,rng);
   const s=f.gymSessions?.at(-1),active=s?.date===state.date;
   const rehab=m.records.some(x=>!x.actual);
   heal(f,state.date,rehab?1.25:!active?1.1:s.nonContact?1:f.gymTrainingFatigue>22?.4:gymBookingDays(f)<42?.65:.85);
   if(active&&!s.nonContact&&training(f,state.date)===2){
    const key=s.gymId+'|'+f.gender+'|'+f.division,partner=groups.get(key);
    if(!partner)groups.set(key,f);
    else{
     groups.delete(key);
     for(const [a,b] of [[f,partner],[partner,f]]){
      const c=a.med.contacts[b.id]??={count:0};
      c.date=state.date;c.gym=s.gymId;
      if(rng()<.24){
       c.count++;c.last=state.date;c.skill=b.skill;c.style=b.fightingStyle;c.division=b.division;
       const v=region(a.med,'head');v[2]=round(limit(v[2]+(a.gymTrainingFatigue>20?.007:.001)));
      }
     }
    }
   }
  }
 }
 // Archive opponents have no roster or ranking presence. Both perspectives
 // resolve the same contest rather than rolling two independent results.
 function archive(f,end){
  const m=f.med,rng=random('past|'+f.id+f.name),played=f.potentialHistory||[];
  const count=(k,won,am)=>Math.max(0,(+f[k]||0)-played.filter(x=>x.won===won&&(f.status==='Amateur')===am).length);
  const a=count('amateurWins',true,true),b=count('amateurLosses',false,true);
  const outcomes=(w,l,d=0,n=0)=>{
   const list=[...Array(w).fill('Win'),...Array(l).fill('Loss'),...Array(d).fill('Draw'),...Array(n).fill('NC')];
   for(let i=list.length-1;i>0;i--){let j=pick(rng,0,i);[list[i],list[j]]=[list[j],list[i]]}
   return list;
  };
  const list=[...outcomes(a,b),...outcomes(count('wins',true,false),count('losses',false,false),+f.draws||0,+f.noContests||0)];
  if(!list.length)return;
  const span=Math.min(Math.max(1,(f.age-(a+b?16:18)+.85)*365|0),Math.max(180,list.length*pick(rng,85,155))),gap=Math.max(1,Math.floor(span/list.length));
  let date=addDays(end,-span);
  m.last=date;m.archive=[];
  const first=['Ari','Levi','Cruz','Alex','Ren','Devon','Mika','Sam','Fran','Nico','Eli','Drew','Kit','Ty','Kai','Rory','Morgan','Max'];
  const last=['Bell','Quinn','Petrov','Costa','Silva','Nolan','Archer','Tan','Diaz','Khan','Kim','Bauer','Davis','Ali','Evans','Lewis','Taylor','Reid','Baker','Ward','Novak','Stone','Hunt','Scott'];
  for(let i=0;i<list.length;i++){
   const amateur=i<a+b,result=list[i],lost=result==='Loss',id='archive-'+f.id+'-'+i;
   const age=f.age-Math.floor(days(end,date)/365.25),ability=limit(f.skill-(list.length-i)*.75,25,99);
   const strength=limit(Math.round(ability+pick(rng,-12,12)+(lost?4:-4)),20,99);
   const striking=/box|kick|strik|muay/i.test(f.fightingStyle);
   const method=result==='NC'?'No contest':result==='Draw'||rng()<.46?'Decision':rng()<(striking?.75:.5)?(rng()<.75?'TKO':'KO'):'Submission';
   const roundNo=method==='Decision'?3:pick(rng,1,3);
   const secs=method==='Decision'?300:pick(rng,4,299),strikes=pick(rng,4,30)*roundNo,absorbed=pick(rng,3,24)*roundNo;
   const damage=limit(Math.round(absorbed*.72+strength/10+(lost&&/KO/.test(method)?32:0)));
   const event=(amateur?'Amateur Open':f.promotion+' Regional Series')+' '+date.slice(0,4)+' · '+(i+1);
   const record=list.slice(amateur?0:a+b,i).reduce((v,x)=>{v[['Win','Loss','Draw','NC'].indexOf(x)]++;return v},[0,0,0,0]).join('–');
   heal(f,date);
   for(const x of m.records)review(f,x,date,rng,true);
   const regionDamage=assess(f,damage,method,lost,[],event,date,rng,true,gap-1);
   const idx=(Math.abs((Number(f.id)||1)-1)*19+i)%(first.length*last.length);
   const entrant={id,name:first[idx%first.length]+' '+last[Math.floor(idx/first.length)],age:pick(rng,18,36),skill:strength,record:pick(rng,0,Math.min(12,i+3))+'–'+pick(rng,0,Math.min(7,i+1))};
   const row={date,event,record,venue:(f.nationality||'Local')+' · Regional arena',promotion:amateur?'Amateur circuit':f.promotion,division:f.division,title:!amateur&&i>=6&&ability>65&&rng()<.14,amateur,age,ability:Math.round(ability),entrant,result,method,round:roundNo,time:Math.floor(secs/60)+':'+String(secs%60).padStart(2,'0'),strikes,absorbed,td:pick(rng,0,4),opponentTD:pick(rng,0,4),stars:pick(rng,2,10)/2,regionDamage,suspension:m.suspension};
   m.archive.push(row);date=addDays(date,gap);
  }
  heal(f,end);
  for(const x of m.records)review(f,x,end,rng,true);
 }
 function init(){
  if(!state?.fighters)return;
  for(const f of state.fighters){
   if(f.med?.seeded)continue;
   const m=profile(f),past=f.potentialHistory||[],end=[state.date,'2026-01-05',...past.map(x=>x.date).filter(Boolean)].sort()[0];
   if(!f.realFighter&&!f.fightHistory?.length&&(f.generated||state.rosterSource!=='Imported'&&names.includes(f.name)))archive(f,end);
   else{
    // Estimate only the hidden baseline. Never fabricate a real athlete's diagnoses.
    const pro=(+f.wins||0)+(+f.losses||0)+(+f.draws||0),known=f.fightHistory||[];
    const stops=known.filter(x=>/loss/i.test(x.result)&&/KO/i.test(x.method)).length;
    const absorbed=known.reduce((n,x)=>n+(+x.absorbed||0),0);
    const minutes=known.reduce((n,x)=>n+(+x.round||0)*5,0);
    const wear=Math.max(0,pro-past.length)+.45*((f.amateurWins||0)+(f.amateurLosses||0));
    const defense=(100-f.attributes.headMovement)/50,t=ensureFighterTendencies(f);
    const base=.25*(absorbed||wear*24)/24+.2*(stops||f.losses*.28)*6+.15*wear+.15*(f.injuryHistory?.length??wear*.12)*8+.1*(minutes||wear*10)/10+.05*Math.max(0,f.age-18)+.05*defense*wear;
    for(const [p,factor] of Object.entries({head:.27,face:.17,body:.13,hand:.11,leg:.12,knee:.08,shoulder:.07,arm:.05,ankle:.04})){
     for(const r of ['head','face','body'].includes(p)?[p]:['left '+p,'right '+p]){
      const v=region(m,r);v[2]=round(limit(base*factor*(.65+(t.pressure||50)/150)*(1.25-m.traits.durability/200)));
     }
    }
   }
   if(!m.archive)for(const v of Object.values(m.regions))v[3]=v[2];
   if(f.trainingInjury?.until>state.date&&!f.trainingInjury.managed&&!fighterHasBooking(f)){
    const injury=f.trainingInjury;
    m.records.push({type:'Earlier training injury',region:injury.type||'Unknown',source:'Saved career',date:injury.since||state.date,severity:injury.severity==='Serious'?3:1,
     original:injury.until,until:injury.until,light:injury.until,contact:injury.until,clearance:injury.severity==='Serious',failed:0,checks:[],recurrences:0});
   }
   for(const x of past.filter(x=>x.date&&Number.isFinite(x.damage)).sort((a,b)=>a.date.localeCompare(b.date))){
    heal(f,x.date);impact(f,'head',x.damage*.75,random(x.date+f.name));
   }
   heal(f,state.date);m.seeded=true;
  }
 }
 function familiarity(f,o){
  if(!o)return 0;
  const m=profile(f),fights=m.faced?.[o.id]||[],contact=m.contacts[o.id];
  function bonus(value,count,date,gym,skill,style,division){
   const retention=[1,.9,.75,.5,.3,.15,.05][band(days(state.date,date),[91,183,365,730,1095,1825])];
   return value*[1,1.2,1.4,1.6,1.75][limit(count-1,0,4)]*retention*(gym&&gym!==o.gymId?.75:1)*(Math.abs(skill-o.skill)>6?.7:1)*(style&&style!==o.fightingStyle?.6:1)*(division&&division!==o.division?.7:1);
  }
  let n=fights.length?bonus(20,fights.length,...fights.at(-1)):0;
  if(!n){
   const known=[...(f.fightHistory||[]),...(f.potentialHistory||[])].filter(x=>x.date&&(x.opponentId===o.id||x.opponent===o.name)).sort((a,b)=>a.date.localeCompare(b.date));
   if(known.length)n=bonus(known.at(-1).amateur?12:20,known.length,known.at(-1).date);
  }
  if(contact)n+=bonus(contact.count>=6?18:contact.count?10:5,1+band(contact.count,[2,5,10,20]),contact.last||contact.date,contact.gym,contact.skill,contact.style,contact.division);
  return Math.min(30,n);
 }
 function readiness(f,camp){
  const m=profile(f),h=health(f),sessions=f.gymSessions||[];
  const recent=sessions.filter(x=>days(state.date,x.date)<=7).length;
  const damage=Math.max(...Object.values(m.regions).map(v=>v[0]+.35*v[1]),f.lastDamageDate?(f.lastDamage||0)*limit(1-days(state.date,f.lastDamageDate)/90,0,1):0);
  const activity=sessions.length?limit(recent*20):50;
  return .25*campFitness(f,camp)+.25*limit(100-damage)+.15*limit(100-3*(f.gymTrainingFatigue||0))+.1*activity+
   .1*(m.records.some(x=>!x.actual)||incidentMedical(f)?25:100)+.05*h.recovery+.05*limit(sessions.length*8)+.05*h.age;
 }
 function rank(f){
  const title=holderLabel(f);if(title)return title==='Champion'?0:.5;
  const n=negotiationRank(f,f.division);return n<0||n>=15?16:n+1;
 }
 function assessment(f,o,terms){
  const a=effective(f),b=effective(o),t=ensureFighterTendencies(o),p=ensureFighterPersonality(f),m=profile(f);
  const own=rank(f),other=rank(o),gap=own-other,notice=days(terms.date,state.date);
  const prior=familiarity(f,o),gym=gymById(f.gymId),fights=(f.wins||0)+(f.losses||0),tape=(o.wins||0)+(o.losses||0);
  const match=[
   [18,a.takedownDefense-b.takedowns,t.takedownDrive],[18,a.blocking-b.accuracy,t.volume],
   [12,a.groundEscapes-b.groundControl,t.groundAndPound],[12,a.submissionDefense-b.submissions,t.submissionHunting],
   [10,a.rangeManagement-b.rangeManagement,t.kicking],[10,a.stamina-b.pace,t.pressure],
   [8,a.chin-b.punchPower,t.finishingInstinct],[5,a.clinchControl-b.clinchStriking,t.clinchPreference],
   [4,f.stance&&o.stance&&f.stance!==o.stance?-6:0,50],[3,a.adaptability-b.adaptability,50]];
  let total=0,delta=0;
  for(const [base,d,freq] of match){const weight=base*(.35+(freq??50)/70);total+=weight;delta+=weight*d}
  const style=limit(delta/total*2,-50,50);
  const accuracy=limit(((gym?.ratings.tactical||3)*4+.2*a.fightIQ+.15*limit(tape*8)+.1*limit(fights*5)+
   (f.fightingStyle===o.fightingStyle?10:4)+.1*limit(notice*4)+(o.gymId===f.gymId?5:1))/.9+prior+(p.professionalism-50)*.08);
  const error=[30,22,15,10,6,3][band(accuracy,[25,40,55,70,85])];
  const bias=(50-p.confidence)/65*(1.35-a.composure/130)*(1+rivalryIntensity(f,o)/150);
  const noise=limit(random([f.id,o.id,terms.date].join('/'))()*2-1+bias,-1,1)*error;
  const form=x=>limit(50+((x.winStreak||0)-(x.lossStreak||0))*10);
  const recent=(o.potentialHistory||[]).slice(-5);
  const performance=recent.length?100*recent.filter(x=>x.won).length/recent.length:100*(o.wins||0)/Math.max(tape,1);
  const quality=recent.length?recent.reduce((n,x)=>n+(x.opponentSkill||55),0)/recent.length:o.skill;
  const priorWin=(f.potentialHistory||[]).filter(x=>x.opponent===o.name).at(-1);
  const perceived=limit(.15*(100-other*4)+.15*performance+.15*o.skill+.15*(50-style)+.1*quality+.1*form(o)+
   .07*t.finishingInstinct+.05*(b.stamina+b.punchPower)/2+.05*limit(tape*5)+.03*(priorWin?priorWin.won?25:75:50)+noise);
  const recentSlots=m.slots||[],value=slot=>[100,80,60,35,15][EVENT_SLOT_ORDER.indexOf(slot)]??50;
  const exposure=(slot,type)=>value(slot)+(/pay|ppv/i.test(type||'')?12:0);
  const usual=recentSlots.reduce((n,[s,type,title])=>.35*n+.65*(exposure(s,type)+(title?5:0)),.55*f.popularity+.45*(100-5*own));
  const e=terms.event,prestige=eventOfferPrestige(f,o,terms)??50;
  const step=exposure(terms.slot,e?.type)-usual;
  const debut=!recentSlots.some(x=>x[3]===f.promotion)&&state.contracts.some(c=>c.id===f.id&&c.origin&&c.origin!=='Existing roster');
  const prospect=debut&&f.popularity<60&&fights<16&&f.age<31;
  const promised=promiseLedger().filter(x=>x.status==='Active'&&String(x.fighterId)===String(f.id));
  const contender=promised.some(x=>x.kind==='title');
  const held=e?.acceptedHold?.fighterId===f.id&&e.acceptedHold.replacement;
  const opportunityLoss=held&&!contender?limit(24-own*.5+(f.age>34?5:0)-(f.popularity>85?12:0)-(promotionTrust(f)-50)/10):0;
  const career=limit(48+step*.43+gap*2+(own===16&&other<16?9:0)+(prestige-50)*.25+(terms.title?25:contender?-25:0)+
    (prospect?17:debut&&f.popularity>85?-9:0)+opportunityLoss+(e?.city&&e.city===f.homeCity?10:e?.country===f.nationality?5:0)+
    rivalryIntensity(f,o)*.08+(promised.some(x=>x.kind==='ranked')&&other<16?12:0)+(priorWin&&!priorWin.won?5:0)+
    (f.age>34&&terms.title?8:0)+(o.popularity-50)*.18+(state.contracts.some(c=>c.id===f.id&&c.fights===1)?5:0));
  const mult=Math.max(terms.title&&own!==0?(terms.titleType==='interim'?1.35:1.5):1,terms.eliminator?1.25:1,
   gap>=7||prospect?1.2:1,o.popularity>=90?1.15:1,terms.slot==='Main Event'&&step>10?1.1:1);
  const camp=e?.camps?.[f.id],fitness=readiness(f,camp),traits=f.hiddenPersonalityFactors;
  const prep=limit((notice+(camp?.active?14:0))*100/campProfile(f).preferred);
  const cut=divisionSteps(f).indexOf(terms.weightClass)<divisionSteps(f).indexOf(f.division);
  const weight=limit(45+notice*2+((traits.discipline||50)-50)*.4-(cut?35:0)+(fitness-65)*.35);
  const purse=limit(40+60*(terms.purse||0)/Math.max(1000,state.contracts.find(c=>c.id===f.id)?.show||10000));
  const travel=gym?.country&&e?.country&&gym.country!==e.country;
  const chance=.18*fitness+.15*prep+.15*weight+.12*purse+.1*limit(50+f.skill-perceived)+.1*career+
   .1*(p.confidence+traits.riskTolerance+p.ambition+p.adaptability)/4+.05*limit(100-(f.lastDamageDate&&days(state.date,f.lastDamageDate)<60?f.lastDamage:0))+
   .03*(travel?limit(notice*8):100)+.02*promotionTrust(f);
  return {chance:limit((chance-12-.015*style)*mult+limit(style*.1,-5,5),2,98)/100,perceived,career,accuracy,prior,style,fitness,mult};
 }
 function report(f){
  const m=profile(f),list=m.records.slice().reverse(),open=list.filter(x=>!x.actual);
  const facts=rows=>'<div class="roster-bio-facts">'+rows.map(([k,v])=>'<div class="roster-bio-fact"><span class="muted">'+esc(k)+'</span><strong>'+esc(String(v||'—'))+'</strong></div>').join('')+'</div>';
  const intervals=[...(m.intervals||[]),...list.map(x=>[x.date,x.actual||x.until])].sort((a,b)=>a[0].localeCompare(b[0]));
  let end='',missed=0;
  for(const [from,to] of intervals){const stop=to>state.date?state.date:to;missed+=Math.max(0,days(stop,latest(end,from)));end=latest(end,stop)}
  const row=x=>'<details class="feed"><summary style="cursor:pointer"><b>'+esc(x.type)+'</b> · '+esc(x.region)+' · '+esc(x.date)+' · '+(x.retired?'Retired':x.actual?'Recovered':x.failed?'Reassessment':x.operation?'Rehabilitation':'Recovering')+'</summary>'+
   facts([['Severity',levels[x.severity]],['Source',x.source],['Cause',x.cause],['Fracture',x.fracture?.join(', ')],['Original estimate',x.original],['Latest estimate',x.until],['Non-contact training',x.light],['Full training review',x.contact],['Medical clearance',x.clearance?(x.actual?x.retired?'Denied':'Passed':'Required'):'Not required'],['Next review',!x.actual&&x.clearance?x.until:'—'],['Recovery date',!x.retired&&x.actual],['Days unavailable',String(days(x.actual||state.date,x.date))],['Previous occurrences',String(x.recurrences)],['Recurrence risk',x.recurrences||x.severity>=4?'High':x.severity>=2?'Moderate':'Low'],['Lasting effects',x.lasting?'Recorded':x.severity>=4?'Possible':'Low risk'],['Surgery',x.surgery],['Failed checks',String(x.failed)],['Specialist review',x.specialist]])+
   [...(x.operations||[]).map(o=>o.date+' · '+o.procedure+' · '+o.outcome),...x.checks.map(c=>c.date+' · '+(c.pass?'Cleared':'Failed reassessment'))].map(s=>'<p>'+esc(s)+'</p>').join('')+'</details>';
  const status=block(f)|| (f.unavailableUntil>state.date?'Unavailable until '+f.unavailableUntil:'No current medical hold');
  return '<h3>Injury History</h3><p class="notice">'+esc(status)+'</p>'+facts([['Injuries',String(list.filter(x=>x.type!=='Post-fight medical review').length)],['Days unavailable',String(missed)],['Surgeries',String(list.reduce((n,x)=>n+(x.operations?.length||0),0))],['Recurrences',String(list.filter(x=>x.recurrences).length)],['Training',['Rest','Non-contact only','Full training'][training(f,state.date)]],['Light training',latest(m.rest,...open.map(x=>x.light))],['Contact review',latest(m.contact,...open.map(x=>x.contact))],['Competition review',latest(m.suspension,...open.map(x=>x.until))]])+'<h4>Active cases</h4>'+(open.map(row).join('')||'<p class="muted">No active injuries</p>')+'<h4>Past cases</h4>'+(list.filter(x=>x.actual).map(row).join('')||'<p class="muted">No previous cases recorded</p>');
 }
 function archiveHTML(f){
  const list=f.med?.archive||[];
  if(!list.length)return '';
  return '<h3>Generated career history</h3>'+list.slice().reverse().map(x=>{
   const o=x.entrant,reverse=x.result==='Win'?'Loss':x.result==='Loss'?'Win':x.result;
   return '<details class="feed"><summary style="cursor:pointer">'+esc(x.date+' · '+x.result+' vs '+o.name+' · '+x.method+' · R'+x.round+' '+x.time)+'</summary><p>'+esc([x.event,x.venue,x.division,x.amateur?'Amateur':'Professional',x.title?'Championship':'Non-title'].join(' · '))+'</p><p>'+esc(f.name+' (age '+x.age+', '+x.record+') vs '+o.name+' (age '+o.age+', '+o.record+')')+'</p><p>Strikes '+x.strikes+' – '+x.absorbed+' · Takedowns '+x.td+' – '+x.opponentTD+' · '+x.stars+' ★</p><p>Suspended until '+esc(x.suspension)+' · '+esc(f.med.records.filter(r=>r.date===x.date).map(r=>r.type).join(', ')||'No injury recorded')+'</p><p>'+esc(o.name+' · '+reverse+' · '+x.method+' · '+x.date)+'</p></details>';
  }).join('');
 }
 return {wear,decline,init,profile,impact,heal,diagnose,review,block,training,trainingInjury,afterFight,tick,report,archiveHTML,effective,familiarity,assessment,readiness,random,catalogue};
})();

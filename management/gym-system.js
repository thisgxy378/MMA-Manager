// MMA Manager: persistent gym network and attendance-based development.
// All coaching ratings and added specialist facilities are simulation estimates.
const GYM_GROUPS=[
 {label:'Martial arts',weight:.55,items:[['boxing','Boxing'],['kickboxing','Kickboxing'],['muayThai','Muay Thai'],['wrestling','Wrestling'],['bjj','Brazilian Jiu-Jitsu'],['judo','Judo'],['mmaGrappling','MMA Grappling'],['mmaIntegration','MMA Integration']]},
 {label:'Coaching & preparation',weight:.30,items:[['tactical','Tactical Coaching'],['conditioning','Strength & Conditioning'],['technical','Technical Development'],['sparring','Sparring Partners'],['mental','Mental Preparation'],['weightManagement','Weight Management']]},
 {label:'Facilities & support',weight:.15,items:[['facilities','Training Facilities'],['sportsScience','Sports Science'],['medical','Medical Support'],['recovery','Recovery Facilities'],['nutrition','Nutrition']]}
];
const GYM_KEYS=GYM_GROUPS.flatMap(g=>g.items.map(x=>x[0]));
const GYM_GEO={
 att:['Coconut Creek',26.27,-80.18],ckb:['Auckland',-36.85,174.76],aka:['San Jose',37.34,-121.89],xtreme:['Las Vegas',36.17,-115.14],jackson:['Albuquerque',35.08,-106.65],killcliff:['Deerfield Beach',26.32,-80.10],teamalpha:['Sacramento',38.58,-121.49]
};
const GYM_SKILLS={
 boxing:['punchSpeed','punchPower','accuracy','headMovement','blocking'],
 kickboxing:['kickSpeed','kickPower','accuracy','footwork','rangeManagement'],
 muayThai:['clinchStriking','clinchControl','kickPower'],wrestling:['takedowns','takedownDefense','groundControl'],bjj:['submissions','submissionDefense','groundEscapes'],
 judo:['takedowns','clinchControl'],mmaGrappling:['groundControl','groundEscapes','clinchControl'],mmaIntegration:['fightIQ','adaptability','rangeManagement'],
 tactical:['fightIQ','rangeManagement'],conditioning:['stamina','endurance','pace'],technical:['accuracy','submissions','takedowns'],sparring:['footwork','blocking','composure'],mental:['composure','determination','discipline']
};
const GYM_SPECIALISTS=[
 ['fl-bjj','South Florida Grappling Academy','United States','Coral Springs',26.27,-80.27,'submission',[1.5,1,1,3.5,5,3.5,4.5,2.5,2.5,3,4.5,4.5,3,2.5,3.5,2.5,2.5,2.5,2.5]],
 ['fl-box','South Florida Boxing Club','United States','Pompano Beach',26.24,-80.12,'boxer',[5,2,1,0,0,0,0,1,3,4,4.5,4.5,3,2,3.5,2.5,2.5,2.5,2.5]],
 ['auck-bjj','Auckland Grappling Academy','New Zealand','Auckland',-36.89,174.82,'submission',[1,1,1,3.5,5,3,4.5,3,3,3.5,4.5,4,3,3,3.5,3,3,3,3]],
 ['vegas-box','Las Vegas Boxing Academy','United States','Las Vegas',36.14,-115.18,'boxer',[5,2,1,0,0,0,0,1,3,4,4.5,4.5,3,2,3.5,3,3,3,3]],
 ['bay-bjj','Bay Area Jiu-Jitsu Academy','United States','San Jose',37.38,-121.93,'submission',[1,1,1,4,5,3.5,4.5,3,3,3,4.5,4.5,3,3,3.5,3,3,3,3]],
 ['sac-box','Sacramento Boxing Club','United States','Sacramento',38.56,-121.44,'boxer',[5,2,1,0,0,0,0,1,3,4,4.5,4,3,2,3.5,2.5,2.5,2.5,2.5]],
 ['rio-bjj','Rio Grappling Academy','Brazil','Rio de Janeiro',-22.91,-43.17,'submission',[1.5,1,1,4,5,4,4.5,3.5,3,3.5,5,5,3.5,3,4,3,3,3,3]],
 ['chicago-mma','Chicago MMA Academy','United States','Chicago',41.88,-87.63,'balanced',[3.5,3.5,3,4,3.5,3,4,4,4,4,3.5,4,3.5,3.5,4,3,3.5,3,3.5]],
 ['chicago-bjj','Chicago Grappling Academy','United States','Chicago',41.94,-87.66,'submission',[1.5,1,1,3.5,5,3.5,4.5,2.5,2.5,3,4.5,4.5,3,2.5,3.5,2.5,2.5,2.5,2.5]],
 ['chicago-box','Chicago Boxing Club','United States','Chicago',41.81,-87.65,'boxer',[5,2,1,0,0,0,0,1,3,4,4.5,4.5,3,2,3.5,2.5,2.5,2.5,2.5]]
];
const gymClamp=(n,min=0,max=100)=>Math.max(min,Math.min(max,Number(n)||0));
const gymStar=n=>Math.round(gymClamp(n,0,5)*2)/2;
const gymDays=(a,b)=>Math.round((Date.parse(b)-Date.parse(a))/86400000);
function gymInitCatalog(){
 for(const g of MMA_GYMS){
  if(g.ratings)continue;
  const geo=GYM_GEO[g.id];if(geo){[g.city,g.lat,g.lon]=geo}
  const s=g.striking/20,w=g.wrestling/20,b=g.bjj/20,c=g.conditioning/20,t=g.tactics/20,r=g.reputation/20;
  const vals=[s,s,s-.35,w,b,(w+b)/2-.75,(w+b)/2,t,t,c,(s+w+b)/3,r,t-.25,c-.25,r,c-.5,c-.5,c-.5,c-.5];
  g.ratings=Object.fromEntries(GYM_KEYS.map((k,i)=>[k,gymStar(vals[i])]));
 }
 for(const [id,name,country,city,lat,lon,style,vals] of GYM_SPECIALISTS){
  if(MMA_GYMS.some(g=>g.id===id))continue;
  const ratings=Object.fromEntries(GYM_KEYS.map((k,i)=>[k,vals[i]]));
  MMA_GYMS.push({id,name,country,city,lat,lon,style,ratings,reputation:style==='balanced'?65:60,fictional:true,striking:ratings.boxing*20,wrestling:ratings.wrestling*20,bjj:ratings.bjj*20,conditioning:ratings.conditioning*20,tactics:ratings.tactical*20});
 }
}
function gymById(id){return MMA_GYMS.find(g=>g.id===id)}
function gymOverall(g){return GYM_GROUPS.reduce((s,group)=>s+group.weight*group.items.reduce((a,[k])=>a+g.ratings[k],0)/group.items.length,0)}
function gymDistance(a,b){
 if(!a||!b||!Number.isFinite(a.lat)||!Number.isFinite(a.lon)||!Number.isFinite(b.lat)||!Number.isFinite(b.lon))return Infinity;
 const rad=Math.PI/180,dl=(b.lat-a.lat)*rad,dn=(b.lon-a.lon)*rad;
 const h=Math.sin(dl/2)**2+Math.cos(a.lat*rad)*Math.cos(b.lat*rad)*Math.sin(dn/2)**2;
 return 6371*2*Math.asin(Math.sqrt(Math.min(1,h)));
}
function gymTravelFactor(km){return km<=25?1:km<=50?.96:km<=100?.85:km<=150?.7:0}
function gymIsClosed(g){return !!(g&&state?.gymWorld?.[g.id]?.closed)}
function gymNormalize(f,primary){
 f.gymLoyalty=gymClamp(f.gymLoyalty);
 if(!Number.isFinite(f.gymSatisfaction))f.gymSatisfaction=72;
 f.gymSatisfaction=gymClamp(f.gymSatisfaction);
 f.secondaryGymIds=[...new Set(Array.isArray(f.secondaryGymIds)?f.secondaryGymIds:[])].filter(id=>id!==primary.id&&gymDistance(primary,gymById(id))<=150&&!gymIsClosed(gymById(id))).slice(0,2);
 const camp=f.temporaryGym;
 if(camp&&(!gymById(camp.gymId)||camp.gymId===primary.id||!/^\d{4}-\d{2}-\d{2}$/.test(camp.returnDate||'')||!/^\d{4}-\d{2}-\d{2}$/.test(camp.arrivalDate||'')||!/^\d{4}-\d{2}-\d{2}$/.test(camp.homeDate||'')||camp.returnDate<camp.arrivalDate||camp.homeDate<camp.returnDate))f.temporaryGym=null;
 if(!Array.isArray(f.gymSessions))f.gymSessions=[];
 if(!Array.isArray(f.gymActivity))f.gymActivity=[];
 if(!Number.isFinite(f.gymTrainingFatigue))f.gymTrainingFatigue=0;
 if(!f.gymTransferReview||typeof f.gymTransferReview!=='object')f.gymTransferReview={};
 f.gymTenureWeeks=Math.max(0,Number(f.gymTenureWeeks)||0);
 if(!f.gymLastProgress)f.gymLastProgress=state?.date||'2026-01-05';
 return primary;
}
function gymFocus(f){
 const a=ensureFighterAttributes(f);
 const style=ensureFightingStyle(f),preferred={boxer:'boxing',kickboxer:'kickboxing',wrestler:'wrestling',submission:'bjj',clinch:'muayThai',balanced:'mmaIntegration',brawler:'boxing'}[style]||'mmaIntegration';
 return Object.keys(GYM_SKILLS).map(k=>({k,need:100-GYM_SKILLS[k].reduce((s,x)=>s+Number(a[x]||50),0)/GYM_SKILLS[k].length+(k===preferred?12:0)})).sort((a,b)=>b.need-a.need);
}
function gymCanAfford(f,km){
 const salary=Number(f.salary)||0,contract=state.contracts?.find(c=>c.id===f.id),purse=Number(contract?.show)||0;
 return km<=150||salary>=Math.min(160000,45000+km*8)||purse>=Math.min(40000,12000+km*2)||Number(f.popularity)>=80;
}
function gymBookingDays(f){
 return Math.min(Infinity,...(state.events||[]).filter(e=>!e.done&&(e.acceptedHold?.fighterId===f.id||e.camps?.[f.id]?.active||String(e.aid)===String(f.id)||String(e.bid)===String(f.id)||(e.bouts||[]).some(b=>String(b.aid)===String(f.id)||String(b.bid)===String(f.id)))).map(e=>gymDays(state.date,eventDate(e))).filter(n=>n>=0));
}
function gymRankOptions(f,base){
 const focus=gymFocus(f),options=[];
 for(const g of MMA_GYMS){
  const km=gymDistance(base,g);if(g.id===base.id||g.id==='regional'||gymIsClosed(g)||!Number.isFinite(km))continue;
  const best=focus.map(({k,need})=>({k,gain:(g.ratings[k]-base.ratings[k])*(.5+need/100)})).sort((a,b)=>b.gain-a.gain)[0];
  options.push({g,km,...best});
 }
 return options.sort((a,b)=>b.gain-a.gain||a.km-b.km);
}
function gymUpdateAffiliations(f,base){
 const opts=gymRankOptions(f,base).filter(x=>x.km<=150&&x.gain*gymTravelFactor(x.km)>=(x.km>100?1.0:x.km>50?.6:.25));
 const selected=[],disciplines=new Set();
 for(const x of opts){if(selected.length>=2)break;if(disciplines.has(x.k))continue;selected.push(x.g.id);disciplines.add(x.k)}
 f.secondaryGymIds=selected;
}
function gymRecordActivity(f,data){f.gymActivity.unshift({date:state.date,...data});f.gymActivity=f.gymActivity.slice(0,24)}
function gymStartCamp(f,base,option){
 const {g,km,k}=option,travelDays=km>5000?2:1,trainingDays=21,returnDate=addDays(state.date,travelDays+trainingDays);
 if(gymBookingDays(f)<travelDays*2+trainingDays+7)return false;
 f.temporaryGym={gymId:g.id,focus:k,startDate:state.date,arrivalDate:addDays(state.date,travelDays),returnDate,homeDate:addDays(returnDate,travelDays)};
 f.gymLastCamp=state.date;gymRecordActivity(f,{type:'Temporary camp',gym:g.name,focus:k,until:f.temporaryGym.homeDate});
 if(f.promotion===state.player)sendInboxMessage({key:'camp-'+f.id+'-'+state.date,subject:f.name+' begins a specialist camp',sender:f.name,type:'Training Update',body:f.name+' is visiting '+g.name+' in '+g.city+' and expects to return on '+f.temporaryGym.homeDate+'. Their primary affiliation remains '+base.name+'.',fighterId:f.id});
 return true;
}
function gymWorldMonthly(){
 if(!state.gymWorld||typeof state.gymWorld!=='object')state.gymWorld={};
 const month=state.date.slice(0,7);
 if(state.gymWorldLastMonth===month)return;
 state.gymWorldLastMonth=month;
 for(const g of MMA_GYMS){
  if(g.id==='regional'||gymIsClosed(g))continue;
  const record=state.gymWorld[g.id]||{};
  // Rare simulated career-world events, not statements about real-world gyms.
  if(g.fictional&&Math.random()<.0003)record.closed=true;
  else if(!record.coachDepartureDate||gymDays(record.coachDepartureDate,state.date)>=365){
   if(Math.random()<.0015)record.coachDepartureDate=state.date;
  }
  if(record.closed||record.coachDepartureDate)state.gymWorld[g.id]=record;
 }
}
function gymDailyTick(){
 gymWorldMonthly();
 for(const f of state.fighters){
  if(f.status==='Retired'||f.promotion==='Retired')continue;
  const base=ensureFighterGym(f);if(f.gymLastProcessedDate===state.date)continue;f.gymLastProcessedDate=state.date;
  if(f.gymRelocationUntil&&state.date<f.gymRelocationUntil){f.gymCurrentId=null;f.gymLastAttendedId=null;f.gymCurrentLocation='Relocating';continue}
  if(f.temporaryGym&&state.date>=f.temporaryGym.homeDate){gymRecordActivity(f,{type:'Returned from camp',gym:base.name});f.temporaryGym=null}
  if(f.temporaryGym&&(gymBookingDays(f)<=7||gymIsClosed(gymById(f.temporaryGym.gymId)))&&state.date<f.temporaryGym.returnDate){f.temporaryGym.returnDate=state.date;f.temporaryGym.homeDate=addDays(state.date,2)}
  if(!f.temporaryGym&&(!f.gymLastAffiliationReview||gymDays(f.gymLastAffiliationReview,state.date)>=84)){
   gymUpdateAffiliations(f,base);f.gymLastAffiliationReview=state.date;
  }
  if(!gymIsClosed(base)&&Number.isFinite(base.lat)&&!f.temporaryGym&&!f.careerBreak&&!f.moraleRecoveryBreak&&!(f.unavailableUntil&&f.unavailableUntil>state.date)&&(!f.gymLastCamp||gymDays(f.gymLastCamp,state.date)>=180)&&new Date(state.date+'T12:00Z').getUTCDay()===1&&gymBookingDays(f)>=35&&Math.random()<.006){
   const choice=gymRankOptions(f,base).find(x=>x.km>150&&x.gain>=.65&&gymCanAfford(f,x.km));if(choice)gymStartCamp(f,base,choice);
  }
  const camp=f.temporaryGym;
  if(camp&&(state.date<camp.arrivalDate||state.date>=camp.returnDate)){f.gymCurrentLocation='Travelling';f.gymCurrentId=null;continue}
  const location=camp?gymById(camp.gymId):base;
  if(!location||gymIsClosed(location)){f.gymCurrentId=null;f.gymCurrentLocation='Training unavailable';continue}
  f.gymCurrentId=location.id;f.gymCurrentLocation=location.city||'Location unknown';
  const day=new Date(state.date+'T12:00Z').getUTCDay(),booked=gymBookingDays(f);
  const medical=Career.training(f,state.date);
  if(!medical||day===0||booked<=1||f.trainingInjury?.until>state.date&&!f.trainingInjury.managed||f.careerBreak||f.moraleRecoveryBreak||(f.unavailableUntil>state.date&&f.unavailableUntil!==f.trainingInjury?.until)){
   f.gymTrainingFatigue=Math.max(0,f.gymTrainingFatigue-2-location.ratings.recovery*.4);f.gymCurrentId=null;continue;
  }
  const focus=gymFocus(f),keys=focus.slice(0,8).map(x=>x.k);
  let key=camp&&day%2===0?camp.focus:keys[(day+Number(f.id||0))%keys.length],g=location,km=0;
  const local=camp?gymRankOptions(f,location).filter(x=>x.km<=150).slice(0,2).map(x=>x.g.id):f.secondaryGymIds;
  if(!camp&&(day===2||day===4)||camp&&day===4){
   const candidate=local.map(gymById).filter(Boolean).map(x=>({g:x,km:gymDistance(location,x),best:focus.map(y=>({k:y.k,gain:(x.ratings[y.k]-location.ratings[y.k])*(.5+y.need/100)})).sort((a,b)=>b.gain-a.gain)[0]})).filter(x=>x.km<=150&&x.best.gain>.25).sort((a,b)=>b.best.gain-a.best.gain);
   const x=candidate[day===4&&local.length>1?1:0]||candidate[0];if(x){g=x.g;km=x.km;key=x.best.k}
  }
  if(g.ratings[key]<=0){key=keys.find(k=>g.ratings[k]>0);if(!key)continue}
  if(medical===1)key='tactical';
  const quality=g.ratings[key]*gymTravelFactor(km)*(medical===1?.65:1);
  f.gymLastAttendedId=g.id;f.gymCurrentId=g.id;f.gymCurrentLocation=g.city||'Location unknown';
  f.gymSessions.push({date:state.date,gymId:g.id,discipline:key,quality,km,nonContact:medical===1});
  f.gymSessions=f.gymSessions.slice(-14);
  f.gymTrainingFatigue=gymClamp(f.gymTrainingFatigue+(km>100?4:km>50?2:0)-(g.ratings.recovery+g.ratings.sportsScience+g.ratings.nutrition)*.15,0,30);
 }
}
function gymDevelopmentWeek(f){
 const base=ensureFighterGym(f);f.gymTenureWeeks++;
 if(f.gymTenureWeeks%26===0&&f.gymSatisfaction>=60)f.gymLoyalty=Math.min(100,f.gymLoyalty+(ensureFighterPersonality(f).loyalty>=75?2:1));
 const sessions=f.gymSessions.filter(s=>gymDays(s.date,state.date)>=0&&gymDays(s.date,state.date)<7);
 f.gymLastWeekSessions=sessions;
 if(!sessions.length||Number(f.age)>36)return;
 const a=ensureFighterAttributes(f),traits=ensureFighterPersonality(f),learning=f.hiddenPersonalityFactors.learningAbility||50;
 const adjustment=f.gymAdjustmentUntil&&f.gymAdjustmentUntil>state.date?.65:1;
 const rate=.09*(.6+traits.professionalism/140)*(.7+learning/170)*Math.min(1,sessions.length/6)*adjustment*(1-f.gymTrainingFatigue/100);
 if(Math.random()>=rate)return;
 const s=sessions[Math.floor(Math.random()*sessions.length)],g=gymById(s.gymId),skills=GYM_SKILLS[s.discipline]||[];
 if(!g||!skills.length)return;
 const key=skills[Math.floor(Math.random()*skills.length)],value=Number(a[key]);
 const difficulty=value>=95?.08:value>=90?.2:value>=80?.45:value>=70?.7:1;
 if(value<Math.min(99,Number(f.potential)||85)&&Math.random()<s.quality/5*difficulty*(.7+g.ratings.technical/10)){
  a[key]=Math.min(99,value+1);syncFighterAbility(f);f.gymLastProgress=state.date;
 }
}
function gymTransferReasons(f,base){
 const reasons=[],history=(f.potentialHistory||[]).slice(-5),losses=history.filter(x=>x.won===false).length;
 const world=state.gymWorld?.[base.id]||{};
 if(world.closed)reasons.push({text:'Gym closure',severity:100,forced:true});
 if(world.coachDepartureDate&&gymDays(world.coachDepartureDate,state.date)>=0&&gymDays(world.coachDepartureDate,state.date)<365)reasons.push({text:'Coaching departure',severity:65});
 const hostilePartner=base.id!=='regional'&&state.fighters.some(other=>other.id!==f.id&&other.status!=='Retired'&&other.gymId===base.id&&fighterRelationship(f,other)<=15);
 if(f.gymDispute||hostilePartner)reasons.push({text:'Serious breakdown with the training team',severity:70});
 if(f.gymRelocationRequested)reasons.push({text:'Permanent relocation',severity:75});
 if(losses>=3)reasons.push({text:'Sustained losing streak',severity:22});
 if(f.gymTenureWeeks>=104&&gymDays(f.gymLastProgress,state.date)>365&&f.age<=33&&f.skill+3<f.potential)reasons.push({text:'Prolonged development stagnation',severity:32});
 if(f.gymTenureWeeks>=104&&gymOverall(base)<3&&f.skill>=80)reasons.push({text:'Outgrown current training environment',severity:32});
 return reasons;
}
function gymReviewTransfer(f){
 const base=ensureFighterGym(f),r=f.gymTransferReview;
 if(r.lastDate&&gymDays(r.lastDate,state.date)<28&&!gymIsClosed(base))return;
 r.lastDate=state.date;
 const reasons=gymTransferReasons(f,base),severity=reasons.reduce((n,x)=>n+x.severity,0),forced=reasons.some(x=>x.forced);
 const target=gymClamp(80-severity*.85+Math.max(0,f.gymLoyalty-60)*.12);
 f.gymSatisfaction=gymClamp(f.gymSatisfaction+Math.max(-8,Math.min(4,(target-f.gymSatisfaction)*.22)));
 if(!reasons.length){r.since=null;r.stage=f.gymAdjustmentUntil>state.date?'Settling in':'Stable';return}
 if(!r.since)r.since=state.date;
 r.stage=f.gymSatisfaction<40?'Considering alternatives':'Growing dissatisfaction';
 if(!forced&&(f.gymTenureWeeks<52||f.gymLastTransfer&&gymDays(f.gymLastTransfer,state.date)<365||f.temporaryGym||fighterHasBooking(f)||f.careerBreak||gymDays(r.since,state.date)<84||f.gymSatisfaction>42||severity<50))return;
 const traits=ensureFighterPersonality(f),focus=gymFocus(f).slice(0,5);
 const score=g=>gymOverall(g)*.6+focus.reduce((s,x)=>s+g.ratings[x.k],0)/focus.length*.4;
 const candidates=MMA_GYMS.filter(g=>g.id!==base.id&&g.id!=='regional'&&!gymIsClosed(g)&&gymCanAfford(f,gymDistance(base,g))&&(!g.fictional||gymOverall(g)>=3.25)).map(g=>({g,km:gymDistance(base,g),gain:score(g)-score(base)})).filter(x=>forced||x.gain>=.65||severity>=70&&x.gain>=-.1).sort((a,b)=>(b.gain-(b.km<=150?0:.25))-(a.gain-(a.km<=150?0:.25)));
 const choice=candidates[0];if(!choice)return;
 const chance=Math.min(.18,.025+(severity-50)*.002)*(.35+(100-f.gymLoyalty)/100)*(.65+traits.adaptability/100);
 if(!forced&&Math.random()>chance)return;
 const next=choice.g,loyalty=f.gymLoyalty,reason=reasons.map(x=>x.text).join('; ');
 f.gymHistory.push({date:state.date,from:base.name,to:next.name,loyalty,reason});f.gymLastTransfer=state.date;f.gymId=next.id;f.gymTenureWeeks=0;f.gymLoyalty=Math.max(15,Math.round(loyalty*.45));f.gymSatisfaction=65;f.gymTransferReview={lastDate:state.date,stage:'Settling in'};f.gymAdjustmentUntil=addDays(state.date,Math.round(84-56*traits.adaptability/100));f.secondaryGymIds=[];f.temporaryGym=null;f.gymCurrentId=null;f.gymCurrentLocation='Relocating';f.gymRelocationUntil=addDays(state.date,choice.km<=150?1:choice.km<=5000?2:4);f.gymLastAffiliationReview=null;f.gymDispute=false;f.gymRelocationRequested=false;f.gymLastProgress=state.date;
 gymRecordActivity(f,{type:'Primary gym transfer',gym:next.name,from:base.name});
 tendencyCareerTransition(f,'style-change',next.style,52);
 if(f.promotion===state.player){log(f.name+' transfers to '+next.name+'.');sendInboxMessage({key:'gym-transfer-'+f.id+'-'+state.date,subject:f.name+' changes primary gym',sender:f.name,type:'Career Update',body:f.name+' has left '+base.name+' for '+next.name+'. Reason: '+reason+'. Adjustment expected until '+f.gymAdjustmentUntil+'.',fighterId:f.id})}
 if(Number(f.popularity)>=55) socialPost('News',f.name+' announces new training team',f.name+' has confirmed a move from '+base.name+' to '+next.name+'.',{key:'gym-transfer-public-'+f.id+'-'+state.date,promotion:f.promotion});
}
function gymStars(n){const v=gymStar(n);return '<span style="color:var(--accent);white-space:nowrap" aria-label="'+v+' out of 5 stars">'+('★'.repeat(Math.floor(v)))+(v%1?'◐':'')+'☆'.repeat(5-Math.ceil(v))+'</span> <strong>'+v.toFixed(1)+'</strong>'}
function gymProfile(f){
 const base=ensureFighterGym(f),camp=f.temporaryGym,active=gymById(f.gymCurrentId);
 const name=id=>esc(gymById(id)?.name||'Unknown');
 const recent=(f.gymLastWeekSessions||[]).reduce((a,s)=>(a[s.gymId]=(a[s.gymId]||0)+1,a),{});
 return '<section class="panel" style="margin-top:14px"><h2>Training &amp; gyms</h2><div class="row"><strong>'+esc(base.name)+'</strong><span>'+gymStars(gymOverall(base))+'</span></div><div class="muted">'+esc(base.city||base.country)+' · Primary affiliation · '+Math.floor(f.gymTenureWeeks/52)+'y '+f.gymTenureWeeks%52+'w</div><p>Gym loyalty: '+Math.round(f.gymLoyalty)+'/100</p><p><strong>Secondary:</strong> '+(f.secondaryGymIds.map(name).join(' · ')||'None')+'</p><p><strong>Temporary:</strong> '+(camp?name(camp.gymId)+' until '+esc(camp.homeDate):'None')+'</p><p><strong>Current training location:</strong> '+esc(f.gymCurrentLocation||base.city||'Unknown')+(active?' · '+esc(active.name):'')+'</p>'+(f.gymAdjustmentUntil>state.date?'<p class="muted">Settling in until '+esc(f.gymAdjustmentUntil)+'</p>':'')+'<p><strong>Last week’s sessions:</strong> '+(Object.entries(recent).map(([id,n])=>name(id)+' ('+n+')').join(' · ')||'No sessions recorded yet')+'</p>'+(f.gymHistory.length?'<details><summary>Primary gym history</summary>'+f.gymHistory.slice(-10).reverse().map(h=>'<p>'+esc(h.date)+' · '+esc(h.from)+' → '+esc(h.to)+'</p>').join('')+'</details>':'')+'</section>';
}
function gymNetworkView(){
 const active=state.fighters.filter(f=>f.status!=='Retired'&&f.promotion!=='Retired');
 const counts={};for(const f of active){const g=ensureFighterGym(f);counts[g.id]=(counts[g.id]||0)+1}
 return '<section class="panel"><h2>Gym network</h2><p class="muted">Overall: martial arts 55%, coaching 30%, facilities 15%. Ratings are gameplay estimates; specialist academies are fictional. Unverified locations remain unknown.</p><div class="table-wrap"><table><thead><tr><th>Gym</th><th>Location</th><th>Reputation / 100</th><th>Overall / 5</th><th>Primary members</th></tr></thead><tbody>'+MMA_GYMS.slice().sort((a,b)=>gymOverall(b)-gymOverall(a)).map(g=>'<tr><td><details><summary><strong>'+esc(g.name)+'</strong>'+(g.fictional?' <span class="muted">(fictional)</span>':'')+'</summary>'+GYM_GROUPS.map(group=>'<h3 style="margin-top:12px">'+group.label+'</h3>'+group.items.map(([key,label])=>'<div class="row small"><span>'+label+'</span><span>'+gymStars(g.ratings[key])+'</span></div>').join('')).join('')+'</details></td><td>'+esc([g.city,g.country].filter(Boolean).join(', '))+'</td><td>'+g.reputation+'</td><td>'+gymStars(gymOverall(g))+'</td><td>'+(counts[g.id]||0)+'</td></tr>').join('')+'</tbody></table></div></section><section class="panel" style="margin-top:16px"><h2>Signed fighters</h2><div class="table-wrap"><table><thead><tr><th>Fighter</th><th>Primary</th><th>Secondary</th><th>Temporary</th><th>Loyalty</th></tr></thead><tbody>'+active.filter(f=>f.promotion===state.player).sort((a,b)=>a.name.localeCompare(b.name)).map(f=>'<tr><td>'+esc(f.name)+'</td><td>'+esc(ensureFighterGym(f).name)+'</td><td>'+f.secondaryGymIds.map(id=>esc(gymById(id).name)).join(' · ')+'</td><td>'+esc(gymById(f.temporaryGym?.gymId)?.name||'—')+'</td><td>'+Math.round(f.gymLoyalty)+'</td></tr>').join('')+'</tbody></table></div></section>';
}

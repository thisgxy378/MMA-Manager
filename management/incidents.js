/* Mechanic 1.4.1: persistent world incidents and private training injuries.
   This module intentionally does not expose private medical information to the social feed. */
function incidentWorld(){if(!state.incidentWorld||typeof state.incidentWorld!=='object')state.incidentWorld={history:[],lastIncident:{}};return state.incidentWorld}
function incidentRandom(seed){return typeof socialHash==='function'?socialHash(seed):0.5}
function incidentMedical(f){return f.trainingInjury&&f.trainingInjury.until>state.date?f.trainingInjury:null}
function incidentWorldTick(){
 if(!state||!Array.isArray(state.fighters))return;
 const world=incidentWorld(),active=state.fighters.filter(f=>f.status!=='Retired'&&f.status!=='Amateur'&&f.promotion!=='Free Agent');
 for(const f of active){if(f.trainingInjury&&f.trainingInjury.until<=state.date){if(f.unavailableUntil===f.trainingInjury.until)f.unavailableUntil=null;f.trainingInjury=null}}
 withdrawalTick();
 // Daily world-scale incidence is intentionally low and bounded.
 if(incidentRandom('incident-day-'+state.date)>.035||!active.length)return;
 const f=active[Math.floor(incidentRandom('injured-'+state.date)*active.length)];
 if(!f||Career.block(f)||backupReserved(f)||state.events.some(e=>!e.done&&e.bouts?.some(b=>[b.aid,b.bid].includes(f.id)))||incidentMedical(f)||world.lastIncident[f.id]&&addDays(world.lastIncident[f.id],70)>state.date)return;
 const severe=incidentRandom('severity-'+state.date)>.90;

 const type=['hand','shoulder','knee','rib'][Math.floor(incidentRandom('type-'+state.date)*4)];
 const until=Career.trainingInjury(f,type,severe,'Gym').until,privateInfo=incidentRandom('privacy-'+state.date)>.27;
 const concealed=!severe&&privateInfo&&incidentRandom('conceal-'+state.date)>.84;
 const sameGym=active.filter(x=>x.id!==f.id&&x.promotion===f.promotion&&x.gym&&f.gym&&(x.gym.name||x.gym)===(f.gym.name||f.gym));
 const involved=sameGym.length&&incidentRandom('partner-'+state.date)>.77?sameGym[Math.floor(incidentRandom('partnerpick-'+state.date)*sameGym.length)]:null;
 f.trainingInjury={managed:true,type,severity:severe?'Serious':'Minor',since:state.date,until,private:privateInfo,concealed,partnerId:involved?.id||null};
 world.lastIncident[f.id]=state.date;
 const incident={id:'training-'+state.date+'-'+f.id,date:state.date,fighterId:f.id,partnerId:involved?.id||null,type:'Training injury',severity:f.trainingInjury.severity,public:!privateInfo};
 world.history.unshift(incident);world.history=world.history.slice(0,150);
 if(!privateInfo&&typeof mediaQuestionForIncident==='function')mediaQuestionForIncident(incident,f);
 if(!privateInfo&&typeof mediaRegisterIncident==='function')mediaRegisterIncident(incident,f);
 // Training partners can interpret the same incident differently.
 if(involved&&typeof changeFighterRelationship==='function'){
   const seed='training-reaction-'+incident.id;
   const reaction=incidentRandom(seed);
   if(reaction>.72){
     changeFighterRelationship(f,involved,severe?-12:-5,'Training incident',false);
     if(incidentRandom(seed+'-reverse')>.55)changeFighterRelationship(involved,f,-3,'Training incident',false);
   }else if(reaction<.18){
     changeFighterRelationship(f,involved,2,'Support after training injury',false);
     changeFighterRelationship(involved,f,2,'Support after training injury',false);
   }
 }
 if(severe){f.unavailableUntil=(!f.unavailableUntil||f.unavailableUntil<until)?until:f.unavailableUntil;
   const affected=(state.events||[]).filter(e=>!e.done&&eventDate(e)>=state.date&&eventDate(e)<until&&(e.bouts||[]).some(b=>b.aid===f.id||b.bid===f.id));
   for(const e of affected){
     e.injuryWithdrawals=e.injuryWithdrawals||[];
     if(!e.injuryWithdrawals.some(x=>x.fighterId===f.id))e.injuryWithdrawals.push({fighterId:f.id,date:state.date,until,resolved:false});
     const bookedBout=e.bouts.find(b=>[b.aid,b.bid].includes(f.id));
     if(typeof activateReserve==='function'&&activateReserve(e,bookedBout,f.id))continue;
     if(typeof socialPost==='function'&&incidentRandom('volunteer-'+incident.id+'-'+e.id)>.58){
       const bout=(e.bouts||[]).find(b=>b.aid===f.id||b.bid===f.id);
       const remaining=state.fighters.find(x=>x.id===(bout?.aid===f.id?bout?.bid:bout?.aid));
       const candidates=active.filter(x=>x.id!==f.id&&x.id!==remaining?.id&&x.promotion===f.promotion&&x.division===remaining?.division&&x.gender===remaining?.gender&&!x.unavailableUntil&&!x.trainingInjury&&!(e.bouts||[]).some(b=>b.aid===x.id||b.bid===x.id));
       if(candidates.length){const volunteer=candidates[Math.floor(incidentRandom('volunteer-choice-'+incident.id)*candidates.length)];
         const statements=['I am training and ready if the promotion needs someone to step in.','If there is an opening, I would consider the opportunity.','I have been preparing. Give me the call and we can talk.'];
         const statement=statements[Math.floor(incidentRandom('volunteer-tone-'+incident.id)*statements.length)];
         socialPost('Fighter',volunteer.name+' discusses short-notice opportunity',statement,{key:'volunteer-'+incident.id+'-'+volunteer.id,promotion:volunteer.promotion});
       }
     }
     if(f.promotion===state.player)sendInboxMessage({key:'injury-withdrawal-'+e.id+'-'+f.id,sender:'Medical Team',type:'Action Required',subject:'Fight withdrawal: '+f.name,body:f.name+' is medically unavailable until approximately '+until+'. The scheduled bout on '+eventDate(e)+' requires a replacement, rescheduling, or cancellation. Open Events to resolve the booking.'});
   }
 }
 // Only known or leaked details can enter public news. Concealment does not override medical restrictions.
 const leaked=privateInfo&&incidentRandom('leak-'+state.date)>.92;
 if(!privateInfo||leaked){
   const headline=leaked?'Training camp injury rumours emerge concerning '+f.name:f.name+' reportedly injured during training';
   const body=leaked?'Unconfirmed reports suggest '+f.name+' may be dealing with an injury. The extent has not been verified.':f.name+' has reportedly suffered a '+(severe?'significant':'minor')+' training injury.'+(involved?' '+involved.name+' was reportedly involved in the session.':'');
   if(typeof socialPost==='function')socialPost('News',headline,body,{key:'incident-'+incident.id,promotion:f.promotion});
 }
 if(severe&&f.promotion===state.player&&!concealed&&!(state.events||[]).some(e=>!e.done&&(e.bouts||[]).some(b=>b.aid===f.id||b.bid===f.id))){
   sendInboxMessage({key:'injury-update-'+incident.id,sender:'Medical Team',type:'Information',subject:'Training injury: '+f.name,body:f.name+' is medically unavailable until approximately '+until+'. No scheduled fight requires action.'});
 }
}

// Baseline withdrawal probabilities per 63-day camp, earliest/latest days out,
// and recovery period from discovery. Developing concerns clear in 45% of cases.
const withdrawalRules=[
 ['Training injury',.015,63,1,49],['Illness',.005,63,1,12],
 ['Failed medical clearance',.0025,21,7,35],['Weight cut complications',.004,7,1,10],
 ['Visa complications',.0025,28,7,30],['Travel disruption',.0007,7,1,5],
 ['Family emergency',.0006,63,1,14],['Contract dispute',.0006,63,1,21],
 ['Failed drug test',.00012,63,1,365],['Disciplinary suspension',.00012,63,1,90],
 ['Retirement',.00012,63,1,0]
];
function withdrawalFactors(e,b,f){
 const p=ensureFighterPersonality(f),t=f.hiddenPersonalityFactors||{};
 const gym=gymById(f.gymLastAttendedId||f.gymId)?.ratings||{};
 const fitness=campFitness(f,e.camps?.[f.id]),strain=(f.gymTrainingFatigue||0)/40;
 const care=(6-(gym.medical??3)-(gym.sportsScience??3))*.055;
 const health=1+(70-fitness)/140+care+(50-(t.recoveryMindset??50))/220;
 const habits=1+(100-(t.discipline??50)-(p.professionalism??50))/180;
 const travel=e.country&&f.nationality&&e.country!==f.nationality?1:0;
 const damage=f.lastDamageDate&&addDays(f.lastDamageDate,90)>state.date?f.lastDamage/180:0;
 const injury=health+strain+damage+(incidentMedical(f)?.6:0)+((f.age||30)-30)/65+
 ((f.injuryProneness??t.injuryProneness??(100-Career.profile(f).traits.injuryResistance))-50)/150;
 const cut=Math.max(0,(f.currentWeight||0)-(f.weightLimit||f.currentWeight||0));
 return [injury,health,health+damage,habits+(70-fitness)/100+cut/20+(divisionSteps(f).indexOf(b.weightClass)>=0&&divisionSteps(f).indexOf(b.weightClass)<divisionSteps(f).indexOf(f.division)?.6:0),travel*habits,travel?1:.25,1,habits,habits,habits,Math.max(.15,((f.age||30)-24)/7)].map(x=>x===0?0:reviewClamp(x,.25,3));
}
// Per fighter, per day. Late risks are immediate so assessment delays
// cannot push several days of withdrawals onto the weigh-in deadline.
function withdrawalRoll(days,roll,factors,afterWeigh=false){
 if(afterWeigh||days===0){
  // Illness, emergency, medical clearance or disciplinary action.
  for(const [i,risk] of [[1,.00014],[6,.00007],[2,.00010],[9,.00001]]){
   roll-=risk*factors[i];
   if(roll<0)return i;
  }
  return -1;
 }
 const scale=days>7?1.18:days===7?.54:days>2?.68:.52;
 for(const [i,[,rate,start,end]] of withdrawalRules.entries()){
  if(days<end||days>start&&start!==63)continue;
  roll-=scale*rate*factors[i]/(start-end+1)/.55;
  if(roll<0)return i;
 }
 return -1;
}
function boutConcern(e,b){
 return e.concerns?.find(c=>!c.closed&&!c.hidden&&c.key===fightKey(b));
}
function closeAlerts(c){
 for(const m of ensureInbox())if(m.caseId===c.id&&m.status==='Pending')m.status='Resolved';
}
function concernNotice(e,b,c,detail=''){
 closeAlerts(c);
 const f=eventDayFighter(c.fighterId),other=eventDayFighter(c.other);
 const actions=c.closed?[{id:'open',label:'View event'}]:[
 {id:'watch',label:'Monitor'},{id:'search',label:'Search replacements'},
 {id:'cover',label:'Negotiate provisional replacement'},{id:'out',label:'Withdraw fighter'}];
 sendInboxMessage({key:c.id+c.phase,caseId:c.id,eventId:e.id,sender:'Matchmaking',type:'Event',subject:c.phase+' · '+f.name+' · '+e.name,
 body:f.name+' vs '+other.name+' · '+b.slot+' · '+marketDays(eventDate(e),state.date)+' days remaining. '+c.reason+'. '+(c.closed?detail:'Next assessment '+c.next+'.'),actions});
 if(c.phase!=='Confirmed')state.withdrawalAlert=state.date;
}
function withdrawalTick(afterWeigh=false){
 const stamp=afterWeigh?"lastPostWeighRisk":"lastRiskDay";
 for(const e of state.events||[]){
  if(e.done||e.started||!e.bouts?.length||eventDate(e)<state.date||e[stamp]===state.date)continue;

  const days=marketDays(eventDate(e),state.date);
  if(afterWeigh&&(days!==1||!e.weighInHeld))continue;
  e[stamp]=state.date;
  for(const b of e.bouts){
   if(b.result||e.injuryWithdrawals?.some(w=>!w.resolved&&[b.aid,b.bid].includes(w.fighterId)))continue;
   let c=e.concerns?.find(x=>!x.closed&&x.key===fightKey(b));
   if(c){
    if(c.next>state.date)continue;
    c.hidden=false;
    if(c.phase==='Monitoring'&&days>8){
     c.phase='At risk';c.next=addDays(state.date,Math.min(2,days-8));concernNotice(e,b,c);
    }else if(incidentRandom(c.id+'|outcome')<.55)withdrawFighter(e,b,c);
    else{
     c.closed=true;c.phase='Confirmed';
     if(b.backup?.forId===c.fighterId){delete b.backup;syncCamps(e)}
     concernNotice(e,b,c,'Cleared to compete. The fight remains booked.');
    }
    continue;
   }
   for(const id of [b.aid,b.bid]){
    const f=eventDayFighter(id);if(!f)continue;
    const seed='risk|'+id+'|'+e.id+'|'+state.date+(afterWeigh?'|post-weigh':'|camp');
    const i=withdrawalRoll(days,incidentRandom(seed),withdrawalFactors(e,b,f),afterWeigh);
    if(i<0)continue;
    const sudden=days<=8||[2,5,6,8,9,10].includes(i);
    if(sudden&&days>0&&!afterWeigh&&incidentRandom(seed+'|outcome')>=.55)continue;
    c={id:seed,key:fightKey(b),fighterId:id,other:id===b.aid?b.bid:b.aid,reason:withdrawalRules[i][0],phase:days<=11?'At risk':'Monitoring',next:addDays(state.date,Math.max(0,Math.min(3,days-8))),hidden:!sudden&&i<2&&incidentRandom(seed+'|hide')<(f.hiddenPersonalityFactors.riskTolerance??50)/300};
    (e.concerns??=[]).push(c);
    if(sudden)withdrawFighter(e,b,c);
    else if(!c.hidden)concernNotice(e,b,c);
    break;
   }
  }
 }
}
function withdrawalImpact(e,b,next=[]){
 const base=b.slot==='Main Event'?.12:b.slot==='Co-Main Event'?.05:.008;
 const replacement=next.find(x=>[x.aid,x.bid].some(id=>[b.aid,b.bid].includes(id)));
 return base*(replacement?reviewClamp(1-(eventBoutHype(replacement,e)||0)/Math.max(1,eventBoutHype(b,e)||1),0,1):1);
}
function withdrawFighter(e,b,c){
 if(c.closed||fightKey(b)!==c.key)return;
 c.closed=true;c.hidden=false;c.phase='Withdrawn';
 const f=eventDayFighter(c.fighterId),other=eventDayFighter(c.other);
 const duration=withdrawalRules.find(r=>r[0]===c.reason)[4];
 const until=c.reason==='Training injury'?Career.trainingInjury(f,null,true,e.name).until:addDays(state.date,duration);
 if(!duration)f.status='Retired';
 else if(until>(f.unavailableUntil||'')){
  f.unavailableUntil=until;f.withdrawalAbsence={until,reason:c.reason};
  if(c.reason==='Training injury')f.trainingInjury={managed:true,type:c.reason,severity:'Serious',since:state.date,until,private:true};
 }
 const w={fighterId:f.id,reason:c.reason,until,date:state.date,afterWeigh:!!e.weighInHeld,resolved:false};
 (e.injuryWithdrawals??=[]).push(w);
 if(activateReserve(e,b,f.id)){concernNotice(e,b,c,'Approved backup activated.');return}
 const announced=publicCard(e).find(x=>fightKey(x)===c.key);
 if(announced){
  w.announced={...announced};
  e.publication.bouts=publicCard(e).filter(x=>x!==announced);
  if(e.tickets)changeSeats(e,Math.round(e.tickets.sold*withdrawalImpact(e,announced)*.5),true);
  recordHype(e);
  socialPost('News',e.publication.name+' · Card change',f.name+' has withdrawn from the fight against '+other.name+'.',{key:c.id+'news',fighterIds:[f.id,other.id]});
 }
 changeFighterMorale(other,-2,'Opponent withdrew');
 const pool=bookingClosed(e)?[]:state.fighters.filter(x=>backupEligible(e,b,x)).sort((a,z)=>Math.abs(a.skill-other.skill)-Math.abs(z.skill-other.skill));
 const preferred=pool[0];
 concernNotice(e,b,c,'Review the booking to replace, postpone or cancel.'+(preferred?' '+other.name+' suggests '+preferred.name+'.':''));
 for(const x of pool.slice(0,6)){
  const roll=incidentRandom(c.id+'|volunteer|'+x.id);
  if(announced&&roll<.12)socialPost('Fighter',x.name,'I’m ready to face '+other.name+' at '+e.publication.name+'.',{key:c.id+'vol'+x.id,fighterIds:[x.id,other.id]});
  else if(roll<.23)sendInboxMessage({key:c.id+'private'+x.id,type:'Event',sender:x.name+' management',subject:'Replacement interest · '+e.name,body:x.name+' is open to negotiations against '+other.name+'.'});
 }
}
function riskPanel(e,b,i){
 const c=boutConcern(e,b);
 if(!c)return '<small>'+(e.injuryWithdrawals?.some(w=>!w.resolved&&[b.aid,b.bid].includes(w.fighterId))?'Withdrawn':'Confirmed')+'</small>';
 return '<div class="notice" id="concern-'+i+'"><strong>'+c.phase+' · '+esc(eventDayFighter(c.fighterId).name)+'</strong> · '+esc(c.reason)+' · Review '+c.next+
 '<button data-risk-out="'+i+'">Withdraw fighter</button></div>';
}
function respondWithdrawal(m,action){
 const e=state.events.find(x=>x.id===m.eventId),c=e?.concerns?.find(x=>x.id===m.caseId);
 const b=e?.bouts.find(x=>fightKey(x)===c?.key);
 if(e&&!e.done&&!e.started){
  if(action==='out'&&b&&!c.closed){
   if(!confirm('Confirm withdrawal and activate any approved replacement?'))return;
   withdrawFighter(e,b,c);
  }
  if(action!=='watch'){
   tab='Events';inboxOpen=false;state.eventScreen='edit';state.selectedEventId=e.id;plannerUndo=null;
  }
 }
 if(!['search','cover'].includes(action))m.status='Resolved';
 m.read=true;save();render();
 if(b&&['search','cover'].includes(action)){
  const i=e.bouts.indexOf(b),el=document.querySelector('[data-backup="'+i+'"]');
  if(el?.closest?.('details'))el.closest('details').open=true;
  $('concern-'+i)?.scrollIntoView?.({block:'center'});
  if(action==='search')el?.focus?.();
 }
}
function finishWithdrawal(e,b,w){
 e.bouts=e.bouts.filter(x=>x!==b);
 for(const x of e.injuryWithdrawals||[])if([b.aid,b.bid].includes(x.fighterId))x.resolved=true;
 w.resolved=true;syncCamps(e);plannerCheckpoint(e);save();render();
}
function rescheduleBout(e,b,w){
 const choices=state.events.filter(x=>x!==e&&!x.started&&!x.done&&x.venueBooked&&eventDate(x)>eventDate(e)&&eventDate(x)>w.until&&!bookingClosed(x)&&x.bouts.length<15&&eventPromotion(x)===eventPromotion(e)&&!x.acceptedHold&&(!['Main Event','Co-Main Event'].includes(b.slot)||!x.bouts.some(y=>y.slot===b.slot)));
 if(!choices.length)return alert('Book a later event with space for this slot after recovery first.');
 const pick=prompt('Select the event number to request fresh consent.\n'+choices.map((x,i)=>(i+1)+' · '+x.name+' · '+eventDate(x)).join('\n'),'1');
 const target=choices[Number(pick)-1];if(!target)return;
 const pair=[eventDayFighter(b.aid),eventDayFighter(b.bid)];
 const terms={event:target,date:eventDate(target),slot:b.slot,weightClass:b.weightClass||pair[0].division,purse:0,title:b.title,titleType:b.titleType};
 const original=e.bouts;
 try{
  e.bouts=original.filter(x=>x!==b);
  for(const [i,f] of pair.entries()){
   const issue=pickerIssue(f,target,terms.date);if(issue)return alert(f.name+' · '+issue);
   const other=pair[1-i],reply=fighterRelationshipFightModifier(f,other,terms)||evaluateFightOffer(f,other,terms);
   if(reply.status!=='Accepted')return alert(f.name+' · '+reply.status+'. '+(reply.reason||'Renegotiate through the fight builder.'));
  }
 }finally{e.bouts=original}
 const moved={...b,acceptedOn:{[b.aid]:state.date,[b.bid]:state.date}};
 delete moved.backup;delete moved.cornerRedId;
 target.bouts.push(moved);sortEventBouts(target);syncCamps(target);
 log(eventBoutName(b)+' moved to '+target.name+'. Publish the updated card.');
 finishWithdrawal(e,b,w);
}
function removeBookedBout(e,i){
 const b=e.bouts[i];if(!b||e.started||e.done)return;
 if(e.injuryWithdrawals?.some(w=>!w.resolved&&[b.aid,b.bid].includes(w.fighterId)))return alert('Use the withdrawal actions above the card.');
 const c=boutConcern(e,b);
 if(!confirm(c?'Cancel this fight under review?':'Cancel a confirmed fight? Both fighters will lose morale and trust. Cancelling an announced fight may damage promotion prestige.'))return;
 if(!c){
  for(const id of [b.aid,b.bid]){
   const f=eventDayFighter(id);changeFighterMorale(f,-5,'Booking cancelled');changeFighterTrust(f,-4,-6,'Booking cancelled');
  }
  if(publicCard(e).some(x=>fightKey(x)===fightKey(b))){
   const loss=withdrawalImpact(e,b)*20,fb=state.social?.fanbases?.[state.player];
   state.prestige=reviewClamp((fb?.prestige??state.prestige??50)-loss);
   if(fb)fb.prestige=state.prestige;
   const trust=(state.ticketTrust??={})[state.player]??={loyalty:50,strikes:0};
   trust.loyalty=reviewClamp(trust.loyalty-2-loss);
  }
 }
 for(const x of e.concerns||[])if(!x.closed&&x.key===fightKey(b)){x.closed=true;closeAlerts(x)}
 e.bouts.splice(i,1);syncCamps(e);plannerCheckpoint(e);save();render();
}
function lateOpportunities(e){
 if(bookingClosed(e)||marketDays(eventDate(e),state.date)>=42)return '';
 const notes=[];
 if(e.bouts.length<6)notes.push('Complete the card · '+(6-e.bouts.length)+' more fights needed');
 if(e.tickets&&audienceHype(e)<50)notes.push('Low public interest · consider strengthening the card');
 const weak=e.bouts.find(b=>eventBoutHype(b,e)<30);
 if(weak)notes.push('Low interest · '+eventBoutName(weak)+'. Cancelling confirmed bookings carries consequences.');
 const pool=state.fighters.filter(f=>f.promotion===state.player&&!pickerIssue(f,e,eventDate(e)));
 const requested=pool.find(f=>['fight','title','ranked'].includes(state.fighterRequests?.[f.id]?.kind)&&marketDays(state.date,state.fighterRequests[f.id].date)<=42);
 if(requested)notes.push('Recent fight request · '+requested.name);
 const recent=pool.find(f=>state.contracts.some(c=>c.id===f.id&&c.origin&&c.start>=now()-4));
 if(recent)notes.push('Recent signing · '+recent.name);
 const rival=(state.social?.rivalries&&Object.values(state.social.rivalries)||[]).find(r=>r.value>40&&r.ids?.length===2&&r.ids.every(id=>pool.some(f=>f.id===id)));
 if(rival)notes.push('Rivalry · '+eventBoutName({aid:rival.ids[0],bid:rival.ids[1]}));
 return notes.length?'<details><summary>Short-notice opportunities</summary>'+notes.map(n=>'<p>'+esc(n)+'</p>').join('')+'</details>':'';
}
function settleCardChange(e,w,next){
 if(!w.announced||w.settled)return;
 w.settled=true;
 const impact=withdrawalImpact(e,w.announced,next);
 if(e.tickets)changeSeats(e,Math.round(e.tickets.sold*impact*.5),true);
 const t=(state.ticketTrust??={})[state.player]??={loyalty:50,strikes:0};
 t.loyalty=reviewClamp(t.loyalty+(impact===0?.5:-impact*20));
 socialPost('Fans',e.publication.name,impact===0?'The replacement keeps this card worth watching.':'Disappointed to lose '+eventBoutName(w.announced)+'.',{key:'response-'+e.id+'-'+w.fighterId+'-'+w.date});
}

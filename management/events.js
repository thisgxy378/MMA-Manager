/* Post-fight entertainment review v1: ratings use simulated action telemetry,
   not the winner, fighter ability, hype or popularity. */
const REVIEW_WEIGHTS={threats:30,pace:20,drama:15,offence:15,competition:10,momentum:5,technical:5};
const reviewClamp=(v,min=0,max=100)=>Math.max(min,Math.min(max,Number(v)||0));
const reviewScale=(value,target)=>reviewClamp(100*value/Math.max(.01,target));
function reviewStars(score){return score==null?null:score>=95?5:Math.max(.5,Math.min(4.5,Math.floor((score+5)/10)/2));}
function reviewLabel(star){return ({5:'Exceptional',4.5:'Outstanding',4:'Very entertaining',3.5:'Entertaining',3:'Good',2.5:'Average',2:'Below average',1.5:'Uneventful',1:'Poor',.5:'Extremely poor'})[star]||'Not rated'}
function reviewWeighted(parts){return Math.round(Object.entries(REVIEW_WEIGHTS).reduce((sum,[key,w])=>sum+reviewClamp(parts[key])*w/100,0))}
function reviewTelemetry(fight,ids){
 const actions=(fight.actionEvents||[]).filter(x=>x&&Number.isFinite(x.clock)&&Number.isFinite(x.round));
 if(!actions.length)return null;
 const time=x=>(x.round-1)*300+(300-x.clock);
 const finish=actions.find(x=>x.phase==='finish'),duration=finish?Math.max(1,time(finish)):Math.max(1,(fight.finishRound||Math.max(...actions.map(x=>x.round)))*300);
 const minutes=Math.max(.5,duration/60),bins=Math.max(1,Math.ceil(duration/10));
 const stats=Object.fromEntries(ids.map(id=>[id,{offence:0,active:new Set(),threats:[],drama:0,tech:new Set(),effective:0,rounds:new Map(),finish:false}]));
 let prevThreat=null,prevLeader=null,swaps=0;
 for(const x of actions){
  const s=stats[x.actor],t=stats[x.target],now=time(x);if(!s)continue;
  const land=['landed','clean','heavy'].includes(x.outcome);
  const kd=x.type==='knockdown'||x.outcome==='knockdown';
  const sub=x.phase==='submission'&&['attempt','setup'].includes(x.type)||x.type==='submission_attempt';
  const escape=x.type==='escape'||x.type==='standup'||x.phase==='submission'&&x.type==='defense';
  const takedown=x.type==='takedown'&&x.outcome==='success',transition=x.type==='transition'&&x.outcome==='success';
  const strike=land&&(x.phase==='striking'||x.type==='ground_strike'||x.type==='knee');
  const fin=x.phase==='finish';
  const threatActor=x.type==='stagger'&&x.text&&String(x.text).includes(' is briefly shaken')?stats[x.target]:s;
  let threat=fin?1:kd?.78:sub?(x.outcome==='threat'||x.importance>=.85?.5:.22):x.type==='stagger'?.55:strike&&x.importance>=.72?.15:0;
  if(threat&&threatActor){
   // A knockdown and stoppage within one sequence count once at their peak.
   const last=threatActor.threats.at(-1);
   if(last&&now-last.time<=10){last.value=Math.max(last.value,threat);last.time=now}
   else threatActor.threats.push({time:now,value:threat});
   if(threat>=.5){if(prevThreat&&prevThreat.side!==threatActor&&now-prevThreat.time<=45){s.drama+=.8;prevThreat.side.drama+=.5}prevThreat={side:threatActor,time:now}}
  }
  if(fin){s.finish=true;s.drama+=x.clock<=30||duration<60?1.8:1.05}
  if(escape&&x.phase==='submission'){s.drama+=.7;s.tech.add('submission escape')}
  const impact=fin?2:kd?1.4:sub?.9:strike?(.7+(x.importance||.5)*.5):takedown?.9:escape?.55:transition?.35:0;
  if(impact){
   s.offence+=escape?.25:impact;s.effective+=impact;s.active.add(Math.min(bins-1,Math.floor(now/10)));s.tech.add(x.type==='knockdown'?'power strike':x.type);
   s.rounds.set(x.round,(s.rounds.get(x.round)||0)+impact);
  }
 }
 const [a,b]=ids.map(id=>stats[id]),total=a.effective+b.effective;
 const balance=total?2*Math.min(a.effective,b.effective)/total:0;
 for(let r=1;r<=Math.ceil(duration/300);r++){
  const av=a.rounds.get(r)||0,bv=b.rounds.get(r)||0,leader=av===bv?null:av>bv?a:b;
  if(leader&&prevLeader&&leader!==prevLeader){swaps++;leader.drama+=.4}
  if(leader)prevLeader=leader;
 }
 const threatScore=s=>{const values=s.threats.map(x=>x.value);return reviewClamp(reviewScale(values.reduce((n,v)=>n+v,0),Math.max(1.6,minutes*.32))*.72+Math.max(0,...values)*28)};
 const combinedActive=new Set([...a.active,...b.active]).size;
 const parts={
  threats:reviewClamp(Math.max(threatScore(a),threatScore(b))*.8+Math.min(threatScore(a),threatScore(b))*.45),
  pace:reviewScale(combinedActive/bins,.72),
  drama:reviewScale(a.drama+b.drama,Math.max(2.1,minutes*.16)),
  offence:reviewScale(a.offence+b.offence,Math.max(2,minutes*4.1)),
  competition:reviewClamp(balance*100),
  momentum:reviewScale(swaps,Math.max(1,Math.ceil(duration/300)-1)),
  technical:reviewScale(new Set([...a.tech,...b.tech]).size,Math.min(9,Math.max(3,minutes*1.5)))
 };
 const individual=Object.fromEntries(ids.map(id=>{
  const s=stats[id];
  const contribution=total?s.effective/total:0;
  const p={threats:threatScore(s),pace:reviewScale(s.active.size/bins,.43),drama:reviewScale(s.drama,Math.max(1.4,minutes*.105)),offence:reviewScale(s.offence,Math.max(1.5,minutes*2.35)),competition:reviewClamp(contribution*160),momentum:reviewScale(swaps*(.5+contribution),Math.max(1,Math.ceil(duration/300)-1)),technical:reviewScale(s.tech.size,Math.min(7,Math.max(2,minutes)))};
  if(s.finish&&duration<=60){p.threats=Math.max(90,p.threats);p.drama=Math.max(80,p.drama)}
  return [id,{score:reviewWeighted(p),parts:p}];
 }));
 if(finish&&duration<=60){parts.threats=Math.max(90,parts.threats);parts.drama=Math.max(80,parts.drama)}
 return {score:reviewWeighted(parts),individual,parts,duration};
}
function reviewFatigueMultiplier(value){
 const curve=[1,1,.98,.95,.90,.82,.70,.55,.40,.30,.20],x=reviewClamp(value,0,10),i=Math.floor(x);
 return curve[i]+(curve[Math.ceil(x)]-curve[i])*(x-i);
}
function reviewFatigueStep(previous,score,won,decision){
 const v=reviewClamp(previous,0,15);
 if(!decision&&won)return Math.max(0,v-3);
 if(!won)return Math.max(0,v-.5);
 return reviewClamp(v+(score>=95?-.5:score>=80?.25:score>=60?.5:score>=40?1:score>=20?1.25:1.5),0,15);
}
function reviewContext(e,b,a,c){
 const hype=e.reviewPreHype??forecast(e).hype,slot=b.slot||'Main Card';
 const position=slot==='Main Event'?1.2:slot==='Co-Main Event'?1.1:slot==='Main Card'?1:.8;
 const eventPrestige=e.eventDaySnapshot?.eventPrestige,prestigeFactor=Number.isFinite(eventPrestige)?1+(eventPrestige-50)/250:1;
 const reach=reviewClamp((.55+Math.log10(Math.max(500,e.capacity||1000)/500)*.24+(e.type==='PPV'?.18:0))*position*prestigeFactor,.4,1.65);
 const expectation=reviewClamp(34+hype*.42+(b.title?7:0)+(slot==='Main Event'?7:slot==='Co-Main Event'?4:0)+(Number.isFinite(eventPrestige)?(eventPrestige-50)*.10:0),35,94);
 return {expectation,reach,position,pre:Object.fromEntries([a,c].map(f=>[f.id,{pop:Number(f.popularity)||0,skill:Number(f.skill)||50,rank:typeof fighterCardRanking==='function'?fighterCardRanking(f):'Not Ranked'}]))};
}
function reviewFanReaction(diff){return diff>=24?'Overwhelmingly positive':diff>=12?'Very positive':diff>=5?'Positive':diff>=-5?'Mixed':diff>=-15?'Disappointed':'Very disappointed'}
function reviewPopularity(f,opp,won,decision,score,context,b){
 const previous=Number(f.popularity)||0,other=context.pre[opp.id],me=context.pre[f.id],fatigue=reviewFatigueStep(f.decisionFatigue,score,won,decision),mult=reviewFatigueMultiplier(fatigue);
 f.decisionFatigue=fatigue;
 const upset=reviewClamp((other.skill-me.skill)/18,-.4,1.6),rankBonus=other.rank!=='Not Ranked'?.35:0;
 const sport=won?(.8+upset+rankBonus+(b.title?1.3:0)):-(b.title?.7:.45);
 const entertainment=(score-48)/14;
 const adjusted=entertainment>0?entertainment*mult:entertainment;
 const stale=won&&decision&&score<60?(1-mult)*(score<40?3.5:2.5):0;
 const exposure=context.reach*(.65+other.pop/145),expect=(score-context.expectation)/100;
 let raw=(sport+adjusted-stale+expect*.55)*exposure;
 if(raw>0)raw*=Math.max(.2,1-previous/115);
 const delta=Math.round(reviewClamp(raw,-6,8)*10)/10;
 const bank=(Number(f.fightPopularityRemainder)||0)+delta;
 const change=bank<0?Math.ceil(bank):Math.floor(bank);
 f.popularity=reviewClamp(previous+change,0,100);
 f.fightPopularityRemainder=f.popularity===0||f.popularity===100?0:bank-change;
 return {change:f.popularity-previous,fatigue,multiplier:mult};
}
function createFightReview(e,b,a,c,fight,context){
 if(b.review)return b.review;
 const tele=reviewTelemetry(fight,[a.id,c.id]);if(!tele)return null;
 const decision=/decision/i.test(fight.method),participants={};
 for(const [f,o] of [[a,c],[c,a]]){
  const individual=tele.individual[f.id],won=f.id===fight.winner.id;
  const pop=reviewPopularity(f,o,won,decision,individual.score,context,b);
  participants[f.id]={name:f.name,score:individual.score,stars:reviewStars(individual.score),won,popularityChange:pop.change};
  if(!Array.isArray(f.entertainmentHistory))f.entertainmentHistory=[];
  f.entertainmentHistory.push({date:state.date,eventId:e.id,opponent:o.name,opponentId:o.id,score:individual.score,fightScore:tele.score,stars:reviewStars(individual.score),fightStars:reviewStars(tele.score),popularityChange:pop.change});
 }
 const r={version:1,score:tele.score,stars:reviewStars(tele.score),participants,winnerId:fight.winner.id,method:fight.method,round:fight.finishRound,duration:tele.duration,fanReaction:reviewFanReaction(tele.score-context.expectation),expectation:context.expectation,parts:tele.parts};
 b.review=r;return r;
}
function reviewDescription(r){
 const p=r.parts,lines=[];
 if(p.threats>=70)lines.push('Dangerous finishing threats defined the action.');
 else if(p.threats<35)lines.push('There were few credible fight-ending threats.');
 if(p.pace>=70)lines.push('The action maintained a high tempo.');
 else if(p.pace<40)lines.push('Long stretches offered little sustained action.');
 if(p.competition>=75)lines.push('Both fighters contributed to a closely contested matchup.');
 else if(p.competition<40)lines.push('The action was largely one-sided.');
 if(p.drama>=75)lines.push('Dramatic moments shaped the outcome.');
 if(!lines.length)lines.push('The bout featured a measured pace with intermittent offensive exchanges.');
 return lines.join(' ');
}
function reviewStarsHTML(stars){
 if(stars==null)return '<span class="muted">Not rated</span>';
 return '<span aria-label="'+stars+' out of 5 stars" style="display:inline-flex;gap:2px;white-space:nowrap;color:var(--accent);font-size:1.4em;line-height:1.2">'+Array.from({length:5},(_,i)=>'<span aria-hidden="true" style="display:inline-block;color:#536174;position:relative">★<span style="color:var(--accent);position:absolute;left:0;top:0;overflow:hidden;width:'+reviewClamp((stars-i)*100)+'%">★</span></span>').join('')+'</span>';
}
function reviewPortrait(f){
 if(!f)return '';
 const url=f.portraitUrl||f.photoUrl;
 return '<span class="roster-card-portrait" style="display:block;position:relative;width:104px;height:116px;margin:0 auto 10px;overflow:hidden;border-radius:10px">'+fighterAvatar(f)+(url?'<img alt="" src="'+esc(url)+'" style="position:absolute;inset:0;width:100%;height:100%;object-fit:cover" onerror="this.remove()">':'')+'</span>';
}
function postFightReviewHTML(e,showSelector=true){
 const rated=e.bouts.map((b,i)=>({b,i})).filter(x=>x.b.review);
 if(!rated.length)return '';
 const selected=rated.find(x=>x.i===e.reviewBoutIndex)||rated[0],b=selected.b,r=b.review,[redId,blueId]=eventFightCorners(b);
 const side=id=>{const p=r.participants[id],f=state.fighters.find(x=>String(x.id)===String(id));if(!p)return '';return '<div style="text-align:center;min-width:0;padding:12px 6px">'+reviewPortrait(f)+'<h3 style="margin:0 0 6px;overflow-wrap:anywhere">'+esc(p.name)+'</h3><span class="pill '+(p.won?'good':'')+'">'+(p.won?'Winner':'Defeated')+'</span><div style="margin:12px 0 4px">'+reviewStarsHTML(p.stars)+'</div><strong style="font-size:21px">'+p.stars.toFixed(1)+' / 5</strong><div class="muted">'+reviewLabel(p.stars)+'</div></div>'};
 const pop=id=>{const p=r.participants[id],n=p.popularityChange;return '<div class="row" style="padding:8px 0;border-bottom:1px solid var(--line)"><span>'+esc(p.name)+' popularity</span><strong class="'+(n>0?'good':n<0?'bad':'muted')+'">'+(n>0?'+':'')+n+'</strong></div>'};
 const award=e.done&&e.awards?.fight===r.participants[b.aid]?.name+' vs '+r.participants[b.bid]?.name;
 return '<section class="panel" aria-label="Post-fight review" style="margin:18px 0;padding:20px;max-width:780px"><div class="row"><h2 style="margin:0">Post-Fight Review</h2><span class="muted">'+esc(b.slot)+'</span></div>'+(showSelector?'<div class="actions" style="margin:12px 0;flex-wrap:wrap">'+rated.map(x=>'<button type="button" data-review-bout="'+x.i+'" class="'+(x.i===selected.i?'primary':'')+'">'+esc(x.b.review.participants[eventFightCorners(x.b)[0]]?.name||'Fighter')+' vs '+esc(x.b.review.participants[eventFightCorners(x.b)[1]]?.name||'Fighter')+'</button>').join('')+'</div>':'')+'<div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px">'+side(redId)+side(blueId)+'</div><div style="text-align:center;background:var(--panel2);border:1px solid var(--line);padding:18px;border-radius:12px;margin:12px 0"><div class="muted">Overall fight rating</div><div style="font-size:24px;margin:5px 0">'+reviewStarsHTML(r.stars)+'</div><strong style="font-size:26px">'+r.stars.toFixed(1)+' / 5</strong><h3 style="margin:4px 0">'+reviewLabel(r.stars)+'</h3><div class="muted">'+esc(r.method)+' · Round '+r.round+'</div></div><h3>Fight review</h3><p>'+esc(reviewDescription(r))+'</p><div class="row" style="padding:8px 0;border-bottom:1px solid var(--line)"><span>Fan reaction</span><strong>'+esc(r.fanReaction)+'</strong></div>'+pop(redId)+pop(blueId)+(award?'<div class="row" style="padding-top:12px"><span>Award</span><strong style="color:var(--accent)">🏆 Fight of the Night</strong></div>':'')+'</section>';
}
function reviewHistoryHTML(f){
 const list=Array.isArray(f.entertainmentHistory)?f.entertainmentHistory:[];
 if(!list.length)return '<p class="muted">Entertainment ratings will appear after your first reviewed fight.</p>';
 const mean=list.reduce((s,h)=>s+h.score,0)/list.length,peak=Math.max(...list.map(h=>h.score));
 return '<div class="row" style="margin:12px 0"><span>Average individual rating '+reviewStarsHTML(reviewStars(mean))+'</span><span>Career best '+reviewStarsHTML(reviewStars(peak))+'</span></div>'+list.slice(-15).reverse().map(h=>'<div class="feed"><div class="row"><strong>vs '+esc(h.opponent)+'</strong><span class="muted">'+esc(h.date)+'</span></div><div class="row"><span>Individual '+reviewStarsHTML(h.stars)+'</span><span>Fight '+reviewStarsHTML(h.fightStars)+'</span></div></div>').join('');
}
function reviewSocialGrowth(p){
 if(p.type!=='Fighters'||!p.author||!p.key||/fighter-reaction-|result-|finish-/.test(p.key))return;
 const f=state.fighters.find(x=>x.name===p.author);if(!f||f.status==='Retired')return;
 const week=Math.floor(Date.parse(state.date)/604800000);
 if(f.socialPopularityWeek!==week){f.socialPopularityWeek=week;f.socialPopularityWeekGain=0}
 ensureFighterPersonality(f);const t=f.hiddenPersonalityFactors||{};
 const appeal=(Number(t.assertiveness)||50)*.35+(Number(t.composure)||50)*.35+(Number(t.emotionalControl)||50)*.3;
 const engagement=reviewClamp((Number(p.likes)||0)/1500,0,1);
 const gain=Math.min(Math.max(0,.8-(f.socialPopularityWeekGain||0)),(.12+appeal/300+engagement*.22)*Math.max(.2,1-f.popularity/115));
 if(gain<=0)return;
 f.socialPopularityWeekGain=(f.socialPopularityWeekGain||0)+gain;
 f.socialPopularityRemainder=(f.socialPopularityRemainder||0)+gain;
 if(f.socialPopularityRemainder>=1){f.popularity=Math.min(100,f.popularity+1);f.socialPopularityRemainder-=1}
}

function saturdayAfterWeeks(weeks){const base=addDays(state.date,Math.max(1,Number(weeks)||1)*7);const day=new Date(base+'T12:00:00').getDay();return addDays(base,(6-day+7)%7)}
function weeksUntilSaturday(date){for(let w=1;w<=16;w++)if(saturdayAfterWeeks(w)>=date)return w;return 16}
function eventWeekOptions(selected){return Array.from({length:16},(_,i)=>i+1).map(w=>'<option value="'+w+'"'+(w===selected?' selected':'')+'>'+w+' week'+(w===1?'':'s')+' away · Saturday '+shortDate(saturdayAfterWeeks(w))+'</option>').join('')}

const oldBind=bind,oldMigrate=migrate;

const VENUE_CATALOG=[
{id:'vegas-apex',name:'Las Vegas Fight Studio',city:'Las Vegas',country:'United States',capacity:1500,rent:25000},
{id:'vegas-arena',name:'Desert Strip Arena',city:'Las Vegas',country:'United States',capacity:19000,rent:340000},
{id:'nyc-garden',name:'Manhattan Grand Arena',city:'New York',country:'United States',capacity:20000,rent:450000},
{id:'miami',name:'Biscayne Arena',city:'Miami',country:'United States',capacity:12000,rent:185000},
{id:'la',name:'Pacific Forum',city:'Los Angeles',country:'United States',capacity:17000,rent:310000},
{id:'london',name:'Thames Arena',city:'London',country:'United Kingdom',capacity:20000,rent:370000},
{id:'manchester',name:'Northern Events Arena',city:'Manchester',country:'United Kingdom',capacity:13500,rent:190000},
{id:'paris',name:'Paris Combat Arena',city:'Paris',country:'France',capacity:16000,rent:275000},
{id:'berlin',name:'Berlin Sports Hall',city:'Berlin',country:'Germany',capacity:9000,rent:115000},
{id:'toronto',name:'Lakeshore Arena',city:'Toronto',country:'Canada',capacity:18000,rent:260000},
{id:'montreal',name:'Montreal Centre',city:'Montreal',country:'Canada',capacity:14000,rent:195000},
{id:'rio',name:'Rio Indoor Arena',city:'Rio de Janeiro',country:'Brazil',capacity:15000,rent:165000},
{id:'sao',name:'São Paulo Events Centre',city:'São Paulo',country:'Brazil',capacity:10500,rent:105000},
{id:'mexico',name:'Mexico City Arena',city:'Mexico City',country:'Mexico',capacity:16000,rent:165000},
{id:'tokyo',name:'Tokyo Dome Hall',city:'Tokyo',country:'Japan',capacity:24000,rent:390000},
{id:'osaka',name:'Osaka Combat Hall',city:'Osaka',country:'Japan',capacity:7500,rent:105000},
{id:'seoul',name:'Seoul Sports Arena',city:'Seoul',country:'South Korea',capacity:11000,rent:145000},
{id:'singapore',name:'Marina Bay Arena',city:'Singapore',country:'Singapore',capacity:12000,rent:250000},
{id:'bangkok',name:'Bangkok Fight Hall',city:'Bangkok',country:'Thailand',capacity:6500,rent:68000},
{id:'abu-dhabi',name:'Abu Dhabi Arena',city:'Abu Dhabi',country:'United Arab Emirates',capacity:18000,rent:310000},
{id:'dubai',name:'Dubai Events Arena',city:'Dubai',country:'United Arab Emirates',capacity:13500,rent:265000},
{id:'sydney',name:'Sydney Harbour Arena',city:'Sydney',country:'Australia',capacity:18500,rent:315000},
{id:'melbourne',name:'Melbourne Indoor Arena',city:'Melbourne',country:'Australia',capacity:14000,rent:210000},
{id:'auckland',name:'Auckland Events Arena',city:'Auckland',country:'New Zealand',capacity:11500,rent:145000},
{id:'wellington',name:'Wellington Civic Arena',city:'Wellington',country:'New Zealand',capacity:5000,rent:55000},
{id:'cape-town',name:'Cape Town Arena',city:'Cape Town',country:'South Africa',capacity:9500,rent:95000},
{id:'vegas-stadium',name:'Desert Grand Stadium',city:'Las Vegas',country:'United States',capacity:65000,rent:1250000,reputation:95},
{id:'london-stadium',name:'London National Stadium',city:'London',country:'United Kingdom',capacity:80000,rent:1500000,reputation:95},
{id:'rio-stadium',name:'Rio National Stadium',city:'Rio de Janeiro',country:'Brazil',capacity:70000,rent:850000,reputation:90},
{id:'tokyo-stadium',name:'Tokyo Grand Stadium',city:'Tokyo',country:'Japan',capacity:55000,rent:950000,reputation:95}
];
function venueFor(e){return VENUE_CATALOG.find(v=>v.id===e.venueId)||VENUE_CATALOG.find(v=>v.city===e.city&&v.country===e.country)||VENUE_CATALOG[1]}
function venueConflict(v,date,e){
 if(!v)return 'Select a venue';
 if(e.venueBooked&&e.venueId===v.id&&eventDate(e)===date)return '';
 if(state.events.some(x=>x!==e&&x.venueBooked&&!x.cancelled&&!x.canceled&&x.venueId===v.id&&eventDate(x)===date))return 'Reserved';
 // Stable simulated outside bookings across reloads and edits.
 let seed=0;
 for(const ch of v.id+date)seed=(Math.imul(seed,31)+ch.charCodeAt(0))>>>0;
 return seed%17<3?'Outside booking':'';
}
function broadcastOptions(type,value){
 const channels=['Streaming','TV / Streaming','Local TV'];
 if(type==='PPV')channels.push('PPV');
 return channels.map(c=>'<option value="'+c+'"'+(value===c?' selected':'')+'>'+(c==='PPV'?'Pay Per View':c)+'</option>').join('');
}
function bookingEditor(e){
 const lock=e.venueBooked?' disabled':'';
 return `<div class="booking-box"><h3>Event details</h3><div class="booking-row">
 <label>Event name<input data-event-field="name" value="${esc(e.name)}"></label>
 <label>Date<select id="planDate" data-event-field="date"${lock}>${bookingOptions(bookingDates(e),e)}</select></label>
 <label>Event type<select id="planType" data-event-field="type">${bookingTypeOptions(e.type)}</select></label>
 <label>Broadcast<select id="planChannel" data-event-field="broadcast">${broadcastOptions(e.type,e.broadcast)}</select></label></div>
 <div class="row"><h3>Venue &amp; location</h3><span class="pill">${lock?'Booking confirmed':'Unconfirmed'}</span></div>
 <div class="booking-row venue-row"><label>Location<select id="planCity"${lock}></select></label>
 <label>Venue<select id="planArena" data-event-field="venueId"${lock}></select></label></div>
 <div id="arenaSummary" aria-live="polite"></div>
 <small class="muted">${lock?'The venue and date are locked.':'Save or publish to lock the venue and date. Outside bookings are simulated.'}</small></div>`;
}
function bindBooking(e){
 const city=$('planCity'),arena=$('planArena'),type=$('planType'),channel=$('planChannel'),day=$('planDate');
 if(!city)return;
 const location=v=>v.country+' · '+v.city;
 const venues=VENUE_CATALOG.slice().sort((a,b)=>location(a).localeCompare(location(b)));
 const date=()=>bookingDates(e).find(d=>d.weeks===Number(day.value))?.date||e.date;
 const reason=v=>venueConflict(v,date(),e);
 function summary(){
  const v=venues.find(v=>v.id===arena.value);
  $('arenaSummary').innerHTML=v?`<strong class="good">${e.venueBooked?'Booked':'Available'} · ${shortDate(date())}</strong><span>${v.capacity.toLocaleString()} seats</span><span>${money(eventPrices({venueId:v.id,type:type.value}).venueCost)} rental</span>`:'Choose an available venue or change location.';
 }
 function list(preferred){
  const rows=venues.filter(v=>!city.value||location(v)===city.value);
  arena.innerHTML='<option value="">Select venue</option>'+rows.map(v=>{
   const conflict=reason(v);
   return `<option value="${v.id}" ${conflict?'disabled':''}>${esc(v.name)} · ${v.capacity.toLocaleString()} · ${conflict||money(eventPrices({type:type.value,venueId:v.id}).venueCost)}</option>`;
  }).join('');
  arena.value=rows.find(v=>v.id===preferred&&!reason(v))?.id||'';
  summary();
 }
 function cities(preferred){
  const previous=city.value;
  city.innerHTML='<option value="">All locations</option>'+[...new Set(venues.map(location))].map(key=>{
   const n=venues.filter(v=>location(v)===key&&!reason(v)).length;
   return `<option value="${esc(key)}" ${n?'':'disabled'}>${esc(key)} · ${n?n+' available':'Fully booked'}</option>`;
  }).join('');
  city.value=e.venueBooked?location(venueFor(e)):previous;
  list(preferred);
 }
 cities(e.venueId);
 city.onchange=()=>list(arena.value);
 arena.onchange=()=>{if(arena.value){city.value=location(venues.find(v=>v.id===arena.value));list(arena.value)}else summary()};
 type.onchange=()=>{channel.innerHTML=broadcastOptions(type.value,channel.value);list(arena.value)};
 day.onchange=()=>{cities(arena.value);refreshFighterWarnings(e,date());$('hideUnavailable')?.dispatchEvent(new Event('change'))};
}
function eventPrices(e){
 const v=venueFor(e),factor=e.type==='PPV'?1.65:e.type==='Tournament'?1.35:e.type==='Regional'?.7:1;
 const rental=Math.round(v.rent*factor);
 const production=Math.round((30000+v.capacity*7)*factor);
 const staffing=Math.round(6000+v.capacity*3.5);
 const security=Math.round(3500+v.capacity*1.4);
 const insurance=Math.round(4500+v.capacity*.65);
 const logistics=Math.round(8000+v.capacity*1.25+(v.country==='United States'?0:20000));
 const marketing=Math.round((e.type==='PPV'?90000:e.type==='Regional'?12000:35000)+v.capacity*1.5);
 const bonuses=e.type==='PPV'?100000:e.type==='Regional'?20000:50000;
 const ticketPrice=e.type==='PPV'?115:e.type==='Regional'?35:v.capacity>20000?95:65;
 return {venueCost:rental,production,staffing,security,insurance,logistics,marketing,bonuses,ticketPrice,capacity:v.capacity};
}
function refreshEventPrices(e){
 const v=venueFor(e);e.venueId=v.id;e.venue=v.name;e.city=v.city;e.country=v.country;
 const p=eventPrices(e);Object.assign(e,p);
 return e;
}

const EVENT_SLOT_ORDER=['Main Event','Co-Main Event','Main Card','Preliminary','Early Prelims'];function sortEventBouts(e){if(e?.bouts)e.bouts.sort((a,b)=>EVENT_SLOT_ORDER.indexOf(a.slot||'Main Card')-EVENT_SLOT_ORDER.indexOf(b.slot||'Main Card'))}
// Older saves stored internal simulation diagnostics in the public result string.
function publicFightResult(result){return String(result??'').replace(/;\s*damage\s+[^;()]+;\s*potential\s+[^()]+(?=\))/gi,'')}
function eventNormalize(e){sortEventBouts(e);e.date=e.date||eventDate(e);e.bouts=e.bouts||((e.aid&&e.bid)?[{aid:e.aid,bid:e.bid,slot:'Main Event',rounds:5}]:[]);e.id=e.id||('event-'+state.events.indexOf(e));e.type=e.type||'Fight Night';e.country=e.country||'United States';e.city=e.city||'Las Vegas';e.venue=e.venue||'Arena';e.capacity=e.capacity??10000;e.ticketPrice=e.ticketPrice??75;e.venueCost=e.venueCost??100000;e.production=e.production??125000;e.marketing=e.marketing??50000;e.bonuses=e.bonuses??50000;e.hype=e.hype||0;e.broadcast=e.broadcast||'Streaming';if(!e.done&&e.type!=='PPV'&&e.broadcast==='PPV')e.broadcast='Streaming';if(!e.venueId){const matched=VENUE_CATALOG.find(v=>v.capacity===Number(e.capacity));e.venueId=matched?.id||'vegas-arena'}if(!e.done&&e.costModelVersion!==2){refreshEventPrices(e);e.costModelVersion=2}return e}
// One physical camp per fighter per event, with separate tactical plans by opponent.
function noticeName(days){
 return days>=84?'Full training camp':days>=56?'Standard notice':days>=42?'Reduced training camp':days>=28?'Short notice':days>=14?'Late notice':days>=8?'Emergency replacement':days>=1?'Fight week replacement':'Closed';
}
function bookingClosed(e){
 return e.done||e.started||e.weighInHeld||state.date>=addDays(eventDate(e),-1);
}
function campProfile(f){
 const p=ensureFighterPersonality(f),t=f.hiddenPersonalityFactors,a=ensureFighterAttributes(f);
 const readiness=.25*t.discipline+.2*p.professionalism+.2*t.commitment+.15*t.workEthic+.1*(a.stamina??50)+.1*reviewClamp(100-(f.gymTrainingFatigue||0)*3-(f.trainingInjury?.until>state.date?50:0));
 const learning=.25*(a.fightIQ??50)+.2*p.adaptability+.15*p.professionalism+.15*t.discipline+.15*t.commitment+.1*t.learningAbility;
 const preferred=Math.round(reviewClamp(63+(50-t.riskTolerance)*.62+(50-p.adaptability)*.45+(50-t.compromise)*.32,28,112));
 return {preferred,readiness,learning,baseline:30+.44*readiness};
}
function campFitness(f,c){
 const injury=f.trainingInjury?.until>state.date?(f.trainingInjury.severity==='Serious'?40:12):0;
 return reviewClamp((c?.physical??campProfile(f).baseline)-injury-(f.gymTrainingFatigue||0)*.55);
}
function styleRetention(f,old,next){
 if(!old||!next)return 0;
 if(old.id===next.id)return 1;
 const a=ensureFightingStyle(old),b=ensureFightingStyle(next);
 const group=x=>['boxer','brawler'].includes(x)?1:['clinch','kickboxer'].includes(x)?2:['wrestler','submission'].includes(x)?3:4;
 const tier=a===b?0:group(a)===group(b)||[a,b].includes('balanced')?1:group(a)+group(b)===3||[a,b].includes('clinch')?2:3;
 const [min,span]=[[.8,.1],[.4,.15],[.15,.15],[0,.1]][tier];
 return min+span*ensureFighterPersonality(f).adaptability/100;
}
function startCamp(e,id,opponents,accepted=state.date,estimate=false){
 const f=eventDayFighter(id);if(!f)return;
 const camps=e.camps??={},prev=camps[id],profile=campProfile(f);
 const c=prev||{accepted,physical:profile.baseline,plans:{},last:accepted,estimate};
 if(prev&&!prev.active&&prev.last<state.date){
  const idle=marketDays(state.date,prev.last);
  c.physical=profile.baseline+(c.physical-profile.baseline)*Math.exp(-idle/30);
  c.accepted=accepted;c.estimate=estimate;
  for(const key in c.plans)c.plans[key]*=Math.exp(-idle/21);
 }
 const old=Object.keys(c.plans)[0];
 const plans={};
 for(const opp of opponents)plans[opp]=c.plans[opp]??(old?c.plans[old]*styleRetention(f,eventDayFighter(old),eventDayFighter(opp)):0);
 c.plans=plans;c.active=true;camps[id]=c;
 return c;
}
function campOffer(e,id){
 return (state.inbox||[]).find(m=>m.status==='Pending'&&m.fightOffer?.agreed?.[id]&&String(m.fightOffer.eventId)===String(e.id))?.fightOffer.agreed[id];
}
function syncCamps(e){
 if(e.done)return;
 const active=new Set();
 function add(id,opps,date){
  if(!opps.length)return;
  active.add(String(id));
  const existing=e.camps?.[id];
  if(existing?.active&&Object.keys(existing.plans).length===opps.length&&opps.every(x=>x in existing.plans))return;
  startCamp(e,id,opps,date||state.date,!date);
 }
 for(const b of e.bouts||[]){
  for(const [id,opp] of [[b.aid,b.bid],[b.bid,b.aid]])add(id,[opp],b.acceptedOn?.[id]);
  if(b.backup?.status==='Preparing')add(b.backup.id,[b.aid,b.bid],b.backup.accepted);
 }
 const h=e.acceptedHold;
 if(h&&!active.has(String(h.fighterId))){
  const opponent=h.opponentId??(state.inbox||[]).find(m=>m.fightOffer?.heldToken&&m.fightOffer.heldToken===h.token)?.fighterId;
  if(opponent!=null)add(h.fighterId,[opponent],h.acceptedOn);
 }
 for(const m of state.inbox||[]){
  const o=m.fightOffer;if(m.status!=='Pending'||String(o?.eventId)!==String(e.id))continue;
  for(const [id,a] of Object.entries(o.agreed||{}))if(!active.has(id)&&a.date===eventDate(e))add(Number(id),[a.opponentId],a.acceptedOn);
 }
 for(const [id,c] of Object.entries(e.camps||{}))if(!active.has(id))c.active=false;
}
function campDay(e){
 syncCamps(e);
 for(const [id,c] of Object.entries(e.camps||{})){
  if(!c.active||c.last>=state.date)continue;
  c.last=state.date;
  const f=eventDayFighter(id);if(!f||!Career.training(f,state.date))continue;
  const p=campProfile(f),session=f.gymSessions?.find(x=>x.date===state.date),coach=gymById(session?.gymId)?.ratings;
  if(!session)continue;
  const days=Math.max(0,marketDays(eventDate(e),state.date));
  c.physical=reviewClamp(c.physical+(100-c.physical)*(.024+p.readiness*.00052)*(.72+(coach?.conditioning||3)*.09)*(session.nonContact?.5:1));
  for(const opp in c.plans){
   const rate=(.6+p.learning/65)*(.65+(coach?.tactical||3)*.115)*(1+.65*Math.exp(-days/18));
   c.plans[opp]=reviewClamp(c.plans[opp]+rate*(1+Career.familiarity(f,eventDayFighter(opp))/100)*(Object.keys(c.plans).length>1?.8:1));
  }
 }
}
function prepBar(label,value){
 return '<div class="camp-meter"><span>'+label+'</span><span class="camp-track"><i style="width:'+Math.round(reviewClamp(value))+'%;background:'+(value>=75?'#5ed6ab':value>=45?'#efbc61':'#f58282')+'"></i></span></div>';
}
function campDisplay(e,id,confirmed=false){
 const f=eventDayFighter(id);if(!f)return '';
 const camp=e.camps?.[id],c=camp?.active?camp:null;
 const notice=c?marketDays(eventDate(e),c.accepted):marketDays(eventDate(e),state.date);
 return '<div class="camp-person"><strong>'+esc(f.name)+'</strong>'+prepBar('Fitness',campFitness(f,c))+
 (confirmed&&c?Object.entries(c.plans).map(([opp,v])=>prepBar('Tactics'+(Object.keys(c.plans).length>1?' · '+esc(eventDayFighter(opp)?.name||'') :''),v)).join(''):'')+
 '<small class="muted">'+(c?.estimate?'Camp tracked since update':noticeName(notice)+' · '+notice+' days’ notice')+(c?' · '+Math.max(0,marketDays(state.date,c.accepted))+' days in camp':'')+'</small></div>';
}
function bookingNotice(e){
 const days=marketDays(eventDate(e),state.date);
 return '<p class="muted">'+(bookingClosed(e)?'Bookings closed · Official weigh-in deadline reached':noticeName(days)+' · '+days+' days until fight night'+(days<42?' · Limited preparation can affect acceptance and performance.':''))+'</p>';
}
function backupReserved(f){
 return state.events.find(e=>!e.done&&e.bouts?.some(b=>b.backup?.status==='Preparing'&&b.backup.id===f.id));
}
function backupEligible(e,b,f){
 const a=eventDayFighter(b.aid);
 return !!(f&&a&&f.promotion===state.player&&f.division===a.division&&(f.gender||'Male')===(a.gender||'Male')&&!pickerIssue(f,e,eventDate(e))&&!campOffer(e,f.id)&&!holderLabel(f));
}
function backupQuote(e,b,f){
 const show=Number(state.contracts.find(x=>x.id===f.id)?.show||0);
 const pressure=Math.max(0,1-marketDays(eventDate(e),state.date)/campProfile(f).preferred);
 const leverage=(f.hiddenPersonalityFactors.negotiatingPower-50)/500;
 return {fee:Math.ceil(Math.max(1000,show*(.18+pressure*.25+leverage))/500)*500,purse:Math.ceil(Math.max(2000,show*(.35+pressure*.65+leverage))/500)*500};
}
function backupConsent(e,b,f){
 const originals=[eventDayFighter(b.aid),eventDayFighter(b.bid)];
 const objections=[];
 for(const x of originals){
  const p=ensureFighterPersonality(x);
  const risk=reviewClamp(8+((f.skill||50)-(x.skill||50))*1.3+(50-p.adaptability)*.35+(50-x.hiddenPersonalityFactors.compromise)*.25,1,65);
  if(socialHash('reserve|'+e.id+'|'+x.id+'|'+f.id)*100<risk)objections.push(x.name);
 }
 const notice=marketDays(eventDate(e),state.date);
 const profile=campProfile(f),fitness=campFitness(f,e.camps?.[f.id]);
 const risk=reviewClamp((profile.preferred-notice)*.4+(55-fitness)*.6+(50-f.hiddenPersonalityFactors.riskTolerance)*.25,0,65);
 if((notice<=7&&fitness<48)||socialHash('step-in|'+e.id+'|'+f.id)*100<risk)objections.push(f.name);
 return objections;
}
function signBackup(e,b,f,fee,purse){
 if(b&&[b.aid,b.bid].some(id=>Career.block(eventDayFighter(id),eventDate(e))))return 'Medical clearance is required.';
 if(!b||(!b.title&&!boutConcern(e,b))||b.result||bookingClosed(e)||b.backup?.status==='Preparing'||!backupEligible(e,b,f))return 'Choose an available same-division backup before weigh-in.';
 const no=backupConsent(e,b,f);
 if(no.length)return no.join(' and ')+' declined the proposed backup arrangement.';
 const quote=backupQuote(e,b,f);
 if(![fee,purse].every(Number.isSafeInteger)||fee<quote.fee||purse<quote.purse)return f.name+' requests '+money(quote.fee)+' for preparation and '+money(quote.purse)+' on activation.';
 if(state.cash<fee)return 'Insufficient funds for the preparation fee.';
 state.cash-=fee;e.backupFees=(e.backupFees||0)+fee;
 b.backup={forId:b.title?null:boutConcern(e,b).fighterId,id:f.id,fee,purse,accepted:state.date,status:'Preparing',approved:[b.aid,b.bid]};
 startCamp(e,f.id,[b.aid,b.bid]);return '';
}
function backupPanel(e,b,i){
 if(b.result||(!b.title&&!b.backup&&!boutConcern(e,b)))return '';
 const r=b.backup;
 if(r)return '<div class="backup-box"><strong>'+(b.title?'Championship backup':'Provisional replacement')+' · '+esc(r.status)+'</strong> · '+esc(eventDayFighter(r.id)?.name)+' · '+esc(fighterCardRanking(eventDayFighter(r.id)))+
 '<p>Preparation fee '+money(r.fee)+' paid · Activation purse '+money(r.purse)+'</p>'+(r.status==='Preparing'?campDisplay(e,r.id,true):'')+'</div>';
 if(bookingClosed(e))return '';
 const pool=state.fighters.filter(f=>backupEligible(e,b,f)).sort((a,c)=>a.name.localeCompare(c.name));
 return '<details class="backup-box"><summary>'+(b.title?'Assign backup fighter':'Negotiate provisional replacement')+'</summary><p class="muted">Both fighters must approve. The preparation fee is paid immediately and guaranteed. The activation purse is additional to normal contract pay.</p>'+
 '<div class="event-fields"><label>Backup fighter<select data-backup="'+i+'"><option value="">Select fighter</option>'+pool.map(f=>'<option value="'+f.id+'">'+esc(f.name)+' · '+esc(fighterCardRanking(f))+'</option>').join('')+'</select></label>'+
 '<label>Preparation fee ($)<input id="fee-'+i+'" type="number" min="0"></label><label>Activation purse ($)<input id="purse-'+i+'" type="number" min="0"></label><button data-sign-backup="'+i+'">Offer backup contract</button></div><div id="backup-reply-'+i+'" role="status"></div></details>';
}
function bindBackups(e){
 document.querySelectorAll('[data-risk-out]').forEach(btn=>btn.onclick=()=>{
  const b=e.bouts[btn.dataset.riskOut],c=boutConcern(e,b);
  if(c&&confirm('Confirm withdrawal and activate any approved replacement?')){withdrawFighter(e,b,c);plannerCheckpoint(e);save();render()}
 });
 document.querySelectorAll('[data-backup]').forEach(el=>{
  const i=el.dataset.backup,b=e.bouts[i];
  el.onchange=()=>{
   const f=eventDayFighter(el.value);if(!f)return;
   const q=backupQuote(e,b,f);$('fee-'+i).value=q.fee;$('purse-'+i).value=q.purse;
   $('backup-reply-'+i).textContent='Requested terms from '+f.name;
  };
  document.querySelector('[data-sign-backup="'+i+'"]').onclick=()=>{
   const error=signBackup(e,b,eventDayFighter(el.value),Number($('fee-'+i).value),Number($('purse-'+i).value));
   if(error){$('backup-reply-'+i).textContent=error;return}
   plannerCheckpoint(e);save();render();
  };
 });
}
function activateReserve(e,b,out){
 const r=b?.backup;
 if(!r||r.forId&&r.forId!==out||r.status!=='Preparing'||e.started||e.done||![b.aid,b.bid].includes(out)||!r.approved?.includes(out))return false;
 const f=eventDayFighter(r.id),other=out===b.aid?b.bid:b.aid,staying=eventDayFighter(other);
 if(!f||!staying||!r.approved.includes(other)||fighterIssue(staying,e)||fighterIssue(f,e,eventDate(e),true)||f.division!==(b.weightClass||staying.division)||e.weighInHeld&&!r.weighed)return false;
 const t=state.championships?.[championshipKey(eventPromotion(e),f.gender||'Male',f.division)];
 const interim=b.titleType==='interim'||String(t?.championId)===String(out);
 if(interim&&t?.interimChampionId!=null&&![other,f.id].includes(t.interimChampionId))return false;
 const published=publicCard(e).find(x=>fightKey(x)===fightKey(b)),clean=published&&!changedCard(e);
 syncCamps(e);
 state.cash-=r.purse;e.activationPaid=(e.activationPaid||0)+r.purse;
 r.status='Activated';r.withdrawn=out;r.activated=state.date;
 if(out===b.aid)b.aid=f.id;else b.bid=f.id;
 if(b.title){b.titleType=interim?'interim':'undisputed';b.rounds=5}
 b.extraFightGuarantees??={};delete b.extraFightGuarantees[out];
 b.acceptedOn={...b.acceptedOn,[f.id]:r.accepted};delete b.cornerRedId;
 for(const w of e.injuryWithdrawals||[])if(w.fighterId===out)w.resolved=true;
 syncCamps(e);
 if(published){
  const updated=publicationOf(e).bouts.find(x=>fightKey(x)===fightKey(b));
  if(clean)publishCard(e);
  else{
   Object.assign(published,updated);
   socialPost('News',e.publication.name+' · Replacement',f.name+' steps in against '+staying.name+'.',{key:'replacement-'+e.id+'-'+f.id});
   recordHype(e);
  }
 }
 sendInboxMessage({key:'reserve-'+e.id+'-'+f.id,sender:'Matchmaking',type:'Event',subject:'Backup activated · '+e.name,body:f.name+' will face '+staying.name+(b.title?' for the '+(interim?'interim ':'')+f.division+' title':'')+'. Activation purse paid '+money(r.purse)+'.'});
 log(f.name+' replaces '+eventDayFighter(out).name+' against '+staying.name+(b.title?' for the '+(interim?'interim ':'')+f.division+' title':'')+'.');
 return true;
}
function checkReserves(e){
 if(e.started||e.done)return;
 for(const b of e.bouts||[]){
  const r=b.backup;if(r?.status!=='Preparing')continue;
  const f=eventDayFighter(r.id);
  if(!f||fighterIssue(f,e,eventDate(e),true)||f.division!==(b.weightClass||eventDayFighter(b.aid)?.division)){
   delete b.backup;log('Backup unavailable for '+e.name+'. The preparation fee remains paid.');continue;
  }
  for(const id of [b.aid,b.bid])if(e.injuryWithdrawals?.some(w=>!w.resolved&&w.fighterId===id)||Career.block(eventDayFighter(id),eventDate(e))||eventDayFighter(id)?.unavailableUntil>eventDate(e)){activateReserve(e,b,id);break}
 }
}

function fighterIssue(f,e,date=eventDate(e),reserveCheck=false){
 if(!f||f.promotion!==state.player||f.status!=='Professional')return 'Outside professional roster';
 if(Career.block(f,date))return Career.block(f,date);
 if(!reserveCheck&&backupReserved(f))return 'Reserved as a championship backup';
 if(f.trainingInjury?.severity==='Serious'&&f.trainingInjury.until>date)return 'Training injury until '+shortDate(f.trainingInjury.until);
 if(f.withdrawalAbsence?.until>date)return f.withdrawalAbsence.reason+' until '+shortDate(f.withdrawalAbsence.until);
 if(f.unavailableUntil>date)return 'Medical Suspension until '+shortDate(f.unavailableUntil);
 if(f.careerBreak)return 'Career break';
 if(fighterOnMoraleBreak(f))return 'Taking time off after a loss';
 if(!state.contracts.some(c=>c.id===f.id&&c.fights>0))return 'No contracted fights remaining';
 const other=state.events.find(x=>x.id!==e.id&&!x.done&&(campOffer(x,f.id)||x.acceptedHold?.fighterId===f.id||eventNormalize(x).bouts.some(b=>b.aid===f.id||b.bid===f.id)));
 return other?'Committed to '+other.name+' · '+shortDate(eventDate(other)):'';
}
function fighterAvailable(f,e){return !fighterIssue(f,e)}
function pickerIssue(f,e,date){
 return fighterIssue(f,e,date)||(campOffer(e,f.id)?'Reserved by a pending offer':e.bouts.some(b=>[b.aid,b.bid].includes(f.id))?'Already on this card':e.acceptedHold?.fighterId===f.id?'Reserved as Fighter A':'');
}
function warningLabel(issue){
 return issue?'<span class="fight-warning"><svg width="19" height="18" viewBox="0 0 20 18" aria-hidden="true"><path fill="#ff555e" d="M10 0L20 18H0Z"/><path stroke="#240710" stroke-width="2" d="M10 5v7m0 1.5v2"/></svg>'+esc(issue)+'</span>':'<span class="good">Available on fight night</span>';
}
function refreshFighterWarnings(e,date){
 for(const card of document.querySelectorAll('[data-fighter-card]')){
  const f=state.fighters.find(x=>x.id===Number(card.dataset.fighterCard)),issue=pickerIssue(f,e,date);
  card.querySelector('.fight-status').innerHTML=warningLabel(issue);
  card.querySelectorAll('[data-pick-fighter]').forEach(btn=>btn.disabled=!!issue);
 }
}

// Event prestige is sporting significance; hype is public anticipation.
// All factors are normalized to 0–100 and use the agreed initial weights.
const EVENT_PRESTIGE_WEIGHTS={popularity:30,rankings:25,championship:25,promotion:10,milestone:5,venue:5};
const EVENT_HYPE_WEIGHTS={popularity:25,rankings:15,rivalry:15,social:15,championship:15,style:5,milestone:4,promotion:3,venue:3};
const EVENT_POSITION_MULTIPLIERS={'Main Event':3,'Co-Main Event':2,'Main Card':1,Preliminary:.6,'Early Prelims':.35};
function eventPromotion(e){return e?.promotion||state.player}
function eventNumber(e){
 if(Number.isInteger(e.eventSequence)&&e.eventSequence>0)return e.eventSequence;
 const promotion=eventPromotion(e),date=eventDate(e),other=(state.events||[]).filter(x=>x!==e&&String(x.id)!==String(e.id)&&eventPromotion(x)===promotion&&!x.cancelled&&!x.canceled);
 // Upcoming numbers are projections. Completed and started events are counted
 // separately from scheduled shows so cancellation doesn't consume a number.
 if(e.done||e.started)return other.filter(x=>(x.done||x.started)&&eventDate(x)<date).length+1;
 return other.filter(x=>x.done||x.started||eventDate(x)<date).length+1;
}
function eventMilestone(number){
 if(number===1)return {score:50,label:'First event'};
 if(number%100===0)return {score:100,label:number+'th event'};
 if(number%50===0)return {score:85,label:number+'th event'};
 if(number===25)return {score:60,label:'25th event'};
 if(number===10)return {score:30,label:'10th event'};
 return {score:0,label:''};
}
function eventVenueFactors(e){
 const capacity=reviewClamp(Math.log10(Math.max(500,Number(e.capacity)||500)/500)/2.1*100);
 const major=['Las Vegas','New York','Los Angeles','London','Paris','Tokyo','Toronto','Sydney','Mexico City','Rio de Janeiro','São Paulo','Abu Dhabi','Dubai','Singapore','Seoul'];
 const regional=['Manchester','Miami','Montreal','Melbourne','Berlin','Osaka','Auckland','Bangkok'];
 const market=major.includes(e.city)?100:regional.includes(e.city)?75:50;
 const venue=VENUE_CATALOG.find(v=>v.id===e.venueId);
 // In-game venue reputation tiers, not external claims about real arenas.
 const reputation=venue?.reputation??(Number(e.capacity)>=35000?95:Number(e.capacity)>=18000?85:Number(e.capacity)>=10000?65:40);
 const interest=['United States','Brazil','Japan','United Kingdom','Canada','Mexico','France','Australia','United Arab Emirates','South Korea'].includes(e.country)?90:65;
 return {capacity,market,reputation,interest,score:Math.round(.35*capacity+.30*market+.25*reputation+.10*interest)};
}
function eventRankValue(f){
 if(!f)return 0;
 const title=state.championships?.[championshipKey(f.promotion,f.gender||'Male',f.division)];
 if(String(title?.championId)===String(f.id))return 100;
 if(String(title?.interimChampionId)===String(f.id))return 94;
 const i=rankingPositions(f.promotion,f.gender||'Male',f.division).findIndex(id=>String(id)===String(f.id));
 return i<0?0:95-5*i;
}
function eventStyleAppeal(a,b){
 const x=ensureFightingStyle(a),y=ensureFightingStyle(b),strikers=['boxer','kickboxer','clinch','brawler'];
 if(strikers.includes(x)&&strikers.includes(y))return 85;
 if(x!==y&&((strikers.includes(x)&&['wrestler','submission'].includes(y))||(strikers.includes(y)&&['wrestler','submission'].includes(x))))return 78;
 if(x===y&&['wrestler','submission'].includes(x))return 50;
 return x===y?60:70;
}
function eventRatingWeighted(parts,weights){
 const base=Object.entries(weights).reduce((n,[k,w])=>n+reviewClamp(parts[k])*w/100,0);
 return Math.round(reviewClamp(base*(weights===EVENT_HYPE_WEIGHTS?1+(parts.local||0)/100:1)));
}
function eventRatingContext(e){
 const number=eventNumber(e),milestone=eventMilestone(number);
 return {number,milestone,promotion:reviewClamp(state.social?.fanbases?.[eventPromotion(e)]?.prestige??PROMOS[eventPromotion(e)]?.prestige??state.prestige??35),venue:eventVenueFactors(e).score};
}
function eventBoutFactors(e,b,context=eventRatingContext(e)){
 const a=eventDayFighter(b.aid),c=eventDayFighter(b.bid);
 if(!a||!c)return null;
 const pair=(reviewClamp(a.popularity)+reviewClamp(c.popularity))/2;
 return {local:localBout(e,b).hype,popularity:pair,rankings:(eventRankValue(a)+eventRankValue(c))/2,championship:b.title?(b.titleType==='interim'?75:100):0,
  rivalry:reviewClamp(rivalryIntensity(a,c)),social:reviewClamp(typeof s2Hype==='function'?s2Hype(a,c):0),style:eventStyleAppeal(a,c),milestone:context.milestone.score,promotion:context.promotion,venue:context.venue};
}
function eventRatings(e,force=false){
 // Old completed events have no historical prestige calculation; do not invent it.
 if(!force&&(e.eventDaySnapshot||e.eventDayFinancials)){
  const s=e.eventDaySnapshot||e.eventDayFinancials;
  return {eventPrestige:Number.isFinite(s.eventPrestige)?s.eventPrestige:null,hype:s.hype,number:s.eventNumber??eventNumber(e),milestone:eventMilestone(s.eventNumber??eventNumber(e))};
 }
 if(!force&&e.done)return {eventPrestige:null,hype:Number.isFinite(e.reviewPreHype)?e.reviewPreHype:null,number:eventNumber(e),milestone:eventMilestone(eventNumber(e))};
 const context=eventRatingContext(e),parts={},bouts=e.bouts||[];let total=0;
 for(const b of bouts){
  const f=eventBoutFactors(e,b,context);if(!f)continue;
  const weight=EVENT_POSITION_MULTIPLIERS[b.slot||'Main Card']??1;total+=weight;
  for(const [key,value] of Object.entries(f))parts[key]=(parts[key]||0)+value*weight;
 }
 for(const key of Object.keys(parts))parts[key]/=total;
 return {eventPrestige:total?eventRatingWeighted(parts,EVENT_PRESTIGE_WEIGHTS):0,hype:total?eventRatingWeighted(parts,EVENT_HYPE_WEIGHTS):0,number:context.number,milestone:context.milestone,parts};
}
function eventPrestigeStars(score){
 return Number.isFinite(score)?reviewStarsHTML(reviewStars(score)):'<span class="muted">Not recorded</span>';
}
function eventPublicity(e,kind,token){
 if(!e||!e.bouts?.length||typeof socialPost!=='function')return;
 const top=e.bouts.slice().sort((a,b)=>(EVENT_POSITION_MULTIPLIERS[b.slot]??1)-(EVENT_POSITION_MULTIPLIERS[a.slot]??1)).slice(0,2);
 for(const b of top){
  const a=eventDayFighter(b.aid),c=eventDayFighter(b.bid);if(!a||!c)continue;
  socialPost('News',a.name+' vs '+c.name+' — '+kind,'Public discussion continues around the matchup at '+e.name+'.',{key:'publicity-'+e.id+'-'+token+'-'+a.id+'-'+c.id,fighterIds:[a.id,c.id],promotion:eventPromotion(e)});
 }
}
function eventOfferPrestige(f,opponent,terms){
 const e=terms.event||state.events.find(x=>!x.done&&!x.started&&eventPromotion(x)===f.promotion&&eventDate(x)===terms.date);
 if(!e||!opponent)return null;
 const candidate={aid:f.id,bid:opponent.id,slot:terms.slot||'Main Card',title:!!terms.title,titleType:terms.titleType};
 const others=(e.bouts||[]).filter(b=>![b.aid,b.bid].some(id=>[f.id,opponent.id].includes(id))&&(!['Main Event','Co-Main Event'].includes(candidate.slot)||b.slot!==candidate.slot));
 return eventRatings({...e,bouts:[...others,candidate]},true).eventPrestige;
}

function forecast(e){
 eventNormalize(e);
 const ratings=eventRatings(e),hype=e.tickets&&!e.eventDaySnapshot?audienceHype(e):Number.isFinite(ratings.hype)?ratings.hype:0,eventPrestige=ratings.eventPrestige;
 const prestige=state.social?.fanbases?.[eventPromotion(e)]?.prestige??state.prestige??50,reach=Math.max(.45,Math.min(1.3,prestige/85));
 const eventFactor=Number.isFinite(eventPrestige)?1+(eventPrestige-50)/500:1;
 const attendance=(e.done||e.started)&&(e.tickets||e.eventDaySnapshot)?(e.tickets?.sold??e.eventDaySnapshot?.attendance??0):Math.max(e.tickets?.sold||0,ticketTarget(e,ticketMarket(e),e.ticketPrice));
 const inventory={...e,tickets:e.tickets?JSON.parse(JSON.stringify(e.tickets)):{sold:0,gross:0,refunds:0,price:e.ticketPrice,openingHype:hype}};
 sellSeats(inventory,attendance-inventory.tickets.sold);
 const gate=inventory.tickets.gross-inventory.tickets.refunds;
 const broadcastBase=(e.type==='PPV'?220000:90000)*reach;
 const broadcastDemand=hype*(e.type==='PPV'?4500:1400)*reach*eventFactor;
 const sponsorship=(20000+hype*1100)*reach*eventFactor;
 const revenue=gate+broadcastBase+broadcastDemand+sponsorship;
 const purses=e.bouts.reduce((n,b)=>n+[b.aid,b.bid].reduce((sum,id)=>{const c=state.contracts.find(x=>x.id===id);return sum+Number(c?.show||0)+Number(b.extraFightGuarantees?.[id]??0)+Number(c?.win||0)*.5},0),0);
 const costs=(e.activationPaid||0)+(e.backupFees||0)+e.venueCost+e.production+(e.staffing||0)+(e.security||0)+(e.insurance||0)+(e.logistics||0)+e.marketing+e.bonuses+purses+(e.extraMarketing||0);
 return {hype,eventPrestige,eventNumber:ratings.number,milestone:ratings.milestone,attendance,revenue,purses,costs,net:revenue-costs,ticketRevenue:gate,broadcastRevenue:broadcastBase+broadcastDemand,sponsorship};
}

function fighterBioHTML(id){
 const f=state.fighters.find(x=>x.id===Number(id));if(!f)return '<p class="muted">Select a fighter to view their profile.</p>';
 const c=state.contracts.find(x=>x.id===f.id);
 const record=f.status==='Amateur'?(f.amateurWins||0)+'-'+(f.amateurLosses||0)+' amateur':(f.wins||0)+'-'+(f.losses||0)+' professional';
 const items=[['Nationality',f.nationality||'Unknown'],['Gender',f.gender||'Male'],['Division',f.division],['Fighting style',FIGHTING_STYLES[ensureFightingStyle(f)].label],['Age',f.age],['Record',record],['Promotion',f.promotion],['Ability',f.skill],['Potential',f.potential],['Popularity',f.popularity],['Recent form',f.form??'Not available'],['Heavy stoppage losses',f.heavyLosses||0],['Development range',potentialRange(f)],['Contract fights remaining',c?c.fights:'No active contract'],['Medical availability',Career.block(f)||(f.unavailableUntil>state.date?'Unavailable until '+shortDate(f.unavailableUntil):'Available')]];
 const gym=ensureFighterGym(f),loyalty=Math.max(0,Math.min(100,Math.round(Number(f.gymLoyalty)||0)));
 const gymPanel='<h3 style="margin:18px 0 10px">Gym</h3><div class="event-fields"><div class="feed"><span class="muted">Gym</span><strong>'+esc(gym.name)+'</strong></div><div class="feed"><span class="muted">Gym Loyalty</span><div style="min-width:140px;width:55%;text-align:right"><strong>'+loyalty+'/100</strong><div role="meter" aria-label="Gym Loyalty" aria-valuemin="0" aria-valuemax="100" aria-valuenow="'+loyalty+'" style="height:8px;border-radius:6px;background:var(--line);margin-top:7px;overflow:hidden"><div style="width:'+loyalty+'%;height:100%;background:'+(loyalty<20?'#dc2626':loyalty<40?'#f97316':loyalty<60?'#eab308':loyalty<80?'#84cc16':'#15803d')+';border-radius:6px"></div></div></div></div></div>';
 const availableDivisions=divisionSteps(f),divisionIndex=availableDivisions.indexOf(f.division);
 const canChangeDivision=f.promotion===state.player&&!state.events.some(e=>!e.done&&((e.bouts||[]).some(b=>b.aid===f.id||b.bid===f.id)||e.aid===f.id||e.bid===f.id));
 const divisionControl=canChangeDivision?'<div class="row" style="margin:10px 0"><label>Change division <select data-change-division="'+f.id+'"><option value="">Choose adjacent division</option>'+[availableDivisions[divisionIndex-1],availableDivisions[divisionIndex+1]].filter(Boolean).map(d=>'<option value="'+esc(d)+'">'+esc(d)+'</option>').join('')+'</select></label></div>':'';
 const attributes=Career.effective(f);
 const bar=value=>'<div style="height:6px;border-radius:5px;background:var(--line);margin-top:6px;overflow:hidden"><div style="width:'+value+'%;height:100%;background:var(--accent)"></div></div>';
 const attributePanel='<h3 style="margin:18px 0 10px">Fighter Attributes</h3><div class="fighter-attribute-groups">'+attributeGroups(f,attributes).map(g=>'<details class="panel fighter-attribute-group" style="margin-bottom:10px;padding:14px"><summary style="cursor:pointer;list-style:none"><strong>'+esc(g.label)+'</strong><strong style="float:right;margin-right:10px">'+g.rating+'</strong>'+bar(g.rating)+'</summary><div class="event-fields" style="margin-top:12px">'+(g.disciplines?g.disciplines.map(d=>'<details style="padding:10px;border:1px solid var(--line);border-radius:8px;margin-bottom:8px"><summary style="cursor:pointer"><strong>'+esc(d.label)+'</strong> <span class="muted">('+Math.round(d.weight*100)+'% of Grappling)</span><strong style="float:right">'+d.rating+'</strong>'+bar(d.rating)+'</summary><div class="event-fields" style="margin-top:10px">'+d.skills.map(([key,label])=>'<div class="feed"><span class="muted">'+esc(label)+'</span><div><strong>'+attributes[key]+'</strong>'+bar(attributes[key])+'</div></div>').join('')+'</div></details>').join(''):g.skills.map(([key,label])=>'<div class="feed"><span class="muted">'+esc(label)+'</span><div><strong>'+attributes[key]+'</strong>'+bar(attributes[key])+'</div></div>').join(''))+'</div></details>').join('')+'</div>';
 const hiddenPanel=showHiddenAttributes()?'<h3 style="margin:18px 0 10px">Hidden Attributes · Testing</h3>'+HIDDEN_TENDENCY_GROUPS.map(([group,entries])=>'<details class="panel" style="margin-bottom:10px"><summary>'+esc(group)+'</summary><div class="event-fields">'+entries.map(([key,label])=>'<div class="feed"><span class="muted">'+esc(label)+'</span><div><strong>'+ensureFighterTendencies(f)[key]+'</strong>'+bar(ensureFighterTendencies(f)[key])+'</div></div>').join('')+'</div></details>').join(''):'';
 return '<h3 style="margin:0 0 10px">'+esc(f.name)+'</h3><div class="event-fields">'+items.map(([label,value])=>'<div class="feed"><span class="muted">'+esc(label)+'</span><div><strong>'+esc(String(value))+'</strong></div></div>').join('')+'</div>'+gymPanel+divisionControl+attributePanel+hiddenPanel+(f.promotion===state.player?'<details class="feed"><summary>Injury History</summary>'+Career.report(f)+'</details>':'');
}


const TECHNIQUE_GROUPS={
 Boxing:['Jab','Rear cross','Lead hook','Rear hook','Uppercut','Overhand','Body hook','Shovel hook'],
 Kicking:['Inside leg kick','Outside leg kick','Calf kick','Body kick','Head kick','Teep','Side kick','Spinning back kick'],
 Clinch:['Clinch knee','Flying knee','Intercepting knee','Short elbow','Horizontal elbow','Upward elbow','Spinning elbow','Collar tie','Underhook control','Overhook control','Muay Thai plum','Wrist control','Cage pressure'],
 Wrestling:['Single-leg takedown','Double-leg takedown','High crotch','Ankle pick','Body-lock trip','Mat return','Sprawl'],
 Grappling:['Guard pass','Sweep','Reversal','Scramble','Back take','Hip escape','Half guard escape','Back escape','Ground strikes'],
 Submissions:['Rear-naked choke','Guillotine choke','Triangle choke','Arm triangle','D’Arce choke','Anaconda choke','North-south choke','Armbar','Kimura','Americana','Kneebar','Heel hook','Straight ankle lock'],
 Defence:['Parry','Slip','Roll','Kick check','Frame','Hand fighting','Submission escape']
};
const TECHNIQUE_OVERRIDES={
 'Alex Pereira':{'Lead hook':[98,96],'Calf kick':[97,96],'Jab':[85,78],'Rear cross':[92,85],'Uppercut':[79,58],'Overhand':[87,64],'Body hook':[84,72],'Shovel hook':[76,42],'Double-leg takedown':[52,18]},
 'Sean Strickland':{'Jab':[96,98],'Rear cross':[88,85],'Teep':[88,91],'Lead hook':[78,65],'Parry':[94,94]},
 'Charles Oliveira':{'Rear-naked choke':[98,95],'Guillotine choke':[97,96],'Triangle choke':[96,88],'Armbar':[95,85],'Body kick':[87,82]},
 'Islam Makhachev':{'Body-lock trip':[97,96],'Arm triangle':[97,92],'Mat return':[96,91],'Single-leg takedown':[95,90]},
 'Merab Dvalishvili':{'Single-leg takedown':[96,98],'Double-leg takedown':[96,98],'Mat return':[97,98]},
 'Khamzat Chimaev':{'Double-leg takedown':[98,98],'Mat return':[97,96],'Rear-naked choke':[96,94]},
 'Max Holloway':{'Jab':[94,96],'Rear cross':[94,94],'Body hook':[94,92]},
 'Ilia Topuria':{'Lead hook':[96,94],'Rear cross':[96,94],'Body hook':[95,91]},
 'Israel Adesanya':{'Calf kick':[94,91],'Body kick':[95,91],'Rear cross':[94,89],'Slip':[95,94]},
 'Valentina Shevchenko':{'Body kick':[95,92],'Head kick':[95,87],'Body-lock trip':[92,85]},
 'Zhang Weili':{'Body kick':[92,87],'Double-leg takedown':[91,85],'Ground strikes':[94,92]}
};
function ensureTechniqueProfile(f){
 const profile=f.techniqueProfile||(f.techniqueProfile={});const style=String(ensureFightingStyle(f)).toLowerCase(),t=ensureFighterTendencies(f),skill=Number(f.skill)||60;
 const clamp=n=>Math.max(0,Math.min(100,Math.round(n)));
 const hash=k=>{let h=2166136261;for(const c of String(f.id)+'|'+f.name+'|'+k)h=Math.imul(h^c.charCodeAt(0),16777619);return (h>>>0)/4294967295};
 const tendencies={Boxing:(t.volume+t.counterstriking)/2,Kicking:t.kicking,Clinch:t.clinchPreference,Wrestling:t.takedownDrive,Grappling:(t.scrambling+t.groundAndPound)/2,Submissions:t.submissionHunting,Defence:t.defensiveMovement};
 for(const [group,names] of Object.entries(TECHNIQUE_GROUPS))for(const name of names){
 if(profile[name]&&Number.isFinite(profile[name].proficiency)&&Number.isFinite(profile[name].preference))continue;
 const affinity=Number(tendencies[group])||50,rare=/spinning|flying|heel hook|kneebar|north-south|ankle pick|shovel/.test(name.toLowerCase())?15:0;
 const override=TECHNIQUE_OVERRIDES[f.name]?.[name];
 profile[name]={proficiency:override?override[0]:clamp(skill*.78+affinity*.22+(hash(name)-.5)*28-rare),preference:override?override[1]:clamp(affinity+(hash(name+'pref')-.5)*36-rare),basis:override?'Individual gameplay estimate':f.realFighter?'Provisional style estimate':'Generated'};
 }return profile;
}
function techniqueLevel(n){return n>=95?'World-class':n>=85?'Elite':n>=75?'Advanced':n>=65?'Proficient':n>=50?'Competent':n>=35?'Developing':n>=20?'Limited':n>0?'Rudimentary':'Untrained'}
function techniquePreference(n){return n>=90?'Signature':n>=70?'Preferred':n>=30?'Situational':'Rare'}
function techniqueBioHTML(f){
 const p=ensureTechniqueProfile(f),signed=f.promotion===state.player,scout=Number(f.scouted)||0;
 const visible=(n,v)=>signed||scout>=2||(scout===1&&v.preference>=70)||(!scout&&v.preference>=90&&v.basis==='Individual gameplay estimate');
 const entries=Object.entries(p).filter(([n,v])=>visible(n,v));
 const sig=entries.filter(([n,v])=>v.preference>=90).sort((a,b)=>b[1].proficiency-a[1].proficiency).slice(0,5);
 const color=n=>n>=95?'var(--accent)':n>=85?'var(--good)':n>=65?'#80aadd':n>=50?'#d5b16b':'var(--bad)';
 const val=(n,label)=>'<span style="color:'+color(n)+'">'+(signed?n:label(n))+'</span>';
 return '<div class="notice">'+(f.realFighter?'Gameplay assessments; unverified techniques use provisional style estimates.':'Generated individual technique profile.')+'</div><h3 style="margin-top:14px">Signature techniques</h3><p>'+ (sig.map(([n])=>esc(n)).join(' · ')||'Not yet identified')+'</p><h3>Technical overview</h3>'+Object.entries(TECHNIQUE_GROUPS).map(([group,names])=>{const rows=names.filter(n=>visible(n,p[n]));if(!rows.length)return '<details><summary>'+group+'</summary><p class="muted">Further scouting required.</p></details>';return '<details style="border-bottom:1px solid var(--line);padding:10px 0"><summary style="cursor:pointer;font-weight:700">'+group+'</summary><table><thead><tr><th>Technique</th><th>Proficiency</th><th>Preference</th></tr></thead><tbody>'+rows.map(n=>'<tr><td>'+esc(n)+'</td><td>'+val(p[n].proficiency,techniqueLevel)+'</td><td>'+val(p[n].preference,techniquePreference)+'</td></tr>').join('')+'</tbody></table></details>'}).join('');
}

const ROSTER_BIO_TABS=[['information','Information'],['attributes','Attributes'],['techniques','Techniques'],['personality','Personality'],['training','Training'],['relationships','Relationships'],['history','Fight History'],['injuries','Injury History'],['career','Career'],['contract','Contract']];
function fighterRelationshipProfile(f){
 if(f.promotion!==state.player)return '';
 const morale=Math.round(Number(ensurePersonalityStates(f).morale||50));
 const promotion=typeof promotionTrust==='function'?promotionTrust(f):0;
 const manager=typeof managementTrust==='function'?managementTrust(f):0;
 const related=state.fighters.filter(x=>x.id!==f.id&&x.promotion===f.promotion&&typeof fighterRelationship==='function'&&Math.abs(fighterRelationship(f,x))>=25).sort((a,b)=>Math.abs(fighterRelationship(f,b)-50)-Math.abs(fighterRelationship(f,a)-50)).slice(0,6);
 return '<section class="panel" style="margin-top:14px"><h3>Morale & Relationships</h3><div class="roster-bio-facts">'+[['Morale',morale+'/100'],['Promotion relationship',relationshipText(promotion)],['Management trust',relationshipText(manager)]].map(([k,v])=>'<div class="roster-bio-fact"><span class="muted">'+esc(k)+'</span><strong>'+esc(String(v))+'</strong></div>').join('')+'</div><h4>Fighter relationships</h4>'+(related.length?related.map(x=>'<div class="feed">'+esc(x.name)+' · '+esc(fighterRelationshipStatus(f,x))+' ('+fighterRelationship(f,x)+')</div>').join(''):'<div class="muted">No significant relationships recorded yet.</div>')+'</section>';
}
function relationshipText(value){
 const n=Math.max(0,Math.min(100,Number(value)||0));
 return n<=15?'Hostile':n<=35?'Dislike':n<=64?'Neutral':n<=84?'Positive':'Friends';
}
function rosterBioTabContent(f,tab){
 if(tab==='injuries')return Career.report(f);
 if(tab==='training')return gymProfile(f);
 if(tab==='techniques')return techniqueBioHTML(f);
 const c=(state.contracts||[]).find(x=>x.id===f.id);
 const rows=entries=>'<div class="roster-bio-facts">'+entries.map(([k,v])=>'<div class="roster-bio-fact"><span class="muted">'+esc(k)+'</span><strong>'+(k==='Loyalty'&&tab==='personality'?v:esc(v==null||v===''?'Not recorded':String(v)))+'</strong></div>').join('')+'</div>';
 const bar=n=>'<div class="bar"><i style="width:'+Math.max(0,Math.min(100,Number(n)||0))+'%"></i></div>';
 if(tab==='information')return rows([['Name',f.name],['Nationality',f.nationality],['Age',f.age],['Gender',f.gender],['Height',f.height],['Weight',f.weight],['Reach',f.reach],['Division',f.division],['Promotion',f.promotion],['Professional status',f.status],['Fighting style',FIGHTING_STYLES[ensureFightingStyle(f)]?.label],['Gym',ensureFighterGym(f).name],['Record',f.status==='Amateur'?((f.amateurWins||0)+'-'+(f.amateurLosses||0)+' amateur'):((f.wins||0)+'-'+(f.losses||0)+'-'+(f.draws||0)+' ('+(f.noContests||0)+' NC)')]])+(f.promotion===state.player?'<div class="row" style="margin-top:16px"><label>Home city<input data-home-city="'+f.id+'" value="'+esc(f.homeCity||f.hometown||'')+'" maxlength="60" placeholder="Optional"></label><label>Change division <select data-change-division="'+f.id+'"><option value="">Select adjacent division</option>'+divisionSteps(f).filter(d=>Math.abs(divisionSteps(f).indexOf(d)-divisionSteps(f).indexOf(f.division))===1).map(d=>'<option>'+esc(d)+'</option>').join('')+'</select></label></div>':'');
 if(tab==='relationships'){
  const r=typeof relationshipStore==='function'?relationshipStore():{fighters:{},promotions:{},management:{}};
  const morale=Math.round(Number(ensurePersonalityStates(f).morale??50));
  const promotion=typeof promotionTrust==='function'?promotionTrust(f):0;
  const management=typeof managementTrust==='function'?managementTrust(f):0;
  const peers=state.fighters.filter(x=>x.id!==f.id&&typeof fighterRelationship==='function'&&fighterRelationshipStatus(f,x)!=='Neutral')
   .sort((a,b)=>Math.abs(fighterRelationship(f,b))-Math.abs(fighterRelationship(f,a)));
  const rivals=state.social?.rivalries||{};
  const rivalRows=Object.values(rivals).filter(x=>x.ids?.some(id=>String(id)===String(f.id))&&x.value>0)
   .sort((a,b)=>b.value-a.value).map(x=>{const other=state.fighters.find(g=>x.ids.some(id=>String(id)===String(g.id))&&g.id!==f.id);
    return other?'<div class="feed"><strong>'+esc(other.name)+'</strong> <span class="pill">Rivalry '+Math.round(x.value)+'/100</span><div class="muted">'+esc(x.reason||'Active rivalry')+'</div></div>':''}).join('');
  const peerRows=peers.map(x=>{const relation=r.fighters?.[typeof fighterPairKey==='function'?fighterPairKey(f,x):'']||{};
   return '<div class="feed"><strong>'+esc(x.name)+'</strong> <span class="pill">'+esc(fighterRelationshipStatus(f,x))+'</span><div class="muted">'+esc(relation.reason||'Relationship developed over time')+'</div></div>'}).join('');
  return '<h3>Promotion & Management</h3>'+rows([['Morale',morale+'/100'],['Promotion relationship',relationshipText(promotion)],['Management trust',relationshipText(management)]])+
   '<h3 style="margin-top:18px">Fighter Relationships</h3>'+(peerRows||'<div class="empty">No significant friendships or disagreements recorded yet.</div>')+
   '<h3 style="margin-top:18px">Active Rivalries</h3>'+(rivalRows||'<div class="empty">No active rivalries.</div>')+
   '<p class="muted" style="margin-top:12px">Friendships can reduce fight acceptance. Rivalries may end after a decisive result or intensify following a close decision.</p>';
 }
 if(tab==='attributes'){const a=Career.effective(f);return '<div class="roster-bio-attribute-groups">'+attributeGroups(f,a).map(g=>'<details class="panel" style="padding:12px"><summary><strong>'+esc(g.label)+'</strong><span>'+g.rating+'</span></summary>'+bar(g.rating)+'<div class="roster-bio-facts">'+(g.disciplines?g.disciplines.flatMap(d=>d.skills):g.skills).map(([key,label])=>'<div class="roster-bio-fact"><span>'+esc(label)+'</span><strong>'+a[key]+'</strong>'+bar(a[key])+'</div>').join('')+'</div></details>').join('')+'</div>';}
 if(tab==='personality'){
  const scores=ensureFighterPersonality(f);
  const loyalty=Math.max(0,Math.min(100,Math.round(Number(f.gymLoyalty)||0)));
  const color=loyalty<20?'#dc2626':loyalty<40?'#f97316':loyalty<60?'#eab308':loyalty<80?'#84cc16':'#15803d';
  const loyaltyMeter='<span style="display:inline-flex;align-items:center;gap:8px"><span>'+esc(personalityDescription('loyalty',scores.loyalty))+'</span><span role="meter" aria-label="Gym loyalty" aria-valuemin="0" aria-valuemax="100" aria-valuenow="'+loyalty+'" title="Current gym loyalty: '+loyalty+'/100" style="display:inline-block;width:76px;height:6px;background:var(--line);border-radius:5px;overflow:hidden"><span style="display:block;width:'+loyalty+'%;height:100%;background:'+color+'"></span></span></span>';
  const labels=[['Professionalism','professionalism'],['Temperament','temperament'],['Ambition','ambition'],['Loyalty','loyalty'],['Adaptability','adaptability'],['Resilience','resilience'],['Confidence','confidence']];
  const values=labels.map(([name,key])=>[name,key==='loyalty'?loyaltyMeter:personalityDescription(key,scores[key])]);
  const states=ensurePersonalityStates(f);const stateLabel=n=>n>=80?'Very high':n>=65?'High':n>=40?'Balanced':n>=25?'Low':'Very low';
  values.push(['Morale',stateLabel(states.morale)],['Current Confidence',stateLabel(states.confidence)]);
  if(f.moraleRecoveryBreak)values.push(['Recovery Break','Taking time off until morale and confidence recover']);
  const recent=(states.moraleHistory||[]).slice(-4).reverse();const history=recent.length?'<h4 style="margin:14px 0 6px">Recent morale changes</h4>'+recent.map(x=>'<div class="feed"><span>'+esc(x.reason)+'</span><span class="muted">'+esc(x.date)+' · '+(x.change>0?'Morale improved':x.change<0?'Morale declined':'No change')+'</span></div>').join(''):'';
  return rows(values)+history+'<p class="muted" style="margin-top:14px">Morale and current confidence are temporary states. Underlying personality ratings remain hidden. Gym loyalty reflects the current gym relationship.</p>';
 }
 if(tab==='history'){
 const recorded=(Array.isArray(f.fightHistory)?f.fightHistory:[]).filter(x=>x&&typeof x==='object');
 const simulated=(Array.isArray(f.potentialHistory)?f.potentialHistory:[]).filter(x=>x&&typeof x.won==='boolean').map(x=>({date:x.date,opponent:x.opponent,result:x.won?'Win':'Loss',method:(x.result||'').replace(/^(Win|Loss) by /,''),source:'MMA Manager'}));
 const fights=[...recorded,...simulated].filter((x,i,arr)=>arr.findIndex(y=>y.date===x.date&&y.opponent===x.opponent&&y.result===x.result)===i).sort((x,y)=>String(y.date||'').localeCompare(String(x.date||'')));
 return '<h3>Fight record</h3>'+rows([['Professional wins',f.wins||0],['Professional losses',f.losses||0],['Draws',f.draws||0],['No contests',f.noContests||0],['Amateur wins',f.amateurWins||0],['Amateur losses',f.amateurLosses||0]])+'<h3 style="margin-top:20px">Entertainment reviews</h3>'+Career.archiveHTML(f)+reviewHistoryHTML(f)+'<h3 style="margin-top:20px">Recent fights</h3>'+(fights.length?'<div class="roster-bio-history">'+fights.slice(0,15).map(x=>'<div class="feed"><div class="row"><strong>'+esc(x.result||x.outcome||'Result unavailable')+' vs '+esc(x.opponent||x.opponentName||'Unknown')+'</strong><span class="muted">'+esc(x.date||'Date unavailable')+'</span></div><div class="muted">'+esc([x.event,x.method,x.round?'Round '+x.round:null,x.source].filter(Boolean).join(' · '))+'</div></div>').join('')+'</div>':f.med?.archive?.length?'':'<p class="muted">No individually documented bouts yet. The professional record is available above, but historic opponents and results must be verified before they are added.</p>');
}
 if(tab==='contract')return rows([['Contract status',c?'Active':'No active contract'],['Promotion',f.promotion],['Fights remaining',c?c.fights:'—'],['Show purse',c?money(c.show):'—'],['Win bonus',c?money(c.win):'—'],['Contract duration (weeks)',c?c.weeks:'—'],['Weeks remaining',c?Math.max(0,c.weeks-(now()-c.start)):'—']]);
 return rows([['Promotion',f.promotion],['Ranking',typeof fighterCardRanking==='function'?fighterCardRanking(f):'Not ranked'],['Ability',f.skill],['Potential range',potentialRange(f)],['Popularity',f.popularity],['Recent form',f.form],['Heavy stoppage losses',f.heavyLosses||0],['Medical status',Career.block(f)||(f.unavailableUntil>state.date?'Unavailable until '+shortDate(f.unavailableUntil):'Available')],['Gym',ensureFighterGym(f).name]]);
}
function rosterFighterBioHTML(id,tab='information'){
 const f=state.fighters.find(x=>x.id===Number(id));if(!f)return '<p class="muted">Fighter unavailable.</p>';
 const selected=ROSTER_BIO_TABS.some(x=>x[0]===tab)?tab:'information';
 return '<div class="roster-bio-heading"><h3>'+esc(f.name)+'</h3><span class="pill">'+esc(f.division)+'</span></div><div class="roster-bio-tabs" role="tablist" aria-label="Fighter profile sections">'+ROSTER_BIO_TABS.map(([key,label])=>'<button type="button" role="tab" data-roster-bio-tab="'+key+'" aria-selected="'+(key===selected)+'" class="'+(key===selected?'active':'')+'">'+label+'</button>').join('')+'</div><div class="roster-bio-tab-panel" role="tabpanel">'+rosterBioTabContent(f,selected)+'</div>';
}
document.addEventListener('change',ev=>{
 const field=ev.target.closest('[data-home-city]');if(!field)return;
 const f=eventDayFighter(field.dataset.homeCity);
 if(f&&f.promotion===state.player){f.homeCity=field.value.trim().slice(0,60);save()}
});
function bindRosterBioTabs(panel,id){
 const content=panel.querySelector('.roster-bio-content');if(!content)return;
 content.addEventListener('click',event=>{const btn=event.target.closest('[data-roster-bio-tab]');if(!btn)return;content.innerHTML=rosterFighterBioHTML(id,btn.dataset.rosterBioTab);content.querySelector('[data-roster-bio-tab="'+btn.dataset.rosterBioTab+'"]')?.focus();});
}
function showFighterBio(id,target){
 const el=document.getElementById(target);if(!el)return;
 const f=state.fighters.find(x=>x.id===Number(id));
 if(!f){el.innerHTML='<span class="muted">No fighter selected</span>';return}
 const details=[['Division rank',eventDayCornerSnapshot(f).rank],['Gender',f.gender||'Male'],['Division',f.division],['Fighting Style',FIGHTING_STYLES[ensureFightingStyle(f)]?.label||'Unknown'],['Age',f.age],['Record',(f.wins||0)+'-'+(f.losses||0)+' professional'],['Ability',f.skill??'—'],['Popularity',f.popularity??'—']];
 el.innerHTML='<strong style="display:block;margin-bottom:12px">'+fighterFlag(f)+' '+esc(f.name)+'</strong><div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:0 14px">'+details.map(([label,value])=>'<div style="padding:9px 0;border-bottom:1px solid rgba(130,150,170,.12);min-width:0"><div class="muted" style="font-size:12px">'+esc(label)+'</div><strong>'+esc(String(value))+'</strong></div>').join('')+'</div>';
}
document.addEventListener('change',event=>{const control=event.target.closest('[data-change-division]');if(!control||!control.value)return;if(!changeFighterDivision(control.dataset.changeDivision,control.value))alert('Only unbooked fighters without a belt can move to an adjacent division.');});


function eventFighterCards(roster,e){
 return '<div class="event-fighter-browser"><div class="event-selected-profiles"><section class="notice"><strong>Fighter A</strong><div id="fighterBioA">Choose from the roster below.</div></section><section class="notice"><strong>Fighter B</strong><div id="fighterBioB">Choose from the roster below.</div></section></div><div class="row"><h3>Choose Fighters</h3><input id="eventFighterSearch" type="search" placeholder="Search fighters or divisions" aria-label="Search fighters"></div><p class="muted">Select Fighter A, then Fighter B from the list below. A compact selection summary appears above.</p><div class="event-fields"><label>Gender<select id="eventFilterGender"><option value="">All genders</option><option value="Male">Male</option><option value="Female">Female</option></select></label><label>Weight class<select id="eventFilterDivision"><option value="">All divisions</option>'+Array.from(new Set(roster.map(f=>f.division))).sort().map(d=>'<option value="'+esc(d)+'">'+esc(d)+'</option>').join('')+'</select></label><label>Sort by<select id="eventFighterSort"><option value="name">Name (A–Z)</option><option value="ability">Ability (highest)</option><option value="popularity">Popularity (highest)</option><option value="ageAsc">Age (youngest)</option><option value="ageDesc">Age (oldest)</option><option value="wins">Wins (most)</option></select></label><button type="button" id="eventResetFilters">Reset filters</button></div><div class="row"><label class="hide-unavailable"><input type="checkbox" id="hideUnavailable"> Hide unavailable fighters</label><div class="muted" id="eventFighterCount" aria-live="polite"></div></div><input type="hidden" id="newFightA"><input type="hidden" id="newFightB"><div class="event-fighter-grid" id="eventFighterGrid">'+roster.map(f=>{const issue=pickerIssue(f,e),disabled=issue?' disabled':'';return '<article class="event-fighter-card" data-fighter-card="'+f.id+'" data-gender="'+esc(f.gender||'Male')+'" data-division="'+esc(f.division)+'" data-name="'+esc(f.name.toLowerCase())+'" data-ability="'+Number(f.skill||0)+'" data-popularity="'+Number(f.popularity||0)+'" data-age="'+Number(f.age||0)+'" data-wins="'+Number(f.wins||0)+'" data-search="'+esc((f.name+' '+(f.gender||'Male')+' '+f.division+' '+f.nationality).toLowerCase())+'"><div class="row"><strong>'+fighterFlag(f)+' '+esc(f.name)+'</strong><span class="pill">'+esc(eventDayCornerSnapshot(f).rank)+'</span></div><div class="muted">'+esc(f.division)+' · Age '+f.age+' · '+(f.wins||0)+'-'+(f.losses||0)+' PRO</div><div class="event-fighter-metrics"><span>Ability <strong>'+f.skill+'</strong></span><span>Popularity <strong>'+f.popularity+'</strong></span></div><div class="muted">Form: '+esc(String(f.form??'N/A'))+'</div>'+prepBar('Fitness',campFitness(f,e.camps?.[f.id]))+'<div class="fight-status">'+warningLabel(issue)+'</div><div class="actions"><button'+disabled+' data-pick-fighter="'+f.id+'" data-side="A">Select A</button><button'+disabled+' data-pick-fighter="'+f.id+'" data-side="B">Select B</button></div></article>'}).join('')+'</div></div>';
}
function updateFightWeightChoice(){
 const a=state.fighters.find(f=>f.id===Number($('newFightA')?.value)),b=state.fighters.find(f=>f.id===Number($('newFightB')?.value));
 const box=$('fightWeightChoice'),select=$('newFightWeight'),note=$('fightWeightNote');if(!box||!select)return;
 if(!a||!b||a.division===b.division){box.style.display='none';select.innerHTML='';return}
 const classes=divisionSteps(a),ai=classes.indexOf(a.division),bi=classes.indexOf(b.division);
 if(ai<0||bi<0||Math.abs(ai-bi)!==1){box.style.display='none';return}
 const previous=select.value;select.innerHTML=[a.division,b.division].map(d=>'<option value="'+esc(d)+'">'+esc(d)+'</option>').join('');
 select.value=[a.division,b.division].includes(previous)?previous:classes[Math.max(ai,bi)];
 box.style.display='block';
 const mover=[a,b].find(f=>f.division!==select.value),mode=$('divisionMoveMode'),label=$('divisionMoveName');
 if(mode&&mover){const key=mover.id+'|'+select.value;if(mode.dataset.moveKey!==key){mode.value='one-off';mode.dataset.moveKey=key}const hold=eventSelected()?.acceptedHold;mode.disabled=hold?.fighterId===mover.id;if(mode.disabled)mode.value=hold.permanentMoveId===mover.id?'permanent':'one-off';if(label)label.textContent=mover.name+' — division change';}
 const cutting=[a,b].filter(f=>classes.indexOf(f.division)>classes.indexOf(select.value));
 note.textContent=cutting.length?cutting.map(f=>f.name).join(' and ')+' will need extra preparation time to cut down to '+select.value+'.':'Neither fighter needs to cut down a weight class.';
}
function requiredBelt(a,b){
 const labels=[a,b].filter(Boolean).map(holderLabel);
 return labels.includes('Champion')?'undisputed':labels.includes('Interim champion')?'interim':'';
}
function requireDefence(terms,a,b){
 const type=requiredBelt(a,b);
 if(!type)return '';
 if(a.division!==b.division||(a.gender||'Male')!==(b.gender||'Male')||terms.weightClass&&terms.weightClass!==a.division)
  return 'Champions must defend in their own division. Choose a same-division opponent.';
 Object.assign(terms,{title:true,titleType:type,rounds:5,weightClass:a.division});
 return '';
}
function protectCard(e){
 if(e.done)return '';
 for(const bout of e.bouts||[]){
  if(bout.result||bout.review)continue;
  const a=eventDayFighter(bout.aid),b=eventDayFighter(bout.bid);
  if(!a||!b||!requiredBelt(a,b))continue;
  const problem=requireDefence(bout,a,b);
  if(problem)return a.name+' vs '+b.name+' — '+problem;
  const published=e.publication?.bouts?.find(x=>fightKey(x)===fightKey(bout));
  if(published)requireDefence(published,a,b);
 }
 return '';
}
function lockDefenceControls(){
 const check=$('newFightTitle'),type=$('newFightTitleType'),rounds=$('newFightRounds');
 if(!check||!type||!rounds)return;
 const hold=eventSelected()?.acceptedHold;
 const required=requiredBelt(...['A','B'].map(side=>eventDayFighter($('newFight'+side)?.value)));
 if(required){
  check.dataset.forced='1';check.checked=true;type.value=required;rounds.value='5';
 }else if(check.dataset.forced){
  delete check.dataset.forced;check.checked=!!hold?.title;type.value=hold?.titleType||'undisputed';
  rounds.value=hold?.rounds||($('newFightSlot').value==='Main Event'?'5':'3');
 }
 check.disabled=rounds.disabled=!!(required||hold);
 type.disabled=check.disabled||!check.checked;
 if($('defenceHint'))$('defenceHint').textContent=required?'Mandatory championship fight · 5 rounds · Same division only':'';
}
function bindFighterCards(){
 const filterFighters=()=>{
 const q=($('eventFighterSearch')?.value||'').trim().toLowerCase(),gender=$('eventFilterGender')?.value||'',division=$('eventFilterDivision')?.value||'',sort=$('eventFighterSort')?.value||'name';
 const grid=$('eventFighterGrid');if(!grid)return;
 const cards=Array.from(grid.querySelectorAll('[data-fighter-card]'));
 const selectedA=state.fighters.find(f=>f.id===Number($('newFightA')?.value)),selectedB=state.fighters.find(f=>f.id===Number($('newFightB')?.value));
 cards.forEach(card=>{
 const fighter=state.fighters.find(f=>f.id===Number(card.dataset.fighterCard));
 const selected=fighter&&(fighter.id===selectedA?.id||fighter.id===selectedB?.id);
 const opponent=selectedA&&!selectedB?selectedA:selectedB&&!selectedA?selectedB:null;
 const compatible=!opponent||!!(fighter&&fighter.id!==opponent.id&&eligibleFightDivision(opponent,fighter)&&(!requiredBelt(opponent,fighter)||opponent.division===fighter.division));
 card.hidden=($('hideUnavailable').checked&&!!card.querySelector('[data-pick-fighter]:disabled'))||!(card.dataset.search.includes(q)&&(!gender||card.dataset.gender===gender)&&(!division||card.dataset.division===division)&&(selected||compatible));
 });
 const numeric={ability:'ability',popularity:'popularity',ageAsc:'age',ageDesc:'age',wins:'wins'};
 cards.sort((a,b)=>sort==='name'?a.dataset.name.localeCompare(b.dataset.name):sort==='ageAsc'?Number(a.dataset.age)-Number(b.dataset.age):Number(b.dataset[numeric[sort]])-Number(a.dataset[numeric[sort]])||a.dataset.name.localeCompare(b.dataset.name));
 cards.forEach(card=>grid.appendChild(card));
 if($('eventFighterCount'))$('eventFighterCount').textContent=cards.filter(card=>!card.hidden).length+' of '+cards.length+' fighters shown';
 };
 ['eventFighterSearch','eventFilterGender','eventFilterDivision','eventFighterSort','hideUnavailable'].forEach(id=>{if($(id))$(id).addEventListener(id==='eventFighterSearch'?'input':'change',filterFighters)});
 if($('eventResetFilters'))$('eventResetFilters').onclick=()=>{$('hideUnavailable').checked=false;['eventFighterSearch','eventFilterGender','eventFilterDivision'].forEach(id=>{if($(id))$(id).value=''});$('eventFighterSort').value='name';filterFighters()};
 filterFighters();
 document.querySelectorAll('[data-pick-fighter]').forEach(b=>b.onclick=()=>{
 const id=b.dataset.pickFighter,side=b.dataset.side,other=side==='A'?'B':'A';
 if(eventSelected()?.acceptedHold&&side==='A')return alert('Fighter A has already accepted. Choose Fighter B.');
 if($('newFight'+other).value===id)return alert('Select two different fighters.');
 const f=state.fighters.find(x=>x.id===Number(id)),otherId=Number($('newFight'+other).value),opponent=state.fighters.find(x=>x.id===otherId);
 if(opponent&&!eligibleFightDivision(f,opponent))return alert('Fighters must be the same gender and within one weight division.');
 $('newFight'+side).value=id;showFighterBio(id,'fighterBio'+side);
 document.querySelectorAll('[data-pick-fighter]').forEach(x=>{const chosen=$('newFight'+x.dataset.side).value===x.dataset.pickFighter;x.classList.toggle('primary',chosen);x.setAttribute('aria-pressed',String(chosen))});
 lockDefenceControls();filterFighters();updateFightWeightChoice();
 });
}

function opt(values,value){return values.map(v=>'<option '+(v===value?'selected':'')+'>'+esc(v)+'</option>').join('')}
const bookingTypes={'Fight Night':'Fight Night',PPV:'Pay Per View'};
function bookingTypeOptions(type){
 const types={...bookingTypes};
 if(type&&!Object.hasOwn(types,type))types[type]=type;
 return Object.entries(types).map(([key,label])=>'<option value="'+esc(key)+'"'+(type===key?' selected':'')+'>'+esc(label)+'</option>').join('');
}
function bookedEvent(date,current){
 return state.events.find(e=>e!==current&&!e.done&&!e.cancelled&&!e.canceled&&(!e.promotion||e.promotion===state.player)&&eventDate(e)===date);
}
function bookingDates(current){
 const dates=Array.from({length:11},(_,i)=>{
  const weeks=i+6,date=saturdayAfterWeeks(weeks);
  return {weeks,date,booked:bookedEvent(date,current)};
 });
 if(current&&!dates.some(d=>d.date===eventDate(current)))dates.unshift({weeks:0,date:eventDate(current)});
 return dates;
}
function bookingOptions(dates,current){
 const selected=current?eventDate(current):dates.find(d=>!d.booked)?.date;
 return dates.map(({weeks,date,booked})=>'<option value="'+weeks+'"'+(booked?' disabled':date===selected?' selected':'')+'>'+
  (weeks?weeks+' weeks away · Saturday ':'Current date · ')+shortDate(date)+(booked?' · Booked — '+esc(booked.name):'')+'</option>').join('');
}
function createEventScreen(){
 const dates=bookingDates(),full=dates.every(d=>d.booked);
 const taken=dates.filter(d=>d.booked).map(d=>shortDate(d.date)+' — '+esc(d.booked.name));
 return '<section class="panel" style="max-width:780px;margin:auto"><div class="row"><h2>Create Event</h2><button id="backToEvents">Back to events</button></div>'+
  '<p class="sub">Choose a Saturday 6–16 weeks away.</p><div class="stack"><label>Event name<input id="createName" value="'+esc(state.player)+' Fight Night"></label>'+
  '<label>Date<select id="createWeeks"'+(full?' disabled':'')+'>'+bookingOptions(dates)+'</select></label>'+
  (full?'<strong>All Saturdays in this booking window are taken.</strong>':'')+
  (taken.length?'<div class="muted">Already booked<br>'+taken.join('<br>')+'</div>':'')+
  '<label>Event type<select id="createType">'+bookingTypeOptions('Fight Night')+'</select></label>'+
  '<button class="primary" id="createEvent"'+(full?' disabled':'')+'>Create event and continue</button></div></section>';
}
function events(){state.events.forEach(eventNormalize);state.events.forEach(protectCard);state.events.forEach(syncCamps);if(state.eventScreen==='create')return createEventScreen();const e=state.events.find(x=>String(x.id)===String(state.selectedEventId))||state.events.find(x=>!x.done)||state.events[0];const list=state.events.slice().sort((a,b)=>eventDate(a).localeCompare(eventDate(b))).map(x=>'<div class="feed"><strong>'+esc(x.name)+'</strong><div class="muted">'+shortDate(eventDate(x))+' · '+esc(x.city)+', '+esc(x.country)+' · '+x.bouts.length+' bouts · '+esc(salesStatus(x))+'</div><button data-select-event="'+esc(x.id)+'">'+(x.done?'Review event':x.started?'Resume event':'Manage')+'</button> '+(x.done?'Completed':eventDate(x)<=state.date?'EVENT DAY':'Scheduled')+'</div>').join('');if(state.eventScreen!=='edit')return '<section class="panel"><div class="row"><div><h2>Event Calendar</h2><p class="sub">Create an event or select an existing one to manage its card and finances.</p></div><button class="primary" id="openCreateEvent">+ Create event</button></div>'+(list||'<div class="empty">No events scheduled yet.</div>')+'</section>';let panel='<section class="panel"><h2>Select an Event</h2></section>';if(e){const f=forecast(e);const roster=state.fighters.filter(x=>x.promotion===state.player&&x.status==='Professional');panel='<section class="panel"><h2>'+esc(e.name)+'</h2><p class="sub">'+shortDate(eventDate(e))+' · '+esc(e.venue)+'</p>'+postFightReviewHTML(e)+(!e.done?bookingEditor(e)+(protectCard(e)?'<div class="notice fight-warning">'+esc(protectCard(e))+' Remove this bout and book a replacement.</div>':'')+plannerHTML(e)+'<div class="actions"><button id="cancelEvent">Delete event</button></div>':'')+(!e.done&&(e.injuryWithdrawals||[]).some(w=>!w.resolved)?'<div class="notice" style="border-left-color:var(--bad)"><strong>Withdrawal — action required</strong><p class="muted">Resolve affected bookings before this event can start. Removing a bout allows you to book an eligible replacement through the normal fight builder.</p>'+(e.injuryWithdrawals||[]).filter(w=>!w.resolved).map(w=>{const f=state.fighters.find(x=>x.id===w.fighterId);return '<div class="feed"><strong>'+esc(f?.name||'Fighter')+'</strong> · '+esc(w.reason||'Medical withdrawal')+' · '+(f?.status==='Retired'?'Retired':'Unavailable until '+esc(w.until))+'<div class="actions"><button data-injury-remove="'+w.fighterId+'">Remove affected bout / find replacement</button><button data-injury-postpone="'+w.fighterId+'">Postpone fight</button><button data-injury-cancel="'+w.fighterId+'">Cancel affected bout</button></div></div>'}).join('')+'</div>':'')+'<h3 style="margin-top:18px">Fight Card</h3>'+e.bouts.map((b,i)=>{const [redId,blueId]=eventFightCorners(b),a=eventDayFighter(redId),c=eventDayFighter(blueId);return '<div class="feed"><strong>'+esc(b.slot)+' · <span style="color:#f87171" title="Red corner">'+esc(a?.name||'Unknown')+'</span> vs <span style="color:#60a5fa" title="Blue corner">'+esc(c?.name||'Unknown')+'</span></strong><div class="muted">'+b.rounds+' rounds'+(b.title?' · Title fight':'')+' · '+(publicCard(e).some(x=>fightKey(x)===fightKey(b))?'Published':'Private')+'</div>'+hypeMeter(eventBoutHype(b,e),e,fightKey(b))+(!e.done?'<div class="camp-pair">'+campDisplay(e,redId,true)+campDisplay(e,blueId,true)+'</div>'+riskPanel(e,b,i)+backupPanel(e,b,i):'')+(b.result?'<span class="good">'+esc(publicFightResult(b.result))+'</span>':'')+(b.review?'<div class="row">'+reviewStarsHTML(b.review.stars)+' <button type="button" data-review-bout="'+i+'">Review fight</button></div>':'')+(!e.done?'<button data-fighter-bio="'+a?.id+'">'+esc(a?.name||'Fighter A')+' bio</button> <button data-fighter-bio="'+c?.id+'">'+esc(c?.name||'Fighter B')+' bio</button> <button data-remove-fight="'+i+'">Remove</button>':'')+'</div>'}).join('')+(e.acceptedHold&&!e.done?'<div class="notice"><strong>'+esc(state.fighters.find(f=>f.id===e.acceptedHold.fighterId)?.name||'Fighter')+' — Accepted / awaiting opponent</strong>'+campDisplay(e,e.acceptedHold.fighterId)+'<p>'+esc(e.acceptedHold.slot)+' · '+esc(e.acceptedHold.weightClass)+' · '+e.acceptedHold.rounds+' rounds</p><button id="releaseAcceptedHold">Release fighter</button></div>':'')+'<div id="bookedFighterBio" class="notice" style="margin:12px 0">Select a booked fighter’s bio to view their profile.</div>'+(!e.done?'<div class="booking-box"><h3>Build a bout</h3>'+bookingNotice(e)+lateOpportunities(e)+'<div id="defenceHint" class="muted" aria-live="polite"></div><div class="booking-row bout-row"><label>Card position<select id="newFightSlot">'+opt(EVENT_SLOT_ORDER,'Main Card')+'</select></label><label>Rounds<select id="newFightRounds"><option>3</option><option>5</option></select></label><label>Championship<span class="title-control"><input id="newFightTitle" type="checkbox"> Title fight</span></label><label>Title type<select id="newFightTitleType" disabled><option value="undisputed">Undisputed / vacant</option><option value="interim">Interim</option></select></label></div></div><div id="fightWeightChoice" class="notice" style="display:none;margin:12px 0"><label>Fight weight class <select id="newFightWeight"></select></label><p class="muted" id="fightWeightNote"></p><label><span id="divisionMoveName">Division change</span> <select id="divisionMoveMode"><option value="one-off">One-off fight</option><option value="permanent">Permanent division change after fight</option></select></label></div>'+eventFighterCards(roster,e)+'<button class="primary" id="addFight">Add bout</button>':'')+'<h3 style="margin-top:20px">Event ratings</h3><div class="feed row"><span>Event prestige</span><strong>'+eventPrestigeStars(f.eventPrestige)+'</strong></div><div class="feed">Promotion event #'+f.eventNumber+(f.milestone.label?' · '+esc(f.milestone.label):'')+'</div><h3 style="margin-top:20px">Financial Projection</h3><div id="price-financials">'+financialRange(e,f)+'</div>'+(!e.done&&eventDate(e)<=state.date?'<div class="notice">Event day — time advancement paused.</div>'+(!e.started?'<button class="primary" id="runEvent">Start event</button>':'<div class="notice">Event in progress · Fight '+(e.bouts.length-e.nextFightIndex)+' of '+e.bouts.length+'</div><div class="feed"><strong>'+esc(state.fighters.find(x=>x.id===e.bouts[e.nextFightIndex]?.aid)?.name||'Fighter A')+' vs '+esc(state.fighters.find(x=>x.id===e.bouts[e.nextFightIndex]?.bid)?.name||'Fighter B')+'</strong></div><label>Choose simulation for this fight <select id="simulationMode"><option value="instant">Instant sim</option><option value="commentary">Commentary</option><option value="3d" disabled>3D simulation (coming later)</option></select></label><button class="primary" id="runEvent">Simulate this fight</button>')+'':'')+(e.done?'<h3>Results and Awards</h3>'+(e.simulationMode==='commentary'?commentaryReport(e):'')+'<div class="feed">'+esc((e.results||[e.result]).map(publicFightResult).join(' | '))+'</div><div class="feed">Fight of the Night: '+esc(e.awards?.fight||'N/A')+'</div><div class="feed">Performances: '+esc((e.awards?.performances||[]).join(', '))+'</div><div class="feed">Net: '+money(e.actualProfit||0)+'</div>':'')+'</section>'}return '<div class="row" style="margin-bottom:16px"><button id="backToEvents">← Event calendar</button><button id="openCreateEvent">+ Create another event</button></div>'+panel}
function commentaryReport(e){return '<div class="stack">'+(e.bouts||[]).map(b=>'<details class="panel"><summary>Round commentary</summary>'+(b.commentary||[]).map(line=>'<div class="feed">'+esc(line)+'</div>').join('')+'</details>').join('')+'</div>'}
function eventSelected(){return state.events.find(x=>String(x.id)===String(state.selectedEventId))||state.events.find(x=>!x.done)||state.events[0]}
function bindEventManager(){if($('openCreateEvent'))$('openCreateEvent').onclick=()=>{state.eventScreen='create';save();render()};if($('backToEvents'))$('backToEvents').onclick=()=>{state.eventScreen='list';save();render()};document.querySelectorAll('[data-select-event]').forEach(b=>b.onclick=()=>{plannerUndo=null;state.selectedEventId=b.dataset.selectEvent;state.eventScreen='edit';save();render()});if($('createEvent'))$('createEvent').onclick=()=>{
 const slot=bookingDates().find(d=>d.weeks===Number($('createWeeks').value));
 const type=$('createType').value,name=$('createName').value.trim().slice(0,60);
 if(!slot||!name||!Object.hasOwn(bookingTypes,type))return alert('Choose a name, event type and Saturday 6–16 weeks away.');
 if(slot.booked)return alert('Already booked — '+slot.booked.name);
 const date=slot.date;
 const e=eventNormalize({id:'event-'+Date.now(),name,date,type,promotion:state.player,done:false,bouts:[]});plannerCheckpoint(e);state.events.push(e);state.selectedEventId=e.id;state.eventScreen='edit';save();render()};if(state.eventScreen!=='edit')return;const e=eventSelected();if(!e)return;bindBackups(e);if($('addFight'))$('addFight').disabled=bookingClosed(e);document.querySelectorAll('[data-review-bout]').forEach(btn=>btn.onclick=()=>{e.reviewBoutIndex=Number(btn.dataset.reviewBout);save();render();document.querySelector('[aria-label="Post-fight review"]')?.scrollIntoView({behavior:'smooth',block:'start'})});if(e.acceptedHold&&$('newFightA')){const h=e.acceptedHold;$('newFightA').value=h.fighterId;showFighterBio(h.fighterId,'fighterBioA');for(const [id,value] of [['newFightSlot',h.slot],['newFightRounds',h.rounds],['newFightTitleType',h.titleType||'undisputed']]){if($(id)){$(id).value=value;$(id).disabled=true}}$('newFightTitle').checked=h.title;$('newFightTitle').disabled=true;$('addFight').textContent='Offer fight to replacement opponent';}if($('releaseAcceptedHold'))$('releaseAcceptedHold').onclick=()=>{if(confirm('Release the accepted fighter from this slot?')){delete e.acceptedHold;save();render()}};lockDefenceControls();bindFighterCards();
 if($('newFightTitle'))$('newFightTitle').onchange=()=>{$('newFightTitleType').disabled=!$('newFightTitle').checked||!!e.acceptedHold};
 if($('newFightWeight'))$('newFightWeight').onchange=updateFightWeightChoice;
 for(const [select,target] of [['newFightA','fighterBioA'],['newFightB','fighterBioB']]){const el=$(select);if(el)el.addEventListener('change',()=>showFighterBio(el.value,target))}
 document.querySelectorAll('[data-fighter-bio]').forEach(b=>b.addEventListener('click',()=>{const el=document.getElementById('bookedFighterBio');if(el){el.innerHTML=fighterBioHTML(b.dataset.fighterBio);el.scrollIntoView({block:'nearest',behavior:'smooth'})}}));if($('newFightSlot'))$('newFightSlot').onchange=()=>{if($('newFightRounds'))$('newFightRounds').value=$('newFightSlot').value==='Main Event'?'5':'3';lockDefenceControls()};if($('addFight'))$('addFight').onclick=()=>{if($('planDate')?.value&&Number($('planDate').value)!==(bookingDates(e).find(d=>d.date===e.date)?.weeks))return alert('Save your new date before offering fights.');
 if(bookingClosed(e))return alert('Bookings close at the official weigh-in.');if(e.bouts.length>=15)return alert('Maximum of 15 fights.');const a=state.fighters.find(x=>x.id===Number($('newFightA').value)),b=state.fighters.find(x=>x.id===Number($('newFightB').value));if(!a||!b||a===b)return alert('Select two different fighters.');if(campOffer(e,a.id)||campOffer(e,b.id))return alert('Resolve the pending offer first.');if(!fighterAvailable(a,e)||!fighterAvailable(b,e)||!eligibleFightDivision(a,b))return alert('Fighters must be eligible professionals of the same gender within one weight division.');if(e.bouts.some(x=>[x.aid,x.bid].some(id=>id===a.id||id===b.id)))return alert('Fighter already on card.');const slot=$('newFightSlot').value;if(['Main Event','Co-Main Event'].includes(slot)&&e.bouts.some(x=>x.slot===slot))return alert('Card position already filled.');const required=requiredBelt(a,b),title=!!required||$('newFightTitle').checked,titleType=required||(title?$('newFightTitleType').value:null);if(required&&e.acceptedHold&&(!e.acceptedHold.title||e.acceptedHold.titleType!==required))return alert('Release the reserved fighter and offer both fighters championship terms.');if(title&&a.division!==b.division)return alert('Title fights require fighters in the same division.');if(title){const t=state.championships?.[championshipKey(state.player,a.gender||'Male',a.division)];if(titleType==='undisputed'&&t?.championId&&![a.id,b.id].includes(t.championId))return alert('An undisputed defence must include the reigning champion. Vacate or strip the title in Rankings to book two new contenders.');if(titleType==='interim'&&t?.interimChampionId&&![a.id,b.id].includes(t.interimChampionId))return alert('An interim title already exists. A defence must include the interim champion.');}const fightWeight=e.acceptedHold?.weightClass||(a.division===b.division?a.division:$('newFightWeight')?.value);if(!fightWeight||![a.division,b.division].includes(fightWeight))return alert('Choose the weight class for this fight.');const mover=[a,b].find(f=>f.division!==fightWeight);const permanentMoveId=mover&&(e.acceptedHold?.fighterId===mover.id?e.acceptedHold.permanentMoveId===mover.id:$('divisionMoveMode')?.value==='permanent')?mover.id:null;const weightClasses=divisionSteps(a);const weightCutters=[a,b].filter(f=>weightClasses.indexOf(f.division)>weightClasses.indexOf(fightWeight));const daysNotice=Math.max(0,Math.round((Date.parse(eventDate(e))-Date.parse(state.date))/86400000));
 const assess=f=>{const opponent=f===a?b:a,terms={event:e,date:eventDate(e),slot,weightClass:fightWeight,purse:0,title,titleType};const relationship=typeof fighterRelationshipFightModifier==='function'?fighterRelationshipFightModifier(f,opponent,terms):null;return (relationship||evaluateFightOffer(f,opponent,terms)).status;};
 const priorHold=e.acceptedHold,replyA=priorHold?.fighterId===a.id&&priorHold.opponentId===b.id?'Accepted':assess(a),replyB=assess(b),accepted=replyA==='Accepted'&&replyB==='Accepted';
 const held=!accepted&&(replyA==='Accepted'||replyB==='Accepted');if(held){
 const locked=replyA==='Accepted'?a:b,opp=locked===a?b:a;
 e.acceptedHold={acceptedOn:priorHold?.fighterId===locked.id?priorHold.acceptedOn:state.date,opponentId:opp.id,fighterId:locked.id,slot,rounds:(title||slot==='Main Event')?5:Number($('newFightRounds').value),title,titleType,weightClass:fightWeight,permanentMoveId,date:eventDate(e)};}
 if(accepted){delete e.acceptedHold;e.bouts.push({aid:a.id,bid:b.id,acceptedOn:{[a.id]:priorHold?.acceptedOn||state.date,[b.id]:state.date},slot,rounds:(title||slot==='Main Event')?5:Number($('newFightRounds').value),title,titleType,weightClass:fightWeight,permanentMoveId});sortEventBouts(e);}
 const actualAssessment=(f,opponent)=>{const terms={event:e,date:eventDate(e),slot,weightClass:fightWeight,purse:0,title,titleType};return (typeof fighterRelationshipFightModifier==='function'&&fighterRelationshipFightModifier(f,opponent,terms))||evaluateFightOffer(f,opponent,terms)};
 const responseContext=(f,opponent,status,assessment)=>{const reason=assessment.reason||'The proposed terms are not acceptable.';const request=assessment.request;const next=status==='Rejected'?'This offer has been declined. Find another opponent or approach the fighter again when circumstances change.':request==='opponent'?'The fighter wants a different opponent. A higher purse or card position alone may not resolve this objection.':request==='date'?'Propose a later date with at least '+(assessment.minimumDays||7)+' days of preparation.':request==='position'?'Offer a Main Event or Co-Main Event position.':request==='purse'?'Offer an additional guarantee of '+money(assessment.requestedPurse||0)+' above the contracted show purse.':'Review the proposed terms.';return f.name+' — '+status+' for '+opponent.name+' at '+e.name+' ('+eventDate(e)+' · '+slot+' · '+fightWeight+'). Reason: '+reason+' Next step: '+next;};
 if(!held&&!accepted&&priorHold)delete e.acceptedHold;
 syncCamps(e);
 if(held&&typeof sendInboxMessage==='function'){const rejected=replyA==='Accepted'?b:a,locked=replyA==='Accepted'?a:b,status=replyA==='Accepted'?replyB:replyA;const assessment=actualAssessment(rejected,locked);e.acceptedHold.token=String(Date.now())+'-'+rejected.id;sendInboxMessage({subject:'Fight offer response: '+rejected.name,sender:rejected.name,type:'Fight Offer',fighterId:rejected.id,body:responseContext(rejected,locked,status,assessment)+' '+locked.name+' has accepted and remains reserved for this slot.',fightOffer:status==='Counteroffer'?{heldToken:e.acceptedHold.token,date:eventDate(e),permanentMoveId,eventId:e.id,aid:locked.id,bid:rejected.id,request:assessment.request,requestedPurse:assessment.requestedPurse,minimumNoticeDays:assessment.minimumDays,attempts:0}:undefined,actions:status==='Counteroffer'?[{id:'fight-accept',label:'Accept counteroffer'},{id:'fight-held-revise',label:'Make another offer'},{id:'fight-close',label:'Withdraw offer'}]:undefined});}
 if(!held&&typeof sendInboxMessage==='function'){
  for(const [f,opponent,reply] of [[a,b,replyA],[b,a,replyB]]){
   if(reply==='Accepted')continue;
   const contract=state.contracts.find(c=>c.id===f.id),basePurse=Number(contract?.show||10000);
   const assessment=actualAssessment(f,opponent);const request=assessment.request||'opponent';
   const requestedPurse=assessment.requestedPurse;
   const demand=request==='date'?'A fight date at least '+assessment.minimumDays+' days from today':request==='purse'?'An additional fight guarantee of '+money(requestedPurse)+' above the contracted show purse':request==='position'?'A higher card position (Co-Main Event or Main Event)':'A different opponent';
   sendInboxMessage({subject:reply==='Rejected'?'Fight declined: '+f.name:'Fight counteroffer: '+f.name,sender:f.name,type:'Fight Offer',fighterId:f.id,body:responseContext(f,opponent,reply,assessment),fightOffer:{eventId:e.id,aid:a.id,bid:b.id,slot,rounds:(title||slot==='Main Event')?5:Number($('newFightRounds').value),title,titleType,permanentMoveId,replies:{[a.id]:replyA,[b.id]:replyB},agreed:Object.fromEntries([[a,replyA,b],[b,replyB,a]].filter(x=>x[1]==='Accepted').map(([fighter,status,opponent])=>[fighter.id,{opponentId:opponent.id,date:eventDate(e),slot,weightClass:fightWeight,purse:0}])),request,requestedPurse,basePurse:0,weightClass:fightWeight,minimumNoticeDays:assessment.minimumDays,attempts:0},actions:[{id:'fight-accept',label:'Accept counteroffer'},{id:'fight-revise',label:'Make another offer'},{id:'fight-close',label:'Withdraw offer'}]});
   break;
  }
 }

 save();render();
 const outcomeBox=document.createElement('div');outcomeBox.className='negotiation-overlay';outcomeBox.id='fightOfferResultOverlay';
 const statusLine=(name,status)=>'<div style="padding:9px 0"><strong>'+esc(name)+'</strong>: <span class="'+(status==='Accepted'?'good':status==='Rejected'?'bad':'')+'">'+esc(status)+'</span></div>';
 outcomeBox.innerHTML='<section class="negotiation-dialog" role="dialog" aria-modal="true" aria-label="Fight offer result"><h2>'+ (accepted?'Fight Accepted':'Fight Offer Responses')+'</h2><p>'+esc(a.name)+' vs '+esc(b.name)+'</p>'+statusLine(a.name,replyA)+statusLine(b.name,replyB)+'<p>'+(accepted?'Both fighters accepted. The matchup is confirmed for '+esc(e.name)+'.':held?'The accepted fighter is locked into this slot. Negotiate the counteroffer in your Inbox or select a replacement opponent.':'The matchup has not been booked. Review the responses in your Inbox.')+'</p><button class="primary" id="closeFightOfferResult">Continue</button></section>';
 document.body.appendChild(outcomeBox);document.getElementById('closeFightOfferResult').onclick=()=>outcomeBox.remove();
 };document.querySelectorAll('[data-injury-remove],[data-injury-cancel],[data-injury-postpone]').forEach(btn=>btn.onclick=()=>{const id=Number(btn.dataset.injuryRemove||btn.dataset.injuryCancel||btn.dataset.injuryPostpone),w=(e.injuryWithdrawals||[]).find(x=>x.fighterId===id&&!x.resolved);if(!w)return;const bout=e.bouts.find(b=>b.aid===id||b.bid===id);if(!bout){w.resolved=true;save();render();return}if(btn.hasAttribute('data-injury-postpone'))return rescheduleBout(e,bout,w);if(btn.hasAttribute('data-injury-remove')&&e.acceptedHold)return alert('Resolve the fighter already reserved on this event first.');if(btn.hasAttribute('data-injury-remove')&&bookingClosed(e))return alert('Only a confirmed backup can replace a fighter after weigh-in.');
 if(!confirm('Remove the affected fight from this event?'+(btn.hasAttribute('data-injury-remove')?' You can then book a replacement.':'')))return;if(btn.hasAttribute('data-injury-remove')){
 const remaining=bout.aid===id?bout.bid:bout.aid;
 const titleType=bout.title&&holderLabel(eventDayFighter(id))==='Champion'?'interim':bout.titleType;
 e.acceptedHold={fighterId:remaining,opponentId:id,acceptedOn:e.camps?.[remaining]?.accepted||state.date,slot:bout.slot,rounds:bout.rounds,title:bout.title,titleType,weightClass:bout.weightClass||eventDayFighter(remaining).division,date:eventDate(e),replacement:true};
 }
 finishWithdrawal(e,bout,w)});document.querySelectorAll('[data-remove-fight]').forEach(b=>b.onclick=()=>{removeBookedBout(e,Number(b.dataset.removeFight))});if($('cancelEvent'))$('cancelEvent').onclick=()=>{if(!confirm('Delete this event and refund all sold tickets?'))return;if(e.publication)socialPost('News',e.publication.name+' cancelled','All tickets will be refunded.',{key:'cancel-'+e.id});plannerUndo=null;state.events=state.events.filter(x=>x!==e);state.selectedEventId=null;save();render()};if($('runEvent'))$('runEvent').onclick=()=>{const mode=$('simulationMode')?.value||'instant';if(mode==='commentary')startLiveCommentary();else runEvent(mode)}}
function holdOfficialWeighIn(e){
 if(e.weighInHeld||e.started||e.done)return;
 for(const b of e.bouts)if(b.backup?.status==='Preparing')b.backup.weighed=true;
 const participants=[...new Set(e.bouts.filter(b=>!e.injuryWithdrawals?.some(w=>!w.resolved&&[b.aid,b.bid].includes(w.fighterId))).flatMap(b=>b.backup?.status==='Preparing'?[b.aid,b.bid,b.backup.id]:[b.aid,b.bid]))].map(id=>state.fighters.find(f=>f.id===id)).filter(Boolean);
 if(!participants.length)return;
 const reports=[];
 for(const f of participants){
  ensureFighterPersonality(f);
  const t=f.hiddenPersonalityFactors;
  const success=Math.max(75,Math.min(99,80+t.discipline*.14+t.commitment*.05));
  const madeWeight=Math.random()*100<success;
  changeFighterMorale(f,madeWeight?3:-10,madeWeight?'Successful weigh-in':'Difficult weight cut');
  reports.push(f.name+': '+(madeWeight?'made weight':'struggled with weight'));
 }
 e.weighInHeld=true;e.weighInReport=reports;
 log(e.name+' official weigh-in: '+reports.join('; '));
}
function fightFinishMethod(winner,loser){
 const a=ensureFighterAttributes(winner),b=ensureFighterAttributes(loser);
 const koAttack=a.punchPower*.42+a.kickPower*.28+a.accuracy*.2+a.aggression*.1;
 const koDefense=b.chin*.55+b.blocking*.25+b.headMovement*.2;
 const subAttack=a.submissions*.5+a.groundControl*.22+a.takedowns*.18+a.fightIQ*.1;
 const subDefense=b.submissionDefense*.5+b.groundEscapes*.3+b.takedownDefense*.2;
 const ko=Math.max(8,Math.min(58,27+(koAttack-koDefense)*.65));
 const sub=Math.max(5,Math.min(48,19+(subAttack-subDefense)*.6));
 const roll=Math.random()*100;
 return roll<ko?'TKO':roll<ko+sub?'Submission':'Decision';
}

/* Versioned competition rules. Numerical judging thresholds are simulator calibration, not ABC points. */
const MMA_RULE_PROFILES={
 ABC_2025:{id:'ABC_2025',scoring:'rounds',groundedHeadKnees:false,groundedHeadKicks:false,groundedHeadStomps:false,verticalElbows:true,roundSeconds:300,restSeconds:60},
 ONE_GLOBAL:{id:'ONE_GLOBAL',scoring:'whole_bout',groundedHeadKnees:true,groundedHeadKicks:false,groundedHeadStomps:false,verticalElbows:true,roundSeconds:300,restSeconds:60},
 RIZIN:{id:'RIZIN',scoring:'whole_bout',groundedHeadKnees:true,groundedHeadKicks:true,groundedHeadStomps:true,verticalElbows:true,roundSeconds:300,restSeconds:60}
};
function mmaRulesForPromotion(promotion){
 const name=String(promotion||'').toUpperCase();
 return name.includes('ONE')?MMA_RULE_PROFILES.ONE_GLOBAL:name.includes('RIZIN')?MMA_RULE_PROFILES.RIZIN:MMA_RULE_PROFILES.ABC_2025;
}
function mmaIsGrounded(contacts){
 return (contacts||[]).some(c=>c.touchingCanvas&&!['leftHand','rightHand','leftFoot','rightFoot'].includes(c.bodyPart));
}
function mmaMoveLegal(move,defenderContacts,rules){
 const grounded=mmaIsGrounded(defenderContacts);
 if(move==='12_6_elbow')return !!rules.verticalElbows;
 if(!grounded)return true;
 if(move==='head_knee')return !!rules.groundedHeadKnees;
 if(move==='head_kick'||move==='soccer_kick')return !!rules.groundedHeadKicks;
 if(move==='head_stomp')return !!rules.groundedHeadStomps;
 return true;
}
function mmaJudgeRound(x,y,judgeBias=0){
 // Impact and damaging offensive grappling first; aggression/control are tie-breakers only.
 const primary=f=>f.impact+f.submissionThreat*1.6+f.effectiveGrappling*.8;
 const diff=primary(x)-primary(y)+judgeBias;
 let side=Math.abs(diff)>1?Math.sign(diff):0;
 if(!side)side=Math.sign(x.aggression-y.aggression);
 if(!side)side=Math.sign(x.areaControl-y.areaControl);
 if(!side)return [10,10];
 const win=side>0?x:y,lose=side>0?y:x;
 const severe=win.impact>=24&&win.impact>=lose.impact*2.5&&win.dominance>=22;
 const overwhelming=win.impact>=50&&win.impact>=lose.impact*5&&win.dominance>=65;
 const loserScore=overwhelming?7:severe?8:9;
 return side>0?[10,loserScore]:[loserScore,10];
}
function mmaResolveScorecards(cards){
 const votes=cards.map(c=>c.a>c.b?'A':c.b>c.a?'B':'DRAW');
 const a=votes.filter(x=>x==='A').length,b=votes.filter(x=>x==='B').length,d=3-a-b;
 if(a===3)return {winner:'A',method:'Unanimous Decision'};
 if(b===3)return {winner:'B',method:'Unanimous Decision'};
 if(a===2&&b===1)return {winner:'A',method:'Split Decision'};
 if(b===2&&a===1)return {winner:'B',method:'Split Decision'};
 if(a===2&&d===1)return {winner:'A',method:'Majority Decision'};
 if(b===2&&d===1)return {winner:'B',method:'Majority Decision'};
 if(d===3)return {winner:null,method:'Unanimous Draw'};
 if(d===2)return {winner:null,method:'Majority Draw'};
 if(a===1&&b===1&&d===1)return {winner:null,method:'Split Draw'};
 return {winner:null,method:'Draw'};
}

function simulateFightRounds(a,b,scheduledRounds,camps=null){
 const fighters=[a,b],attrs=new Map(fighters.map(f=>[f.id,Career.effective(f)])),tendencies=new Map(fighters.map(f=>[f.id,ensureFighterTendencies(f)]));
 const tendency=(f,key)=>tendencies.get(f.id)[key];
 const fightConfidence=new Map(fighters.map(f=>[f.id,fighterFightConfidence(f)]));
 const val=(f,key,fallback=65)=>{
  const raw=Number(attrs.get(f.id)?.[key])||fallback,c=camps?.[f.id];
  return key==='fightIQ'&&c?raw*(.9+.001*(c.plans[f===a?b.id:a.id]??0)):raw;
 };
 const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
 const scores={[a.id]:0,[b.id]:0},damage={[a.id]:0,[b.id]:0},stamina={[a.id]:100,[b.id]:100};
 if(camps)for(const f of fighters)if(camps[f.id])stamina[f.id]=85+.15*campFitness(f,camps[f.id]);
 const rounds=[],actionEvents=[],maxRounds=clamp(Number(scheduledRounds)||3,1,5);
 const rules=mmaRulesForPromotion(a.promotion||b.promotion),judges=[{a:0,b:0},{a:0,b:0},{a:0,b:0}];
 let seq=0,position='standing',top=null;
 const emit=(round,clock,actor,target,phase,type,outcome,text,importance=.5,extra={})=>{
  actionEvents.push({id:++seq,round,clock,actor:actor?.id||null,target:target?.id||null,phase,type,outcome,text,importance,position,...extra});
 };
 const other=f=>f===a?b:a;
 for(let round=1;round<=maxRounds;round++){
  position='standing';top=null;
  const impact={[a.id]:0,[b.id]:0},control={[a.id]:0,[b.id]:0},strikes={[a.id]:0,[b.id]:0},submissionThreat={[a.id]:0,[b.id]:0},dominance={[a.id]:0,[b.id]:0};
  emit(round,300,null,null,'round','start','', 'Round '+round+' begins.',.9);
  let finish=null,clock=300;
  for(let beat=0;beat<28;beat++){
   clock=Math.max(8,300-Math.round((beat+1)*290/29));
   const initiative=f=>val(f,'pace')*.18+val(f,'fightIQ')*.12+tendency(f,'pressure')*.12+stamina[f.id]*.18+(fightConfidence.get(f.id)-50)*.08+Math.random()*50;
   const actor=initiative(a)>=initiative(b)?a:b,target=other(actor);
   const tired=1-stamina[actor.id]/180;
   const spend=n=>{stamina[actor.id]=clamp(stamina[actor.id]-n*tired,4,100)};
   if(position==='ground'){
    const defender=other(top);
    if(Math.random()<clamp(.1+(val(defender,'groundEscapes')-val(top,'groundControl'))/240,.05,.4)){
     emit(round,clock,defender,top,'ground','escape','success',defender.name+' scrambles back to the feet.',.65);
     position='standing';top=null;continue;
    }
    if(Math.random()<Math.max(.12,.4-tendency(top,'groundAndPound')/300)){
     control[top.id]+=4;dominance[top.id]+=4;
     emit(round,clock,top,defender,'ground','transition','success',top.name+' improves position and maintains top control.',.6);
    }else if(Math.random()<clamp(.04+tendency(top,'submissionHunting')/450+(val(top,'submissions')-val(defender,'submissionDefense'))/280,.03,.34)){
     spend(3);control[top.id]+=3;submissionThreat[top.id]+=5;
     emit(round,clock,top,defender,'submission','attempt','threat',top.name+' locks up a submission attempt. '+defender.name+' fights to defend.',.85);
     const success=Math.random()<clamp(.035+(val(top,'submissions')-val(defender,'submissionDefense'))/230+(100-stamina[defender.id])/650,.008,.23);
     if(success){
      emit(round,clock-2,top,defender,'finish','submission','tap',defender.name+' taps! '+top.name+' wins by submission.',1);
      finish={winner:top,loser:defender,method:'Submission'};break;
     }
     emit(round,clock-3,defender,top,'submission','defense','success',defender.name+' escapes the submission danger.',.65);
    }else{
     const hit=Math.random()<clamp(.45+(val(top,'groundControl')-val(defender,'blocking'))/240,.25,.8);
     spend(2);
     if(hit){const d=clamp(1+val(top,'punchPower')/42+Math.random()*2,1,6);damage[defender.id]+=d;impact[top.id]+=d;strikes[top.id]++;
      emit(round,clock,top,defender,'ground','ground_strike','landed',top.name+' lands short ground strikes from top position.',.62,{impactPoints:d});
     }else emit(round,clock,top,defender,'ground','ground_strike','blocked',defender.name+' covers up and blocks the ground strikes.',.35);
    }
   }else if(position==='clinch'){
    if(Math.random()<Math.max(.12,.48-tendency(actor,'clinchPreference')/230)){emit(round,clock,actor,target,'clinch','break','success',actor.name+' breaks free of the clinch.',.4);position='standing';continue}
    spend(3);
    const success=Math.random()<clamp(.28+(val(actor,'takedowns')-val(target,'takedownDefense'))/180,.08,.65);
    if(success){position='ground';top=actor;control[actor.id]+=6;dominance[actor.id]+=3;emit(round,clock,actor,target,'wrestling','takedown','success',actor.name+' completes a takedown and settles into top control.',.83)}
    else{control[actor.id]+=1;emit(round,clock,actor,target,'clinch','knee','landed',actor.name+' presses '+target.name+' against the fence and lands a knee.',.49)}
   }else{
    if(Math.random()<clamp(.025+tendency(actor,'takedownDrive')/500+tendency(actor,'clinchPreference')/1200,.04,.28)){
     position='clinch';emit(round,clock,actor,target,'clinch','entry','success',actor.name+' closes distance and initiates a clinch.',.5);continue;
    }
    const kickChance=tendency(actor,'kicking')/140;const technique=Math.random()<kickChance?(['low kick','body kick'][Math.floor(Math.random()*2)]):(['jab','cross','hook','uppercut'][Math.floor(Math.random()*4)]);
    const accuracy=clamp(.37+(val(actor,'accuracy')-val(target,'headMovement'))/240+(stamina[actor.id]-stamina[target.id])/480,.18,.78);
    const landed=Math.random()<accuracy;spend(technique.includes('kick')?4:2.5);
    if(landed){
     const power=technique.includes('kick')?val(actor,'kickPower'):val(actor,'punchPower');
     const defense=val(target,technique==='low kick'?'legs':technique==='body kick'?'body':'blocking');
     const d=clamp((1+power/35+Math.random()*3)*(technique==='jab'?.72:technique.includes('kick')?1.15:1)*(1+(val(actor,'accuracy')-defense)/300),1,8);
     damage[target.id]+=d;impact[actor.id]+=d;strikes[actor.id]++;
     emit(round,clock,actor,target,'striking',technique,'landed',actor.name+' lands a '+technique+' on '+target.name+'.',d>5?.72:.49,{impactPoints:d});
     if(d>5&&Math.random()<.22)emit(round,clock-1,target,actor,'reaction','stagger','success',target.name+' is briefly shaken by the shot.',.83);
    }else emit(round,clock,actor,target,'striking',technique,'defended',actor.name+' throws a '+technique+', but '+target.name+' defends.',.32);
   }
   const hurt=other(actor);
   if(damage[hurt.id]>18&&Math.random()<clamp((damage[hurt.id]-18)*(1+(65-val(hurt,'chin'))/100)/650*tendency(other(hurt),'finishingInstinct')/55+(100-stamina[hurt.id])/1400,.001,.13)){
    const attacker=other(hurt);
    emit(round,clock-2,attacker,hurt,'striking','knockdown','success',attacker.name+' lands a powerful follow-up! '+hurt.name+' goes down!',.98);
    const stoppage=Math.random()<clamp(.22+(val(attacker,'punchPower')-val(hurt,'chin'))/200,.05,.45)?'KO':'TKO';
    emit(round,clock-4,attacker,hurt,'finish',stoppage,'stoppage','The referee steps in! '+attacker.name+' wins by '+stoppage+'.',1);
    finish={winner:attacker,loser:hurt,method:stoppage};break;
   }
  }
  const ledger=f=>({impact:impact[f.id],submissionThreat:submissionThreat[f.id],effectiveGrappling:submissionThreat[f.id],dominance:dominance[f.id],aggression:strikes[f.id]+submissionThreat[f.id],areaControl:control[f.id]});
  const x=ledger(a),y=ledger(b),roundCards=[mmaJudgeRound(x,y,-.65),mmaJudgeRound(x,y,0),mmaJudgeRound(x,y,.65)];
  roundCards.forEach((card,i)=>{judges[i].a+=card[0];judges[i].b+=card[1]});
  const leader=roundCards.filter(c=>c[0]>c[1]).length>=2?a:b;
  scores[a.id]=judges[0].a;scores[b.id]=judges[0].b;
  rounds.push({round,winner:leader.name,score:roundCards[0].join('-'),judgeScores:roundCards,damage:{...damage},stamina:{...stamina},strikes:{...strikes},control:{...control},effectLedger:{[a.id]:x,[b.id]:y}});
  if(finish)return {...finish,finishRound:round,rounds,scores,damage,stamina,actionEvents};
  emit(round,0,null,null,'round','end','', 'The horn sounds to end round '+round+'.',.9);
 }
 const cards=judges.map(j=>({a:j.a,b:j.b})),decision=mmaResolveScorecards(cards);
 // Existing career result processing requires a winner; tied cards are settled by
 // simulated commission tie-break pending full draw-aware career bookkeeping.
 const winner=decision.winner==='A'?a:decision.winner==='B'?b:(damage[a.id]<=damage[b.id]?a:b);
 const method=decision.winner?decision.method:'Decision';
 emit(maxRounds,0,null,null,'decision','result','', 'The judges announce '+(decision.winner?decision.method:'a drawn scorecard')+'. '+winner.name+' is recorded as the winner.',1);
 return {winner,loser:other(winner),method,officialDecision:decision.method,judgeCards:cards,finishRound:maxRounds,rounds,scores,damage,stamina,actionEvents,rulesetId:rules.id};
}

function buildFightActionStream(a,b,fight){
 const events=[],pick=xs=>xs[Math.floor(Math.random()*xs.length)],attrs=f=>ensureFighterAttributes(f);
 let id=0;
 const add=(round,clock,actor,target,phase,type,outcome,text,importance=.45,position='standing')=>events.push({id:++id,round,clock,actor:actor?.id||null,target:target?.id||null,phase,type,outcome,importance,position,text});
 for(const r of fight.rounds){
  const win=r.winner===a.name?a:b,lose=win===a?b:a,finished=!fight.method.includes('Decision')&&fight.finishRound===r.round;
  const beats=finished?7:10;
  let phase='standing',position='standing',control=null;
  add(r.round,300,null,null,'round','start','', 'Round '+r.round+' begins. The fighters meet in the centre.',.9);
  for(let i=0;i<beats;i++){
   const clock=Math.max(finished?25:8,Math.round(286-i*(finished?32:27)+Math.random()*9));
   const actor=Math.random()<.64?win:lose,target=actor===a?b:a,att=attrs(actor),def=attrs(target);
   if(phase==='ground'){
    const escape=Math.random()*100<Math.max(20,def.groundEscapes*.55);
    if(escape){add(r.round,clock,target,actor,'ground','standup','success',target.name+' creates space and works back to the feet.',.6);phase='standing';position='standing';control=null;continue}
    if(Math.random()<.22){position=pick(['half guard','side control','mount']);add(r.round,clock,control||actor,target,'ground','transition','success',(control||actor).name+' advances into '+position+'.',.67,position);continue}
    const top=control||actor,bot=top===a?b:a;
    if(Math.random()*100<attrs(top).submissions*.23){add(r.round,clock,top,bot,'ground','submission_attempt','defended',top.name+' threatens a choke, but '+bot.name+' fights the hands and stays safe.',.79,position)}
    else add(r.round,clock,top,bot,'ground','ground_strike','landed',pick([top.name+' lands short punches from '+position+'.',top.name+' creates room and drops an elbow from the top.']),.58,position);
    continue;
   }
   if(phase==='clinch'){
    if(Math.random()<.35){add(r.round,clock,actor,target,'clinch','break','success',actor.name+' turns off the fence and the fighters separate.',.4);phase='standing';continue}
    const success=Math.random()*100<(att.takedowns*.53+att.wrestling*.2-def.takedownDefense*.34);
    if(success){phase='ground';control=actor;position=pick(['closed guard','half guard']);add(r.round,clock,actor,target,'wrestling','takedown','success',actor.name+' changes levels and finishes the takedown into '+position+'.',.78,position)}
    else add(r.round,clock,actor,target,'clinch','knee','landed',actor.name+' digs a knee into the body as they battle for position against the fence.',.48);
    continue;
   }
   const wrestling=Math.random()*100<((Number(att.takedowns)||60)*.12+(Number(att.clinch)||60)*.07);
   if(wrestling){phase='clinch';add(r.round,clock,actor,target,'clinch','entry','success',actor.name+' closes the distance and ties up '+target.name+' against the fence.',.53);continue}
   if(Math.random()<.13){add(r.round,clock,actor,target,'movement','reset','',pick([actor.name+' circles outside, looking for an opening.', 'Both fighters feint at range before resetting.']),.24);continue}
   const technique=pick(['jab','right hand','left hook','low kick','body kick','two-punch combination','uppercut']);
   const landed=Math.random()*100<Math.max(25,Math.min(82,40+att.accuracy*.3-def.headMovement*.22));
   const heavy=landed&&Math.random()*100<Math.max(7,att.punchPower*.17);
   const result=landed?(heavy?'heavy':'clean'):'defended';
   const text=landed?pick([actor.name+' lands a '+technique+' as '+target.name+' steps into range.',actor.name+' finds the target with a '+technique+'.']):pick([actor.name+' throws a '+technique+', but '+target.name+' moves clear.',target.name+' reads the '+technique+' and blocks it.']);
   add(r.round,clock,actor,target,'striking',technique,result,text,heavy?.76:landed?.48:.3);
   if(heavy&&Math.random()<.28)add(r.round,clock-2,actor,target,'reaction','stagger','success',target.name+' is briefly shaken and backs away as '+actor.name+' advances.',.84);
  }
  if(finished){
   const clock=Math.round(25+Math.random()*65);
   if(fight.method==='Submission'){
    add(r.round,clock+18,win,lose,'wrestling','takedown','success',win.name+' forces the action to the mat and establishes top control.',.86,'ground');
    add(r.round,clock+9,win,lose,'submission','setup','success',win.name+' isolates the neck and begins tightening a choke.',.93,'ground');
    add(r.round,clock,win,lose,'finish','submission','tap',lose.name+' tries to free the grip, but there is no escape. The tap comes! '+win.name+' wins by submission.',1,'ground');
   }else{
    add(r.round,clock+12,win,lose,'striking','power shot','heavy',win.name+' connects with a huge shot! '+lose.name+' stumbles backwards.',.94);
    add(r.round,clock+5,win,lose,'striking','followup','knockdown',win.name+' surges forward with follow-up punches as '+lose.name+' drops to the canvas!',.97);
    add(r.round,clock,win,lose,'finish',fight.method,'stoppage','The referee waves it off! '+win.name+' wins by '+fight.method+'!',1);
   }
  }else add(r.round,0,null,null,'round','end','', 'The horn sounds to end round '+r.round+'.',.9);
 }
 if(fight.method.includes('Decision'))add(fight.finishRound,0,null,null,'decision','result','', 'The judges have their decision: '+fight.winner.name+' defeats '+fight.loser.name+'.',1);
 return events;
}


function liveFightStats(actions,ids,round=0){
 const out=Object.fromEntries(ids.map(id=>[id,{landed:0,attempted:0,sig:0,sigAttempt:0,kd:0,td:0,tdAttempt:0,sub:0,control:0,standing:0,clinch:0,ground:0}]));
 let top=null,prev=null;
 for(const x of actions){if(prev&&prev.round===x.round&&top!=null&&out[top]&&(!round||round===x.round))out[top].control+=Math.max(0,prev.clock-x.clock);
 if(x.phase==='round'||x.type==='escape'||x.type==='standup')top=null;
 if(x.type==='takedown'&&x.outcome==='success')top=x.actor;
 prev=x;
 if(round&&x.round!==round)continue;const v=out[x.actor];if(!v)continue;
 if(x.type==='takedown'){v.tdAttempt++;if(x.outcome==='success')v.td++}
 if((x.phase==='submission'&&x.type==='attempt')||x.type==='submission_attempt')v.sub++;
 if(x.type==='knockdown'||x.outcome==='knockdown')v.kd++;
 if(x.phase==='striking'||x.type==='ground_strike'||x.type==='knee'){
 v.attempted++;const significant=x.phase==='striking'||x.importance>=.7;if(significant)v.sigAttempt++;
 if(['landed','clean','heavy','knockdown','success'].includes(x.outcome)){v.landed++;if(significant)v.sig++;v[x.type==='ground_strike'?'ground':x.phase==='clinch'?'clinch':'standing']++}
 }
 }return out;
}
function liveStatsHTML(actions,a,c,round){const stats=liveFightStats(actions,[a.id,c.id],round),l=stats[a.id],r=stats[c.id],pct=v=>v.attempted?Math.round(v.landed/v.attempted*100):0,clock=n=>Math.floor(n/60)+':'+String(n%60).padStart(2,'0');const rows=[['Total strikes',l.landed+'/'+l.attempted,r.landed+'/'+r.attempted,l.landed,r.landed],['Significant strikes',l.sig+'/'+l.sigAttempt,r.sig+'/'+r.sigAttempt,l.sig,r.sig],['Strike accuracy',pct(l)+'%',pct(r)+'%',pct(l),pct(r)],['Knockdowns',l.kd,r.kd,l.kd,r.kd],['Takedowns',l.td+'/'+l.tdAttempt,r.td+'/'+r.tdAttempt,l.td,r.td],['Submission attempts',l.sub,r.sub,l.sub,r.sub],['Control time (ground)',clock(l.control),clock(r.control),l.control,r.control],...['standing','clinch','ground'].map(k=>[k[0].toUpperCase()+k.slice(1)+' strikes landed',l[k],r[k],l[k],r[k]])];return rows.map(([name,x,y,n,m])=>'<div style="margin:14px 0"><div style="display:flex;justify-content:space-between;gap:12px"><strong style="color:#f87171">'+x+'</strong><span>'+name+'</span><strong style="color:#60a5fa">'+y+'</strong></div><div style="display:flex;gap:4px;margin-top:6px"><div style="flex:1;background:#293445;display:flex;justify-content:flex-end"><div style="height:7px;background:#ef4444;width:'+100*n/Math.max(1,n,m)+'%"></div></div><div style="flex:1;background:#293445"><div style="height:7px;background:#3b82f6;width:'+100*m/Math.max(1,n,m)+'%"></div></div></div></div>').join('')}
let liveCommentaryTimer=null;
function startLiveCommentary(){
 const e=eventSelected();if(!e||!e.started||e.done)return;
 const b=e.bouts[e.nextFightIndex];if(!b)return;
 const problem=protectCard(e);if(problem)return alert(problem);
 const terms=beltTerms(e,b);
 if(terms.marked){b.title=true;b.titleType=terms.interim?'interim':'undisputed'}
 const a=state.fighters.find(f=>f.id===b.aid),c=state.fighters.find(f=>f.id===b.bid);if(!a||!c)return;
 if(!eventMedicalReady(e,[b]))return alert('A fighter in the upcoming bout is medically unavailable. Resolve the affected fight first.');
 const [redId,blueId]=eventFightCorners(b),red=eventDayFighter(redId),blue=eventDayFighter(blueId);
 const fight=simulateFightRounds(a,c,b.rounds,e.camps);
 const actions=fight.actionEvents||buildFightActionStream(a,c,fight);fight.actionEvents=actions;
 const lines=actions.filter(x=>x.importance>=.28);
 const overlay=document.createElement('div');overlay.id='liveCommentaryOverlay';
 overlay.style.cssText='position:fixed;inset:0;z-index:10000;background:#090e17;overflow:auto;padding:24px;box-sizing:border-box;color:#f0f4fa';
 overlay.innerHTML='<div style="max-width:850px;margin:auto">'+eventDayMetricsHTML(e)+'<h2>Live Fight Commentary</h2><h3 style="display:flex;justify-content:space-between"><span style="color:#f87171">'+esc(red.name)+'</span><span>VS</span><span style="color:#60a5fa">'+esc(blue.name)+'</span></h3><div class="row"><strong id="liveRound">Pre-fight</strong></div><div class="actions" style="margin-top:12px"><button id="liveCommentaryTab" class="primary">Commentary</button><button id="liveStatsTab">Fight Statistics</button></div><section id="liveStatsPane" hidden style="padding:18px;background:#151d29;margin:16px 0;border-radius:12px"><label>Round <select id="liveStatsRound"><option value="0">Overall</option></select></label><div id="liveStatsRows"></div></section><div id="liveFeed" aria-live="polite" style="background:#151d29;border:1px solid #334155;border-radius:12px;padding:18px;min-height:260px;max-height:55vh;overflow:auto;margin:16px 0"></div><div class="actions"><button id="livePause">Pause</button><label>Playback speed <select id="liveSpeed"><option value="2500">Slow</option><option value="1400" selected>Normal</option><option value="550">Fast</option></select></label><button id="liveNext">Next moment</button><button id="liveSkip">Skip to result</button><button class="primary" id="liveFinish" disabled>Continue event</button></div><p class="muted">Fight outcomes are finalized only when you continue. The event remains paused while you watch.</p></div>';
 document.body.appendChild(overlay);
 let index=0,paused=false,statsOpen=false;const roundSelect=overlay.querySelector('#liveStatsRound'),statsPane=overlay.querySelector('#liveStatsPane');const refreshStats=()=>{const seen=lines.slice(0,index),max=Math.max(0,...seen.map(x=>x.round));while(roundSelect.options.length<=max){const n=roundSelect.options.length;roundSelect.add(new Option('Round '+n,String(n)))}if(statsOpen)overlay.querySelector('#liveStatsRows').innerHTML=liveStatsHTML(seen,red,blue,Number(roundSelect.value));};const showStats=v=>{statsOpen=v;statsPane.hidden=!v;feed.hidden=v;overlay.querySelector('#liveStatsTab').classList.toggle('primary',v);overlay.querySelector('#liveCommentaryTab').classList.toggle('primary',!v);refreshStats()};overlay.querySelector('#liveStatsTab').onclick=()=>showStats(true);overlay.querySelector('#liveCommentaryTab').onclick=()=>showStats(false);roundSelect.onchange=refreshStats;
 const feed=overlay.querySelector('#liveFeed'),pause=overlay.querySelector('#livePause'),finish=overlay.querySelector('#liveFinish');
 const clear=()=>{if(liveCommentaryTimer){clearTimeout(liveCommentaryTimer);liveCommentaryTimer=null}};
 const step=()=>{if(index>=lines.length){clear();finish.disabled=false;pause.disabled=true;overlay.querySelector('#liveNext').disabled=true;overlay.querySelector('#liveSkip').disabled=true;return}
 const line=lines[index++],item=document.createElement('div');item.className='feed';item.textContent=line.text;feed.appendChild(item);feed.scrollTop=feed.scrollHeight;overlay.querySelector('#liveRound').textContent='Round '+line.round+' · '+Math.floor(line.clock/60)+':'+String(line.clock%60).padStart(2,'0')+' remaining';refreshStats();if(index===lines.length){step();return}};
 const schedule=()=>{clear();if(!paused&&index<lines.length)liveCommentaryTimer=setTimeout(()=>{step();schedule()},Number(overlay.querySelector('#liveSpeed').value))};
 pause.onclick=()=>{paused=!paused;pause.textContent=paused?'Resume':'Pause';schedule()};
 overlay.querySelector('#liveSpeed').onchange=schedule;
 overlay.querySelector('#liveNext').onclick=()=>{step();schedule()};
 overlay.querySelector('#liveSkip').onclick=()=>{while(index<lines.length)step()};
 finish.onclick=()=>{clear();overlay.remove();runEvent('commentary',fight)};
 step();schedule();
}
function eventMedicalReady(e,bouts){return !bouts.some(b=>[b.aid,b.bid].some(id=>{const f=state.fighters.find(x=>x.id===id);return Career.block(f,eventDate(e))||f?.unavailableUntil&&f.unavailableUntil>eventDate(e)}))}
function beltTerms(e,b){
   const ids=[b.aid,b.bid],pub=e.publication?.bouts?.find(x=>ids.every(id=>[x.aid,x.bid].some(v=>String(v)===String(id))));
   // Older counteroffers could drop the checkbox but retain the championship type.
   const type=b.titleType||pub?.titleType;
   const marked=['undisputed','interim'].includes(type)||
     [b.title,b.titleFight,b.isTitleFight,b.championship,pub?.title].some(v=>v===true||v===1);
   return {pub,marked,interim:type==='interim'};
}
function applyBeltResult(e,b,w,l,repair=false){
 if(!b.title)return;
 const promotion=eventPromotion(e),gender=w.gender||'Male',division=b.weightClass||b.eventDayCorners?.[w.id]?.division||w.division;
 const key=championshipKey(promotion,gender,division),date=eventDate(e);
 state.championships??={};
 if(repair&&!state.championships[key])return;
 const t=state.championships[key]??={promotion,gender,division,status:'vacant',defenses:0};
 const interim=b.titleType==='interim',holder=interim?'interimChampionId':'championId';
 const old=t[holder],defence=String(old)===String(w.id);
 if(repair){
  // Only recover a documented loss by the still-listed holder. Respect later management actions.
  if(String(old)!==String(l.id)||t.lastDefence>date||t.reignStart>date||
    t.history?.some(h=>h.date>date||h.date===date&&/^(strip|vacate)/i.test(h.description)))return;
 }
 if(!interim&&[w.id,l.id].some(id=>String(id)===String(t.interimChampionId))){
  t.interimChampionId=null;t.interimChampionName='';t.interimDefenses=0;
 }
 t[holder]=w.id;
 if(interim){
  t.interimChampionName=w.name;t.interimDefenses=defence?(Number(t.interimDefenses)||0)+1:0;
 }else{
  t.championName=w.name;t.defenses=defence?(Number(t.defenses)||0)+1:0;
  if(!defence)t.reignStart=date;
  t.lastDefence=date;t.status='active';
 }
 const description=w.name+(defence?' defended':' won')+' the '+(interim?'interim ':'')+'title against '+l.name;
 t.history??=[];
 if(!t.history.some(h=>h.date===date&&h.description===description))t.history.push({date,description,eventId:e.id,winnerId:w.id});
 if(!repair&&typeof socialPost==='function')socialPost('News','Championship result',description+'.',{key:'title-result-'+e.id+'-'+key+'-'+w.id});
}
// Early career files stored a result sentence instead of a structured review.
function savedBeltBouts(){
 const rows=[];
 for(const e of [...state.events].sort((a,b)=>eventDate(b).localeCompare(eventDate(a)))){
  if(!e.done&&!e.started)continue;
  for(const b of e.bouts||[]){
   const ids=[b.aid,b.bid],pair=ids.map(eventDayFighter);
   if(!pair.every(Boolean)||pair[0]===pair[1])continue;
   const names=pair.map(f=>b.eventDayCorners?.[f.id]?.name||f.name);
   const prefix=i=>(names[i]+' defeats '+names[1-i]+' by ').toLowerCase();
   const results=[b.result,...(e.done?[e.result,...(Array.isArray(e.results)?e.results:[])]:[])].filter(v=>typeof v==='string').map(v=>v.trim().toLowerCase());
   const raw=b.review?.winnerId??b.winnerId??b.winner?.id;
   const winners=ids.map((id,i)=>String(id)===String(raw)||results.some(s=>s.startsWith(prefix(i))));
   if(winners[0]===winners[1])continue;
   const idx=winners[0]?0:1,w=pair[idx],l=pair[1-idx];
   const {pub,marked,interim}=beltTerms(e,b);
   const ranks=ids.map(id=>b.eventDayCorners?.[id]?.rank);
   const champion=ranks.includes('Champion'),temporary=ranks.includes('Interim champion');
   const division=b.weightClass||pub?.weightClass||b.eventDayCorners?.[w.id]?.division||w.division;
   const key=championshipKey(eventPromotion(e),w.gender||'Male',division);
   const sameClass=ids.every(id=>b.eventDayCorners?.[id]?.division===division);
   rows.push({e,b,w,l,key,division,marked:marked||sameClass&&(champion||temporary),interim:champion?false:temporary||interim});
  }
 }
 return rows;
}
function repairCandidate(row){
 const {e,l,key,interim}=row,t=state.championships?.[key],date=eventDate(e);
 if(!t||t.lastDefence>date||t.reignStart>date||t.history?.some(h=>h.date>date||h.date===date&&/^(strip|vacate)/i.test(h.description)))return false;
 return String(interim?t.interimChampionId:t.championId)===String(l.id);
}
function restoreBelt(row){
 const {e,b,w,l,division,interim}=row;
 if(!repairCandidate(row))return false;
 b.title=true;b.titleType=interim?'interim':'undisputed';
 applyBeltResult(e,{...b,weightClass:division},w,l,true);
 delete state.rankMovement?.[row.key];
 return true;
}
function recoverBeltResults(){
 if(state.beltResultsVersion>=4)return;
 // Apply successive missed title changes in fight order, respecting later title history.
 for(const row of savedBeltBouts().reverse()){
  if(row.marked)restoreBelt(row);
 }
 state.beltResultsVersion=4;
}
function runEvent(mode='instant',preparedFight=null){
 const e=eventSelected();
 if(!e||e.done||eventDate(e)>state.date)return;
 processFightWeek(e);
 const invalid=protectCard(e);if(invalid)return alert(invalid);
 if(!preparedFight){
 if(e.acceptedHold)return alert('Find an opponent for the accepted fighter or release them before starting the event.');
 if(!e.started&&(e.injuryWithdrawals||[]).some(w=>!w.resolved))return alert('Resolve withdrawals in the event editor before starting this event.');
 const pending=e.started?[e.bouts[e.nextFightIndex]].filter(Boolean):e.bouts;
 if(!eventMedicalReady(e,pending))return alert('A fighter in the upcoming bout is medically unavailable. Resolve the affected fight first.');
 }
 if(!e.started){if(e.bouts.length>15||!e.finalised||!e.tickets||changedCard(e))return alert('Publish the finalised card and any outstanding changes first.');if(!e.bouts.length)return alert('Add at least one fight before starting the event.');e.started=true;e.nextFightIndex=e.bouts.length-1;e.results=[];e.pursesPaid=0;e.finishers=[];e.bestFightScore=-1;eventDayStartSnapshot(e);e.reviewPreHype=e.eventDaySnapshot.hype;save();render();return}
 if(!['instant','commentary'].includes(mode))return alert('3D simulation is not available yet.');
 const b=e.bouts[e.nextFightIndex];if(!b)return;
 const terms=beltTerms(e,b);
 if(terms.marked){b.title=true;b.titleType=terms.interim?'interim':'undisputed'}
 const a=state.fighters.find(f=>f.id===b.aid),c=state.fighters.find(f=>f.id===b.bid);if(!a||!c)return alert('Missing fighter in card.');const fight=preparedFight||simulateFightRounds(a,c,b.rounds,e.camps);const w=fight.winner,l=fight.loser,method=fight.method;const reviewPre=reviewContext(e,b,a,c);const damage=Math.min(100,fight.damage[l.id]);const winDamage=Math.min(100,fight.damage[w.id]);b.roundResults=fight.rounds;b.actionEvents=mode==='commentary'?(fight.actionEvents||buildFightActionStream(a,c,fight)):[];b.fightStatistics={overall:liveFightStats(fight.actionEvents||[],[a.id,c.id]),rounds:Object.fromEntries(fight.rounds.map(r=>[r.round,liveFightStats(fight.actionEvents||[],[a.id,c.id],r.round)]))};b.scorecards=fight.judgeCards||fight.scores;b.rulesetId=fight.rulesetId||mmaRulesForPromotion(a.promotion).id;b.finishRound=fight.finishRound;b.simulationMode=mode;b.commentary=b.actionEvents.length?b.actionEvents.map(x=>'R'+x.round+' '+Math.floor(x.clock/60)+':'+String(x.clock%60).padStart(2,'0')+' '+x.text):[];if(b.permanentMoveId!=null){const moving=[a,c].find(f=>f.id===b.permanentMoveId);if(moving&&eligibleFightDivision(a,c)&&[a.division,c.division].includes(b.weightClass)){moving.division=b.weightClass;moving.pendingDivisionDebut=null;}}const priorRanks=rankingSnapshot();
 applyBeltResult(e,b,w,l);recordRankingResult(w,l,method,false,priorRanks);w.wins++;l.losses++;changeFighterMorale(w,Math.min(14,7+Math.min(5,Number(w.winStreak)||0)), 'Fight victory');const previousLosses=Number(l.lossStreak)||0;
 const persistence=Number(ensureFighterPersonality(l)&&l.hiddenPersonalityFactors.persistence);
 const streakSensitivity=persistence>=80?.35:persistence>=60?.65:persistence>=40?1:persistence>=20?1.3:1.6;
 const streakPenalty=Math.min(3,previousLosses*.75)*streakSensitivity;
 changeFighterMorale(l,-(4+streakPenalty),previousLosses?'Fight defeat — losing streak':'Fight defeat');w.winStreak=(Number(w.winStreak)||0)+1;w.lossStreak=0;l.lossStreak=(Number(l.lossStreak)||0)+1;l.winStreak=0;fighterPostLossBreak(l);const winGrowth=updateFighterDevelopment(w,true,method,winDamage,l),lossGrowth=updateFighterDevelopment(l,false,method,damage,w);b.damage=damage;l.lastDamage=damage;w.lastDamage=winDamage;l.lastDamageDate=w.lastDamageDate=state.date;b.potentialChanges={[w.id]:winGrowth,[l.id]:lossGrowth};const review=createFightReview(e,b,a,c,fight,reviewPre);e.reviewBoutIndex=e.nextFightIndex;e.eventDaySelected=e.nextFightIndex;e.eventDayExpanded=null;e.eventDayPane='card';if(typeof increaseRivalry==='function'){if(typeof resolveFightRivalry==='function')resolveFightRivalry(a,c,method,fight.officialDecision||method);else increaseRivalry(a,c,method.includes('Decision')?13:8,'Fight result');if(typeof socialPost==='function'){socialPost('Fans',w.name+' defeats '+l.name,(review?review.fanReaction+' fan reaction: '+reviewDescription(review):'Fans react to '+w.name+' winning by '+method+' at '+e.name+'.'),{key:'result-'+e.id+'-'+w.id+'-'+l.id,localEngagement:localNoise(b),eventPrestige:e.eventDaySnapshot?.eventPrestige});if(!method.includes('Decision'))socialPost('News','Finish at '+e.name,w.name+' defeats '+l.name+' by '+method+'.',{key:'finish-'+e.id+'-'+w.id});const personality=typeof ensureFighterPersonality==='function'?ensureFighterPersonality(w):null;const competitive=Number(w.hiddenPersonalityFactors?.competitiveness??50);if(competitive>60||w.popularity>65)socialPost('Fighters',w.name+' reacts',competitive>70?'I wanted this challenge and delivered. Ready for whoever is next.':'Grateful for the opportunity. On to the next fight.',{key:'fighter-reaction-'+e.id+'-'+w.id});if(l.popularity>65&&Number(l.hiddenPersonalityFactors?.competitiveness??50)>70)socialPost('Fighters',l.name+' responds','I will learn from this result and come back stronger.',{key:'fighter-reaction-'+e.id+'-'+l.id})}}b.result=w.name+' defeats '+l.name+' by '+method+' (round '+fight.finishRound+(method.includes('Decision')?', '+fight.scores[w.id]+'-'+fight.scores[l.id]:'')+')';e.results.push(b.result);const score=review?.score??-1;if(score>(e.bestFightScore??-1)||review&&e.bestFightScore>100){e.bestFightScore=score;e.bestFight=a.name+' vs '+c.name}if(!method.includes('Decision')){e.finishers=e.finishers||[];e.finishers.push(w.name)}for(const f of [a,c]){const contract=state.contracts.find(x=>x.id===f.id);if(contract){e.pursesPaid=(e.pursesPaid||0)+contract.show+Number(b.extraFightGuarantees?.[f.id]||0)+(f===w?contract.win:0);contract.fights=Math.max(0,contract.fights-1)}Career.afterFight(f,f===w?l:w,f===w?winDamage:damage,method,f===l,fight.actionEvents,e,b)}
 const crowd=eventCrowd(e),lastCrowd=crowd?.timeline.at(-1);
 if(lastCrowd?.bout===b&&Math.abs(lastCrowd.change)>=5&&typeof socialPost==='function')socialPost('Fans',lastCrowd.change>0?'Crowd erupts after '+eventBoutName(b):'Crowd energy fades at '+e.name,lastCrowd.change>0?'The audience is responding to the action.':'The audience is waiting for a more exciting matchup.',{key:'crowd-'+e.id+'-'+e.nextFightIndex});
 e.nextFightIndex--;
 if(e.nextFightIndex<0){
 const p=e.eventDaySnapshot||forecast(e);
 e.result=e.results[0];e.awards={fight:e.bestFight||'N/A',performances:eventPerformanceAwards(e).length?eventPerformanceAwards(e):e.finishers.slice(0,2)};
 e.actualProfit=p.revenue-(e.activationPaid||0)-(e.backupFees||0)-e.pursesPaid-e.venueCost-e.production-(e.staffing||0)-(e.security||0)-(e.insurance||0)-(e.logistics||0)-e.marketing-e.bonuses-(e.extraMarketing||0);
 e.done=true;eventDayFinalize(e,p);state.cash+=e.actualProfit+(e.extraMarketing||0)+(e.backupFees||0)+(e.activationPaid||0);log(e.name+' completed: '+e.results.length+' bouts, net '+money(e.actualProfit)+'.');if(typeof socialPost==='function'){socialPost('News',e.name+' results',e.results.length+' fights completed. '+(e.finishers?.length?'Notable finishes by '+e.finishers.slice(0,2).join(' and ')+'.':'Full results are available in Events.'),{key:'event-complete-'+e.id,eventPrestige:e.eventDaySnapshot?.eventPrestige});if(state.social?.fanbases?.[state.player]){const fb=state.social.fanbases[state.player];const boost=Math.max(0,Math.min(1.2,(p.hype-45)/70));fb.prestige=Math.min(100,fb.prestige+boost);fb.fans=Math.round(fb.fans*(1+Math.max(0,p.hype-35)/5000*(crowd?reviewClamp(1+(crowd.current-crowd.initial)/100,.8,1.2):1)));state.prestige=Math.round(fb.prestige)}}
 e.eventDayPrestigeAfter=Number(state.social?.fanbases?.[state.player]?.prestige??state.prestige??0);e.eventDayFansAfter=state.social?.fanbases?.[state.player]?.fans;e.eventDayPublicReactions=eventSocialPosts(e).slice(0,24).map(p=>({key:p.key,type:p.type,headline:p.headline,body:p.body,likes:p.likes}));
 }
 save();render();
}
function migrateEvents(){if(state){state.events.forEach(eventNormalize);recoverBeltResults();state.events.forEach(protectCard);state.events.forEach(syncCamps);state.events.forEach(processFightWeek)}}
migrateEvents();save();const baseBind=bind;bind=function(){baseBind();if(tab!=='Events'||state?.eventScreen!=='edit')plannerUndo=null;if(tab==='Events'){bindEventManager();const e=eventSelected();if(state.eventScreen==='edit'&&e&&!e.done&&!e.started)bindPlanner(e)}};
if(typeof s2Record==='function'){const originalReviewSocialRecord=s2Record;s2Record=function(p,options){originalReviewSocialRecord(p,options);reviewSocialGrowth(p)}}

/* Event day: one dedicated screen over the existing career/event simulation.
   Persist only view selections and actual event snapshots, not duplicate outcomes. */
function eventDayFighter(id){return state.fighters.find(f=>String(f.id)===String(id))}
function eventDayCornerSnapshot(f){
 if(!f)return null;
 return {name:f.name,nationality:f.nationality,record:(f.wins||0)+'–'+(f.losses||0)+((f.draws||0)?'–'+f.draws:''),rank:fighterCardRanking(f),division:f.division,ability:Number(f.skill)||0,popularity:Number(f.popularity)||0,trainingSessions:Array.isArray(f.gymSessions)?f.gymSessions.filter(x=>x.date>=addDays(state.date,-14)&&x.date<=state.date).length:null};
}
// Corner order is a presentation rule shared by booking, commentary and reviews.
// Keep aid/bid intact: contracts, negotiation offers and judge cards use that order.
function eventFightCorners(b){
 const original=[b.aid,b.bid];
 if(original.some(id=>id==null))return original;
 if(original.includes(b.cornerRedId))return [b.cornerRedId,original.find(id=>id!==b.cornerRedId)];
 // Preserve the original order of older results which have no pre-fight snapshot.
 if((b.result||b.review)&&!b.eventDayCorners)return original;
 const snapshot=id=>b.eventDayCorners?.[id]||eventDayCornerSnapshot(eventDayFighter(id));
 const score=id=>{
  const f=snapshot(id),label=f?.rank||'',champion=label==='Champion'?2:label==='Interim champion'?1:0;
  const match=label.match(/^#(\d+)$/),rank=match?Number(match[1]):Infinity;
  return {champion,rank};
 };
 const a=score(b.aid),c=score(b.bid);
 return c.champion>a.champion||(c.champion===a.champion&&c.rank<a.rank)?[b.bid,b.aid]:original;
}
// Use the existing demand calculation, with the same social/title/card-position
// contributions as eventFanHype. Freeze the value before the fights begin.
function eventBoutHype(b,e=eventSelected()){
 if(Number.isFinite(b.eventDayHype))return b.eventDayHype;
 if(b.result||b.review||!e)return null;
 const factors=eventBoutFactors(e,b);
 if(!factors)return null;
 const benefit=typeof campaignLift==='function'&&publicCard(e).some(x=>fightKey(x)===fightKey(b))?Math.max(-8,Math.min(8,campaignLift(e)*.35)):0;
 return Math.round(reviewClamp(eventRatingWeighted(factors,EVENT_HYPE_WEIGHTS)+benefit));
}
function eventBoutName(b){
 const [red,blue]=eventFightCorners(b);
 return [red,blue].map(id=>b.eventDayCorners?.[id]?.name||b.review?.participants?.[id]?.name||eventDayFighter(id)?.name||'Unknown').join(' vs ');
}
function eventCrowdLabel(value){
 return value>=85?'Electric':value>=70?'Excited':value>=55?'Engaged':value>=40?'Subdued':'Restless';
}
function localNoise(b){
 return Math.max(0,...Object.values(b?.localFans||{}).map(x=>x.hype))*.42;
}
function eventCrowdShift(previous,b){
 const r=b.review;if(!r||!Number.isFinite(r.score))return previous;
 const p=r.parts||{},part=key=>Number.isFinite(p[key])?p[key]:r.score;
 // Finishing threats are most influential; dramatic moments and pace follow.
 const quality=.30*part('threats')+.25*part('drama')+.23*part('pace')+.12*part('competition')+.10*r.score;
 const loser=[b.aid,b.bid].find(id=>String(id)!==String(r.winnerId));
 const w=b.eventDayCorners?.[r.winnerId],l=b.eventDayCorners?.[loser];
 const surprise=w&&l&&Number.isFinite(w.ability)&&Number.isFinite(l.ability)?reviewClamp((l.ability-w.ability)/14,0,2):0;
 const popular=Number.isFinite(w?.popularity)?Math.max(0,(w.popularity-65)/35):0;
 const expectation=Number.isFinite(r.expectation)?r.expectation:60;
 return Math.round(reviewClamp(previous+reviewClamp(localNoise(b)*(.25+part('drama')/100)+(quality-previous)*.22+(r.score-expectation)*.055+surprise+popular,-10,10)));
}
// Replaying immutable reviews makes this deterministic across instant sim,
// commentary, repeated renders, and save/resume. No fabricated legacy results.
function eventCrowd(e){
 const p=e.eventDaySnapshot||e.eventDayFinancials||e.eventDayMetricEstimate;
 if(!p||!Number.isFinite(p.hype)||!Number.isFinite(p.attendance))return null;
 const initial=Math.round(reviewClamp(35+p.hype*.43+Math.min(1,p.attendance/Math.max(1,e.capacity||p.attendance||1))*15));
 let current=initial;const timeline=[];
 for(const b of [...e.bouts].reverse()){
  if(!b.review||!Number.isFinite(b.review.score))continue;
  const before=current;current=eventCrowdShift(current,b);
  timeline.push({bout:b,before,after:current,change:current-before});
 }
 return {initial,current,timeline,partial:e.bouts.filter(b=>b.result||b.review).length>timeline.length,estimated:!!p.estimated};
}
function eventRating(e){
 const entries=e.bouts.filter(b=>Number.isFinite(b.review?.score)).map(b=>({b,score:b.review.score,weight:b.slot==='Main Event'?1.35:b.slot==='Co-Main Event'?1.2:1}));
 if(!entries.length)return null;
 const weight=entries.reduce((n,x)=>n+x.weight,0),score=Math.round(entries.reduce((n,x)=>n+x.weight*x.score,0)/weight);
 return {score,stars:reviewStars(score),count:entries.length,total:e.bouts.length};
}
function eventStandouts(e){
 return e.bouts.flatMap(b=>Object.entries(b.review?.participants||{}).filter(([,p])=>Number.isFinite(p.score)).map(([id,p])=>({...p,id,b}))).sort((a,b)=>b.score-a.score);
}
function eventPerformanceAwards(e){
 const candidates=eventStandouts(e).filter(p=>p.won&&!/decision/i.test(p.b.review.method));
 return [...new Set(candidates.map(p=>p.name))].slice(0,2);
}
function eventAwardWatch(e){
 const leader=e.bouts.filter(b=>Number.isFinite(b.review?.score)).sort((a,b)=>b.review.score-a.review.score)[0];
 if(!leader)return '<section class="panel ed-award-watch"><h3>Award watch</h3><p class="muted">Contenders appear after the first fight.</p></section>';
 const performances=eventPerformanceAwards(e);
 return '<section class="panel ed-award-watch"><h3>Award watch'+(!e.done?' <span class="muted">· provisional</span>':'')+'</h3><div class="muted">Fight of the Night</div><strong>'+esc(eventBoutName(leader))+'</strong> '+reviewStarsHTML(leader.review.stars)+'<div class="muted" style="margin-top:8px">Performance of the Night contenders</div><strong>'+esc(performances.join(', ')||'None yet')+'</strong></section>';
}
function eventDayInline(e,b,i){
 const hype=eventBoutHype(b,e),r=b.review;
 const hypeHTML=hype==null?'':'<div class="ed-inline-hype"><span class="muted">Fight hype</span> <strong class="ed-gold">'+hypeMeter(hype,e,fightKey(b))+'</strong></div>';
 if(r)return '<div class="ed-expanded" id="ed-expanded-'+i+'">'+hypeHTML+'<div class="row"><strong>Fight review</strong>'+reviewStarsHTML(r.stars)+'</div><p>'+esc(reviewDescription(r))+'</p><p class="muted">'+esc(r.fanReaction)+'</p>'+eventDayStats(b)+'</div>';
 if(b.result||e.done)return '<div class="ed-expanded" id="ed-expanded-'+i+'">'+hypeHTML+'<p class="muted">'+esc(publicFightResult(b.result)||'Completed')+'</p>'+eventDayStats(b)+'</div>';
 const [red,blue]=eventFightCorners(b),a=eventDayFighter(red),c=eventDayFighter(blue);
 if(!a||!c)return '<div class="ed-expanded" id="ed-expanded-'+i+'">'+hypeHTML+'<p class="muted">Fighter information unavailable.</p></div>';
 const rows=[['Age',a.age,c.age],['Ability',a.skill,c.skill],['Popularity',a.popularity,c.popularity],['Fighting style',FIGHTING_STYLES[ensureFightingStyle(a)]?.label,FIGHTING_STYLES[ensureFightingStyle(c)]?.label],['Training sessions (14d)',b.eventDayCorners?.[red]?.trainingSessions,b.eventDayCorners?.[blue]?.trainingSessions]];
 return '<div class="ed-expanded" id="ed-expanded-'+i+'">'+hypeHTML+'<div class="ed-tale-rows">'+rows.map(([label,x,y])=>'<div><strong>'+esc(x??'—')+'</strong><span>'+esc(label)+'</span><strong>'+esc(y??'—')+'</strong></div>').join('')+'</div></div>';
}
function eventSocialPosts(e){
 if(e.done&&Array.isArray(e.eventDayPublicReactions))return e.eventDayPublicReactions;
 return (state.social?.posts||[]).filter(p=>['result-','finish-','fighter-reaction-','title-result-','crowd-','campaign-','release-','withdraw-','rumour-','bout-','publicity-','milestone-','event-complete-'].some(x=>(x==='event-complete-'||x==='milestone-')?String(p.key||'')===x+e.id:String(p.key||'').startsWith(x+e.id+'-')));
}
function eventReportExtras(e){
 const rating=eventRating(e),crowd=eventCrowd(e),standouts=eventStandouts(e).slice(0,3);
 const fights=e.bouts.map((b,i)=>b.review?'<button class="ed-report-fight" data-ed-bout="'+i+'"><span>'+esc(eventBoutName(b))+'</span>'+reviewStarsHTML(b.review.stars)+'</button>':'<div class="ed-report-fight"><span>'+esc(eventBoutName(b))+'</span><span class="muted">Not rated</span></div>').join('');
 const popular=eventStandouts(e).filter(p=>Number.isFinite(p.popularityChange)).sort((a,b)=>b.popularityChange-a.popularityChange);
 // Keep all recorded fighter deltas, not only the winners.
 const deltas=popular.map(p=>'<div class="ed-finance-row"><span>'+esc(p.name)+'</span><strong class="'+(p.popularityChange>0?'good':p.popularityChange<0?'bad':'muted')+'">'+(p.popularityChange>0?'+':'')+p.popularityChange+'</strong></div>').join('');
 const fans=Number.isFinite(e.eventDayFansAfter)&&Number.isFinite(e.eventDaySnapshot?.fans)?e.eventDayFansAfter-e.eventDaySnapshot.fans:null;
 const posts=eventSocialPosts(e),headlinePosts=posts.filter(p=>p.type==='News').slice(0,4),fanPosts=posts.filter(p=>p.type==='Fans'||p.type==='Fighters').slice(0,4);
 return '<div class="ed-finance-row"><span>Event prestige at start</span>'+eventPrestigeStars(e.eventDaySnapshot?.eventPrestige??e.eventDayFinancials?.eventPrestige)+'</div><div class="ed-event-rating"><span class="muted">Overall event rating</span><div>'+reviewStarsHTML(rating?.stars)+'</div><strong>'+(rating?rating.stars.toFixed(1)+' / 5':'Not rated')+'</strong><span class="muted">'+(rating?rating.count+' of '+rating.total+' fights rated · '+esc(reviewLabel(rating.stars)):'No recorded fight ratings')+'</span></div>'+
 '<h3>Audience response</h3><div class="ed-finance-row"><span>Crowd atmosphere</span><strong>'+(crowd?crowd.initial+' → '+crowd.current+' / 100 · '+eventCrowdLabel(crowd.current)+(crowd.partial?' (partial record)':''):'Not recorded')+'</strong></div><div class="ed-finance-row"><span>Fanbase change</span><strong>'+(fans==null?'Not recorded':(fans>=0?'+':'')+fans.toLocaleString())+'</strong></div>'+
 (crowd?.timeline.length?'<details class="ed-round"><summary>Crowd reaction by fight</summary>'+crowd.timeline.map(t=>'<div class="ed-finance-row"><span>'+esc(eventBoutName(t.bout))+'</span><strong class="'+(t.change>0?'good':t.change<0?'bad':'muted')+'">'+(t.change>=0?'+':'')+t.change+' · '+t.after+'/100</strong></div>').join('')+'</details>':'')+
 '<h3 style="margin-top:22px">Fight ratings</h3>'+fights+'<h3 style="margin-top:22px">Standout performances</h3>'+(standouts.length?standouts.map(p=>'<div class="ed-finance-row"><span>'+esc(p.name)+'</span>'+reviewStarsHTML(p.stars)+'</div>').join(''):'<p class="muted">Not recorded</p>')+
 '<h3 style="margin-top:22px">Fighter popularity changes</h3>'+(deltas||'<p class="muted">Not recorded</p>')+
 '<h3 style="margin-top:22px">Media &amp; fan reaction</h3>'+([...headlinePosts,...fanPosts].map(p=>'<div class="feed"><span class="muted">'+esc(p.type)+'</span><br><strong>'+esc(p.headline)+'</strong><p>'+esc(p.body||'')+'</p></div>').join('')||'<p class="muted">No recorded public reactions.</p>');
}

function eventDayStartSnapshot(e){
 e.promotion=eventPromotion(e);e.eventSequence=eventNumber(e);
 const p=forecast(e);
 e.hypeLockedOn=state.date;
 if(e.tickets){
  p.hype=audienceHype(e);p.attendance=e.tickets.sold;p.ticketRevenue=e.tickets.gross-e.tickets.refunds;
  p.revenue=p.ticketRevenue+p.broadcastRevenue+p.sponsorship;
 }
 for(const b of e.bouts){
  b.localFans=Object.fromEntries([b.aid,b.bid].map(id=>[id,localSupport(eventDayFighter(id),e,b)]));
  b.eventDayHype=eventBoutHype(b,e);b.eventDayCorners=Object.fromEntries([b.aid,b.bid].map(id=>[id,eventDayCornerSnapshot(eventDayFighter(id))]));delete b.cornerRedId;b.cornerRedId=eventFightCorners(b)[0];}
 e.eventDaySnapshot={attendance:p.attendance,hype:p.hype,eventPrestige:p.eventPrestige,eventNumber:e.eventSequence,prestige:Number(state.social?.fanbases?.[state.player]?.prestige??state.prestige??0),fans:state.social?.fanbases?.[state.player]?.fans,revenue:p.revenue,ticketRevenue:p.ticketRevenue,broadcastRevenue:p.broadcastRevenue,sponsorship:p.sponsorship};
 e.eventDaySelected=e.nextFightIndex;e.eventDayExpanded=null;e.eventDayPane='card';
 const milestone=eventMilestone(e.eventSequence);if(milestone.label&&typeof socialPost==='function')socialPost('News',e.name+' — '+milestone.label,eventPromotion(e)+' reaches a career milestone.',{key:'milestone-'+e.id,eventPrestige:p.eventPrestige});
}
function eventDayFinalize(e,p){
 const costs=[['Fighter purses',e.pursesPaid||0],...(e.activationPaid?[['Backup activation purses',e.activationPaid]]:[]),...(e.backupFees?[['Backup preparation fees',e.backupFees]]:[]),['Venue',e.venueCost||0],['Production',e.production||0],['Staffing',e.staffing||0],['Security',e.security||0],['Insurance',e.insurance||0],['Logistics',e.logistics||0],['Marketing',(e.marketing||0)+(e.extraMarketing||0)],['Bonuses',e.bonuses||0]];
 e.eventDayFinancials={attendance:p.attendance,hype:p.hype,eventPrestige:p.eventPrestige??null,eventNumber:e.eventSequence??p.eventNumber,revenue:p.revenue,ticketRevenue:p.ticketRevenue,broadcastRevenue:p.broadcastRevenue,sponsorship:p.sponsorship,costs,totalCosts:costs.reduce((n,x)=>n+Number(x[1]),0),profit:e.actualProfit};
 settleTicketValue(e);
 e.eventDayPane='summary';
}
function eventDayStage(e,i){return e.bouts[i].result||e.bouts[i].review||e.done?'Completed':i===e.nextFightIndex?'Up next':'Scheduled'}
function eventDayCorner(b,id,side){
 const f=eventDayFighter(id),s=b.eventDayCorners?.[id]||eventDayCornerSnapshot(f)||{name:'Unknown fighter',record:'—',rank:'Not recorded'};
 const r=b.review?.participants?.[id],done=!!b.result||!!b.review;
 const flag=f?fighterFlag(s):'';
 return '<span class="ed-corner '+side+'"><span class="ed-avatar">'+(f?reviewPortrait(f):'')+'</span><span class="ed-corner-info"><span class="ed-name">'+(side==='red'?flag:'')+'<strong>'+esc(s.name)+'</strong>'+(side==='blue'?flag:'')+'</span><span class="ed-record">'+esc(s.record)+'</span><span class="ed-rank '+(/champion/i.test(s.rank)?'ed-champion':'')+'">'+esc(s.rank)+'</span>'+(b.localFans?.[id]?.level?'<span class="ed-gold">'+(b.localFans[id].level===3?'Hometown support':'Local support')+'</span>':'')+(done&&r?'<span class="ed-outcome '+(r.won?'good':'muted')+'">'+(r.won?'Winner':'Defeated')+' '+reviewStarsHTML(r.stars)+'</span>':'')+'</span></span>';
}
function eventDayCard(e){
 return '<section class="ed-card panel"><div class="ed-section-head"><h2>Fight card</h2><span class="muted">'+e.bouts.length+' bouts</span></div><div class="ed-corner-labels"><span>RED CORNER</span><span>BLUE CORNER</span></div>'+e.bouts.map((b,i)=>{
  const stage=eventDayStage(e,i),r=b.review,selected=i===e.eventDaySelected,division=b.weightClass||eventDayFighter(b.aid)?.division||eventDayFighter(b.bid)?.division||'';
  const winner=r?.participants?.[r.winnerId]?.name,[redId,blueId]=eventFightCorners(b),expanded=e.eventDayExpanded===i,hype=eventBoutHype(b,e),group=['Main Event','Co-Main Event','Main Card'].includes(b.slot||'Main Card')?'Main card':b.slot==='Early Prelims'?'Early prelims':'Prelims',prev=e.bouts[i-1],prevGroup=prev?(['Main Event','Co-Main Event','Main Card'].includes(prev.slot||'Main Card')?'Main card':prev.slot==='Early Prelims'?'Early prelims':'Prelims'):null;
  return (group!==prevGroup?'<h3 class="ed-group-heading">'+group+'</h3>':'')+'<article class="ed-bout-wrap"><button type="button" data-ed-bout="'+i+'" aria-expanded="'+expanded+'" aria-controls="ed-expanded-'+i+'" aria-pressed="'+selected+'" class="ed-bout '+(selected?'ed-selected ':'')+(stage==='Up next'?'ed-next':'')+'"><span class="ed-bout-top"><strong class="ed-slot">'+esc(b.slot||'Main Card')+(b.title?' · TITLE FIGHT':'')+'</strong><span class="ed-status '+(stage==='Completed'?'good':stage==='Up next'?'ed-gold':'muted')+'">'+esc(stage)+' <span aria-hidden="true">'+(expanded?'▴':'▾')+'</span></span></span><span class="ed-corners">'+eventDayCorner(b,redId,'red')+'<span class="ed-vs">VS</span>'+eventDayCorner(b,blueId,'blue')+'</span><span class="ed-division">'+esc(division)+(b.title?' Championship':'')+' · '+(Number(b.rounds)||3)+' rounds'+(hype==null?'':' · <span class="ed-gold">Hype '+hypeMeter(hype,e,fightKey(b))+'</span>')+'</span>'+(stage==='Completed'?'<span class="ed-result">'+(r?'<span>'+esc(winner||'')+' · <span class="ed-method '+(/decision/i.test(r.method)?'decision':'finish')+'">'+esc(r.method)+'</span> · R'+r.round+'</span>'+reviewStarsHTML(r.stars):'<span>'+esc(publicFightResult(b.result)||'Completed – no recorded review')+'</span>')+'</span>':'')+'</button>'+(expanded?eventDayInline(e,b,i):'<div id="ed-expanded-'+i+'" hidden></div>')+'</article>';
 }).join('')+'</section>';
}
function eventDayTale(b){
 const [redId,blueId]=eventFightCorners(b),a=eventDayFighter(redId),c=eventDayFighter(blueId);
 if(!a||!c)return '<p class="muted">Fighter data unavailable.</p>';
 const fields=[['Age',a.age,c.age],['Height',a.height,c.height],['Reach',a.reach,c.reach],['Weight class',b.weightClass||a.division,b.weightClass||c.division],['Fighting style',FIGHTING_STYLES[ensureFightingStyle(a)]?.label,FIGHTING_STYLES[ensureFightingStyle(c)]?.label],['Ability',a.skill,c.skill],['Popularity',a.popularity,c.popularity]];
 return '<section class="panel ed-detail"><div class="ed-section-head"><h2>Tale of the Tape</h2><span class="muted">'+esc(b.slot)+'</span></div><div class="ed-tale-portraits">'+[a,c].map((f,i)=>'<div class="ed-tale-fighter '+(i?'blue':'red')+'">'+reviewPortrait(f)+'<h3>'+esc(f.name)+'</h3><span class="muted">'+esc(b.eventDayCorners?.[f.id]?.record||eventDayCornerSnapshot(f).record)+'</span></div>').join('')+'</div><div class="ed-tale-rows">'+fields.map(([k,x,y])=>'<div><strong>'+esc(x??'—')+'</strong><span>'+esc(k)+'</span><strong>'+esc(y??'—')+'</strong></div>').join('')+'</div></section>';
}
function eventDayStats(b){
 const data=b.fightStatistics;if(!data?.overall)return '';
 const [redId,blueId]=eventFightCorners(b),reversed=redId!==b.aid;
 const table=stats=>{const a=stats[redId],c=stats[blueId];if(!a||!c)return '<p class="muted">Statistics unavailable.</p>';
  const time=n=>Math.floor((n||0)/60)+':'+String(Math.floor((n||0)%60)).padStart(2,'0');
  const rows=[['Total strikes',a.landed+'/'+a.attempted,c.landed+'/'+c.attempted],['Significant strikes',a.sig+'/'+a.sigAttempt,c.sig+'/'+c.sigAttempt],['Knockdowns',a.kd,c.kd],['Takedowns',a.td+'/'+a.tdAttempt,c.td+'/'+c.tdAttempt],['Submission attempts',a.sub,c.sub],['Ground control',time(a.control),time(c.control)]];
  return '<div class="ed-tale-rows">'+rows.map(([k,x,y])=>'<div><strong>'+esc(x??'—')+'</strong><span>'+esc(k)+'</span><strong>'+esc(y??'—')+'</strong></div>').join('')+'</div>'};
 const cards=Array.isArray(b.scorecards)&&b.review?.method?.includes('Decision')?'<h3>Judges’ scorecards</h3>'+b.scorecards.map((j,i)=>'<div class="ed-tale-rows"><div><strong>'+esc(reversed?j.b:j.a)+'</strong><span>Judge '+(i+1)+'</span><strong>'+esc(reversed?j.a:j.b)+'</strong></div></div>').join(''):'';
 return '<section class="panel ed-detail"><h2>Fight statistics</h2>'+table(data.overall)+Object.entries(data.rounds||{}).map(([r,v])=>'<details class="ed-round"><summary>Round '+esc(r)+'</summary>'+table(v)+'</details>').join('')+cards+'</section>';
}
function eventDaySocial(e){
 const posts=eventSocialPosts(e).slice(0,15);
 return '<section class="panel"><h2>Event social feed</h2>'+(posts.length?posts.map(p=>'<div class="feed"><strong>'+esc(p.headline)+'</strong><p>'+esc(p.body||'')+'</p><span class="muted">'+esc(p.type||'News')+' · '+Number(p.likes||0).toLocaleString()+' likes</span></div>').join(''):'<p class="muted">Public reactions will appear as fights finish.</p>')+'</section>';
}
function eventDaySummary(e){
 if(!e.done)return '';
 const f=e.eventDayFinancials,rows=f?[['Gate revenue',f.ticketRevenue],['Broadcast / PPV revenue',f.broadcastRevenue],['Sponsorship',f.sponsorship],['Total revenue',f.revenue],...f.costs.map(([k,v])=>[k,-v]),['Total expenses',-f.totalCosts]]:[];
 const moneyRow=([k,v])=>'<div class="ed-finance-row"><span>'+esc(k)+'</span><strong>'+esc(money(v))+'</strong></div>';
 const reviewed=e.bouts.filter(b=>b.review),reaction=reviewed.length?reviewFanReaction(reviewed.reduce((n,b)=>n+b.review.score-b.review.expectation,0)/reviewed.length):'Not recorded';
 const prestige=e.eventDaySnapshot&&Number.isFinite(e.eventDayPrestigeAfter)?(e.eventDayPrestigeAfter-e.eventDaySnapshot.prestige).toFixed(1):null;
 return '<section class="panel ed-detail"><h2>Post-Event Review</h2><div class="ed-summary-stats"><div><span class="muted">Fan reaction</span><strong>'+esc(reaction)+'</strong></div><div><span class="muted">Prestige change</span><strong>'+(prestige!=null?(Number(prestige)>0?'+':'')+prestige:'Not recorded')+'</strong></div><div><span class="muted">Attendance</span><strong>'+esc(f?f.attendance.toLocaleString():'Not recorded')+'</strong></div></div>'+eventReportExtras(e)+'<h3 style="margin-top:22px">Event awards</h3><div class="feed"><span class="ed-gold">Fight of the Night</span><strong> '+esc(e.awards?.fight||'Not recorded')+'</strong></div><div class="feed"><span class="ed-gold">Performance awards</span><strong> '+esc(e.awards?.performances?.join(', ')||'None')+'</strong></div><h3 style="margin-top:24px">Financial results</h3>'+(f?rows.map(moneyRow).join(''):'<p class="muted">Detailed financial records were not saved for this older event.</p>')+'<div class="ed-finance-total"><span>Net profit / loss</span><strong class="'+(Number(e.actualProfit)>=0?'good':'bad')+'">'+esc(money(e.actualProfit||0))+'</strong></div></section>';
}
function eventDayDetail(e){
 if(e.eventDayPane==='social')return eventDaySocial(e);
 if(e.eventDayPane==='summary'&&e.done)return eventDaySummary(e);
 const i=e.eventDaySelected,b=e.bouts[i];if(!b)return '<section class="panel">Select a matchup.</section>';
 if(eventDayStage(e,i)==='Completed'){
  if(b.review){e.reviewBoutIndex=i;return '<div class="ed-review">'+postFightReviewHTML(e,false)+'</div>'+eventDayStats(b)}
  return '<section class="panel"><h2>Fight result</h2><p>'+esc(publicFightResult(b.result)||'Completed')+'</p><p class="muted">Entertainment rating unavailable for this older fight.</p></section>'+eventDayStats(b);
 }
 const controls=i===e.nextFightIndex&&!e.done?'<section class="panel ed-sim"><h2>Fight simulation</h2><div class="ed-mode"><label><input name="ed-mode" type="radio" value="instant" '+(e.eventDayMode==='instant'?'checked':'')+'> Instant simulation</label><label><input name="ed-mode" type="radio" value="commentary" '+(e.eventDayMode!=='instant'?'checked':'')+'> Live commentary</label><label class="muted"><input type="radio" disabled> 3D simulation (future)</label></div><button class="primary" id="ed-run">Simulate this fight</button></section>':'<section class="panel muted">This matchup is scheduled for later in the event.</section>';
 const welcome=[b.aid,b.bid].filter(id=>b.localFans?.[id]?.level).map(id=>'<div class="notice">'+esc(e.city)+' cheers as '+esc(b.eventDayCorners[id].name)+' walks out.</div>').join('');
 return controls+(i===e.nextFightIndex?welcome:'')+'<div class="camp-pair">'+eventFightCorners(b).map(id=>campDisplay(e,id,true)).join('')+'</div>'+eventDayTale(b);
}
const EVENT_DAY_CSS='<style>.ed-shell{max-width:1600px;margin:auto;padding:25px 36px 40px;min-height:100vh}.ed-top{display:flex;justify-content:space-between;align-items:center;gap:16px;flex-wrap:wrap}.ed-wordmark{font-size:19px;font-weight:900;letter-spacing:.09em}.ed-wordmark span,.ed-gold{color:var(--accent)}.ed-header{margin:18px 0 14px;background:linear-gradient(115deg,#172333,#111925);border:1px solid var(--line);border-radius:12px;padding:22px}.ed-header h1{font-size:32px;margin:4px 0}.ed-section-head{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-bottom:10px}.ed-section-head h2{margin:0}.ed-metrics,.ed-summary-stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin-top:18px}.ed-metrics>div,.ed-summary-stats>div{border-left:1px solid var(--line);padding-left:12px;display:flex;flex-direction:column}.ed-live-metrics{position:sticky;top:0;z-index:20;background:#172333;border:1px solid var(--line);border-radius:10px;padding:12px 17px;margin-bottom:14px;box-shadow:0 4px 14px #0003}.ed-live-metrics .ed-metrics{margin-top:0;align-items:start;grid-template-columns:repeat(5,minmax(0,1fr))}.ed-metrics strong{font-size:23px;line-height:1.25}.ed-capacity,.ed-estimate{color:var(--muted);font-size:11px}.ed-live-metrics .ed-progress{margin-top:10px}.ed-progress{height:5px;background:#2b3a4b;border-radius:5px;overflow:hidden;margin-top:16px}.ed-progress i{display:block;height:100%;background:#66c8a3}.ed-toolbar{display:flex;gap:8px;align-items:center;justify-content:space-between;margin-bottom:16px;flex-wrap:wrap}.ed-tabs,.ed-actions{display:flex;gap:8px;flex-wrap:wrap}.ed-layout{display:grid;grid-template-columns:minmax(0,1.65fr) minmax(310px,1fr);align-items:start;gap:18px}.ed-card{min-width:0;padding:15px}.ed-corner-labels{display:flex;justify-content:space-between;font-weight:700;letter-spacing:.06em;font-size:11px;margin:5px 3px 10px}.ed-corner-labels span:first-child{color:#f87171}.ed-corner-labels span:last-child{color:#60a5fa}.ed-bout{display:block;width:100%;margin:0 0 10px;text-align:left;padding:11px;background:#111a26;border:1px solid #2b3a4b;border-radius:10px;white-space:normal}.ed-bout-wrap{margin-bottom:10px}.ed-bout-wrap .ed-bout{margin:0}.ed-bout:last-child{margin-bottom:0}.ed-group-heading{padding:8px 3px 5px;border-bottom:1px solid var(--line);color:var(--muted);font-size:13px;margin:12px 0 8px;text-transform:uppercase;letter-spacing:.05em}.ed-expanded{background:#151f2c;border:1px solid var(--line);border-top:0;border-radius:0 0 10px 10px;padding:14px}.ed-expanded .ed-detail{padding:12px;margin:10px 0 0}.ed-inline-hype{display:flex;justify-content:space-between;margin-bottom:8px}.ed-bout[aria-expanded=true]{border-radius:10px 10px 0 0}.ed-method{border-radius:4px;padding:2px 5px;background:#28374a}.ed-method.finish{background:#4b2b25;color:#ffc68d}.ed-right{min-width:0;position:sticky;top:125px;max-height:calc(100vh - 145px);overflow-y:auto;scrollbar-width:thin;padding-right:3px}.ed-right-summary{position:static;max-height:none;overflow:visible}.ed-centre-title{margin-bottom:12px}.ed-centre-title h2{margin:0}.ed-event-rating{display:flex;align-items:center;flex-direction:column;gap:6px;background:var(--panel2);padding:18px;margin:0 0 20px;border-radius:10px}.ed-event-rating strong{font-size:24px}.ed-report-fight{width:100%;display:flex;justify-content:space-between;gap:10px;align-items:center;margin:4px 0;text-align:left}.ed-award-watch{margin-top:14px}.ed-bout{scroll-margin-top:130px}.ed-bout.ed-selected{border-color:#92a8c0}.ed-bout.ed-next{border-color:var(--accent);background:#22291f}.ed-bout.ed-next.ed-selected{box-shadow:0 0 0 1px var(--accent)}.ed-bout-top{display:flex;justify-content:space-between;align-items:center;gap:7px;font-size:11px;letter-spacing:.045em}.ed-slot{color:var(--accent)}.ed-status{font-size:11px}.ed-corners{display:grid;grid-template-columns:minmax(0,1fr) 24px minmax(0,1fr);align-items:stretch;margin:12px 0;gap:8px}.ed-corner{display:flex;align-items:center;min-width:0;gap:12px;padding:9px;border-radius:8px;min-height:0}.ed-corner.red{background:#39232c}.ed-corner.blue{background:#1e3047;flex-direction:row-reverse;text-align:right}.ed-corner-info{min-width:0;flex:1}.ed-avatar{width:clamp(76px,40%,128px);flex:0 0 clamp(76px,40%,128px);overflow:hidden}.ed-avatar .roster-card-portrait{width:100%!important;height:auto!important;aspect-ratio:4/5;min-height:0!important;margin:0!important;border-radius:6px!important;box-sizing:border-box}.ed-avatar .fighter-generated-avatar,.ed-avatar svg{display:block;width:100%;height:100%;min-height:0!important;object-fit:contain}.ed-avatar .roster-card-portrait img{object-fit:contain!important}.ed-vs{align-self:center}.ed-name{display:flex;align-items:center;gap:4px;line-height:1.2;overflow-wrap:anywhere;font-size:15px}.ed-corner.blue .ed-name{justify-content:flex-end}.ed-name img{width:16px!important;height:auto!important;flex:none}.ed-record,.ed-rank{display:block;font-size:13px;color:var(--muted);margin-top:6px}.ed-champion{color:var(--accent);font-weight:700}.ed-vs{font-weight:800;text-align:center;font-size:11px;color:var(--muted)}.ed-division{display:block;text-align:center;color:var(--muted);font-size:11px}.ed-outcome{display:block;font-size:12px;margin-top:6px}.ed-outcome span{font-size:12px}.ed-result{display:flex;justify-content:center;align-items:center;gap:8px;flex-wrap:wrap;border-top:1px solid var(--line);padding-top:8px;margin-top:8px;font-size:12px}.ed-detail{margin-bottom:14px}.ed-tale-portraits .roster-card-portrait,.ed-review .roster-card-portrait{width:120px!important;height:150px!important;max-width:100%;min-height:0!important}.ed-tale-portraits .fighter-generated-avatar,.ed-review .fighter-generated-avatar{min-height:0!important;object-fit:contain}.ed-tale-portraits .roster-card-portrait img,.ed-review .roster-card-portrait img{object-fit:contain!important}.ed-tale-portraits{display:grid;grid-template-columns:1fr 1fr;gap:12px}.ed-tale-fighter{text-align:center;padding:14px 4px;border-radius:8px}.ed-tale-fighter.red{background:#39232c}.ed-tale-fighter.blue{background:#1e3047}.ed-tale-fighter h3{font-size:15px;overflow-wrap:anywhere}.ed-tale-rows>div{display:grid;grid-template-columns:1fr 1.3fr 1fr;gap:8px;align-items:center;text-align:center;border-bottom:1px solid var(--line);padding:9px 0}.ed-tale-rows>div>span{color:var(--muted);font-size:12px}.ed-round{margin-top:14px}.ed-mode{display:grid;gap:8px;margin-bottom:16px}.ed-mode label{display:flex;gap:8px;align-items:center}.ed-sim button{width:100%}.ed-review .panel{max-width:none!important;margin-top:0!important}.ed-finance-row,.ed-finance-total{display:flex;justify-content:space-between;align-items:center;gap:10px;border-bottom:1px solid var(--line);padding:10px 0}.ed-finance-total{font-size:20px;font-weight:800;margin-top:12px;border:0}.ed-summary-stats{grid-template-columns:1fr 1fr 1fr;margin-bottom:22px}.ed-summary-stats strong{font-size:15px}.ed-summary-stats span{font-size:12px}@media(max-width:1000px){.ed-shell{padding:18px}.ed-layout{grid-template-columns:1fr}.ed-right{position:static;max-height:none;overflow:visible}.ed-header h1{font-size:26px}}@media(max-width:520px){.ed-shell{padding:10px}.ed-live-metrics{padding:9px}.ed-live-metrics .ed-metrics{gap:6px;grid-template-columns:repeat(2,minmax(0,1fr))}.ed-live-metrics .ed-metrics>div{padding-left:6px}.ed-live-metrics .ed-metrics strong{font-size:16px}.ed-live-metrics .ed-metrics .muted{font-size:11px}.ed-card{padding:8px}.ed-header{padding:13px}.ed-corner,.ed-corner.blue{padding:7px;gap:7px;flex-direction:column;align-items:center;text-align:center}.ed-avatar{flex:none;width:min(100%,100px)}.ed-corner-info{width:100%}.ed-name,.ed-corner.blue .ed-name{font-size:13px;flex-wrap:wrap;justify-content:center}.ed-record,.ed-rank{font-size:12px}.ed-corners{gap:3px;grid-template-columns:minmax(0,1fr) 18px minmax(0,1fr)}.ed-summary-stats{grid-template-columns:1fr}}</style>';
// Use the event-start figures throughout the show. Older in-progress saves
// can provide a labeled display-only estimate without changing their finances.
function eventDayDisplayMetrics(e){
 const recorded=e.eventDaySnapshot||e.eventDayFinancials;
 if(recorded)return recorded;
 if(!e.done&&!e.eventDayMetricEstimate){
  const p=forecast(e);
  e.eventDayMetricEstimate={attendance:p.attendance,hype:p.hype,estimated:true};
 }
 return e.eventDayMetricEstimate||null;
}
function eventDayMetricsHTML(e){
 const snapshot=eventDayDisplayMetrics(e),crowd=eventCrowd(e),eventPrestige=snapshot?.eventPrestige,completed=e.done?e.bouts.length:e.bouts.filter(b=>b.result||b.review).length;
 const attendance=Number.isFinite(snapshot?.attendance)?Math.round(snapshot.attendance).toLocaleString():'—';
 const hype=hypeMeter(snapshot?.hype,e);
 const capacity=Number(e.capacity)>0?Number(e.capacity).toLocaleString():'';
 const estimate=snapshot?.estimated?' <span class="ed-estimate">(estimated)</span>':'';
 return '<section class="ed-live-metrics" aria-label="Event metrics"><div class="ed-metrics"><div><span class="muted">Attendance'+estimate+'</span><strong>'+attendance+'</strong>'+(capacity?'<span class="ed-capacity">Capacity: '+capacity+'</span>':'')+'</div><div><span class="muted">Event hype'+estimate+'</span><strong class="ed-gold">'+hype+'</strong></div><div><span class="muted">Event prestige</span><strong>'+eventPrestigeStars(eventPrestige)+'</strong></div><div><span class="muted">Crowd atmosphere</span><strong class="ed-gold">'+(crowd?crowd.current+' / 100':'—')+'</strong><span class="ed-capacity">'+(crowd?eventCrowdLabel(crowd.current)+(crowd.partial||crowd.estimated?' (partial/estimated)':''):'Not recorded')+'</span></div><div><span class="muted">Fights completed</span><strong>'+completed+' / '+e.bouts.length+'</strong></div></div><div class="ed-progress"><i style="width:'+(completed/Math.max(1,e.bouts.length)*100)+'%"></i></div></section>';
}
function eventDayHTML(e){
 if(!Number.isInteger(e.eventDaySelected)||!e.bouts[e.eventDaySelected])e.eventDaySelected=e.done?0:e.nextFightIndex;
 e.eventDayPane??=e.done?'summary':'card';
 const pane=e.eventDayPane,next=!e.done&&Number.isInteger(e.nextFightIndex)&&e.bouts[e.nextFightIndex];
 return EVENT_DAY_CSS+'<main class="ed-shell"><div class="ed-top"><div class="ed-wordmark">MMA <span>Manager</span></div><div class="ed-actions"><span class="pill '+(e.done?'good':'ed-gold')+'">'+(e.done?'Event completed':'Event in progress')+'</span><button id="ed-save">Save</button><button id="ed-exit">'+(e.done?'Return to management':'Save & exit event')+'</button></div></div><header class="ed-header"><div class="muted">'+esc(e.promotion||state.player)+' · '+esc(e.city||'')+' · '+esc(shortDate(eventDate(e)))+'</div><h1>'+esc(e.name)+'</h1><span class="muted">'+esc(e.venue)+' · '+esc(e.type)+' · Event #'+eventNumber(e)+(eventMilestone(eventNumber(e)).label?' · '+esc(eventMilestone(eventNumber(e)).label):'')+'</span></header>'+eventDayMetricsHTML(e)+'<div class="ed-toolbar"><div class="ed-tabs"><button data-ed-pane="card" class="'+(pane==='card'?'primary':'')+'">Fight card</button><button data-ed-pane="social" class="'+(pane==='social'?'primary':'')+'">Social</button>'+(e.done?'<button data-ed-pane="summary" class="'+(pane==='summary'?'primary':'')+'">Post-Event Review</button>':'')+'</div><div class="ed-actions">'+(next?'<button id="ed-remaining">Simulate remaining card</button><button class="primary" id="ed-next">Continue to next fight</button>':'')+'</div></div><div class="ed-layout">'+eventDayCard(e)+'<div class="ed-right '+(pane==='summary'?'ed-right-summary':'')+'"><div class="ed-centre-title"><h2>'+ (pane==='card'?'Fight centre':pane==='social'?'Event reactions':'Event results')+'</h2></div>'+eventDayDetail(e)+(!e.done&&pane==='card'?eventAwardWatch(e):'')+'</div></div></main>';
}
function eventDaySelect(e,i){
 if(!Number.isInteger(i)||!e.bouts[i])return;
 e.eventDayExpanded=e.eventDayExpanded===i&&e.eventDayPane==='card'?null:i;
 e.eventDaySelected=i;e.eventDayPane='card';
}
function bindEventDay(e){
 const click=(id,fn)=>{const el=$(id);if(el)el.onclick=fn};
 click('ed-save',()=>{save();alert('Event progress saved.')});
 click('ed-exit',()=>{state.eventScreen='list';tab='Events';save();render()});
 document.querySelectorAll('[data-ed-bout]').forEach(btn=>btn.onclick=()=>{const i=Number(btn.dataset.edBout);eventDaySelect(e,i);save();render();if(e.eventDayExpanded===i)document.querySelector('[data-ed-bout="'+i+'"]')?.scrollIntoView?.({block:'nearest'})});
 document.querySelectorAll('[data-ed-pane]').forEach(btn=>btn.onclick=()=>{e.eventDayPane=btn.dataset.edPane;save();render()});
 click('ed-next',()=>{e.eventDaySelected=e.nextFightIndex;e.eventDayExpanded=e.nextFightIndex;e.eventDayPane='card';save();render()});
 document.querySelectorAll('[name="ed-mode"]').forEach(el=>el.onchange=()=>{if(el.checked){e.eventDayMode=el.value;save()}});
 click('ed-run',()=>{if(e.done||e.eventDaySelected!==e.nextFightIndex)return;if(e.eventDayMode==='instant')runEvent('instant');else startLiveCommentary()});
 click('ed-remaining',()=>{if(e.done||!confirm('Instantly simulate all remaining bouts?'))return;while(!e.done&&e.nextFightIndex>=0){const before=e.nextFightIndex;runEvent('instant');if(e.nextFightIndex===before)break}});
}
const renderBeforeEventDay=render;
render=function(){
 if(state&&tab==='Events'&&state.eventScreen==='edit'){
  const e=eventSelected();
  if(e&&(e.started||e.done)){$('root').innerHTML=eventDayHTML(e);bindEventDay(e);return}
 }
 return renderBeforeEventDay();
};

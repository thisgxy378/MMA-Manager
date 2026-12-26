// Public event state is distinct from the working card. Only confirmed fights enter bouts.
const campaignTypes=[
 ['Social media campaign',5000,4],['Fighter interviews',3000,4],['Promotional posters',2000,2],
 ['Highlight packages',7500,5],['Event trailer',15000,7],['Behind-the-scenes series',20000,8],
 ['Press conference',12000,9],['Open workouts',8000,4],['International media tour',50000,11],['Documentary series',75000,12]
];
const fightKey=b=>[b.aid,b.bid].sort().join('-');
const publicCard=e=>e.publication?.bouts||[];
const publicEvent=e=>({...e,...e.publication,bouts:publicCard(e)});
function finalProblem(e){
 const invalid=protectCard(e);if(invalid)return invalid;
 const bs=e.bouts||[];
 if(bs.length>15)return 'Maximum of 15 fights per event.';
 if(!e.venueBooked)return 'Book a venue first.';
 if(bs.length<6)return 'At least six confirmed fights required.';
 if(!['Main Event','Co-Main Event'].every(slot=>bs.filter(b=>b.slot===slot).length===1))return 'Confirm a main event and a co-main event.';
 if(e.acceptedHold||e.injuryWithdrawals?.some(w=>!w.resolved))return 'Resolve outstanding holds and withdrawals.';
 const ids=bs.flatMap(b=>[b.aid,b.bid]);
 if(new Set(ids).size!==ids.length||ids.some(id=>!eventDayFighter(id))||bs.some(b=>b.confirmed===false))return 'Check fighter confirmations.';
 return '';
}
function publicationOf(e){
 return {name:e.name,date:eventDate(e),venueId:e.venueId,type:e.type,bouts:e.bouts.map(({aid,bid,slot,title,titleType,rounds,weightClass})=>({aid,bid,slot,title,titleType,rounds,weightClass}))};
}
function changedCard(e){return JSON.stringify(e.publication)!==JSON.stringify(publicationOf(e))}
function salesStatus(e){
 if(e.done)return 'Completed';
 if(e.started)return 'In progress';
 if(!e.publication)return e.finalised?'Finalised · awaiting publication':'Draft';
 if(e.tickets)return eventDate(e)<=addDays(state.date,7)?'Fight week · tickets on sale':'Tickets on sale';
 return 'Published';
}
function depth(e){
 let sum=0;
 for(const [slot,w] of Object.entries({'Main Event':35,'Co-Main Event':30,'Main Card':20,Preliminary:10,'Early Prelims':5})){
  const values=e.bouts.filter(b=>(b.slot||'Main Card')===slot).map(b=>{
   const a=eventDayFighter(b.aid),c=eventDayFighter(b.bid),f=eventBoutFactors(e,b);
   if(!f)return 0;
   const history=[a,c].flatMap(x=>(x.entertainmentHistory||[]).slice(-3).map(h=>h.fightScore)).filter(Number.isFinite);
   const entertainment=history.length?history.reduce((n,x)=>n+x,0)/history.length:50;
   return .35*f.popularity+.3*f.rankings+.1*f.championship+.1*reviewClamp(100-3*Math.abs(a.skill-c.skill))+.15*entertainment;
  });
  sum+=w*values.reduce((n,x)=>n+x,0)/Math.max(1,values.length);
 }
 return sum/100;
}
function campaignLift(e){
 const list=e.campaigns||[];
 return list.reduce((n,x)=>n+(x.impact||0)*Math.pow(.94,Math.max(0,(Date.parse(state.date)-Date.parse(x.date))/86400000)),0);
}
function audienceHype(e,projected=false){
 const card=projected?e:publicEvent(e);
 const rumour=(e.rumours||[]).filter(x=>x.date>=addDays(state.date,-7)&&!publicCard(e).some(b=>fightKey(b)===x.key)).length;
 const base=card.bouts.length?eventRatings(card,true).hype:e.publication?eventRatingContext(e).promotion*.12:0;
 const lift=campaignLift(e),limit=3+depth(card)*.21;
 return Math.round(reviewClamp(base+Math.min(6,rumour*3)+(lift>0?limit*Math.tanh(lift/limit):lift)));
}
function recordHype(e){
 if(e.started||e.done)return;
 const day={public:audienceHype(e),projected:audienceHype(e,true)};
 for(const b of e.bouts)day[fightKey(b)]=eventBoutHype(b,e);
 e.hypeDays??={};e.hypeDays[state.date]=day;
 for(const d of Object.keys(e.hypeDays))if(d<addDays(state.date,-7))delete e.hypeDays[d];
}
function hypeMeter(value,e,key='public'){
 if(!Number.isFinite(value))return '—';
 const i=Math.min(4,Math.floor(reviewClamp(value)/20)),label=['Very Low','Low','Average','High','Very High'][i];
 const old=e?.hypeDays?.[addDays(e.hypeLockedOn||state.date,-7)]?.[key],diff=value-old;
 const trend=!Number.isFinite(old)?'':diff>=3?' ↑ Rising':diff<=-3?' ↓ Falling':' → Stable';
 return '<span style="display:inline-grid;gap:4px;width:min(100%,185px);font-size:13px;vertical-align:middle"><span>'+label+trend+'</span><span aria-hidden="true" style="height:6px;background:#344254;border-radius:6px;overflow:hidden"><span style="display:block;height:100%;width:'+reviewClamp(value)+'%;background:'+['#eb6262','#f59442','#e8c553','#9ace65','#46cf99'][i]+'"></span></span></span>';
}
function demand(e,h){
 const p=publicEvent(e),a=eventRatings(p,true),fb=state.social?.fanbases?.[eventPromotion(e)],base=eventPrices(e).ticketPrice;
 const local=p.bouts.filter(b=>[b.aid,b.bid].some(id=>eventDayFighter(id)?.nationality===e.country)).length;
 const competing=state.events.some(x=>x!==e&&x.publication&&eventDate(x)===eventDate(e));
 return .3*h+.2*reviewClamp(70*base/e.ticketPrice)+.15*Math.min(100,40+local*12)+.15*a.eventPrestige+.1*reviewClamp(100*(fb?.fans||0)/(e.capacity*30))+.05*eventVenueFactors(e).score+.05*(competing?0:100);
}
// Internal inventory from ringside to upper seating. Preserve pre-upgrade sales at face value.
function seatInventory(e){
 const t=e.tickets;
 if(t.sections)return t.sections;
 const mix=e.capacity>=30000?[3,7,20,35,35]:e.capacity<5000?[10,20,35,25,10]:[5,10,25,35,25];
 let percent=0,allocated=0,prior=0;
 const rows=mix.map((share,i)=>{
  percent+=share;
  const end=Math.round(e.capacity*percent/100),cap=end-allocated;
  const old=Math.round(t.sold*end/e.capacity),legacy=old-prior;
  allocated=end;prior=old;
  return {cap,sold:legacy,legacy,rate:[3.5,1.8,1.2,.7,.4][i]};
 });
 const scale=e.capacity*t.price/rows.reduce((sum,r)=>sum+r.rate*r.cap,0);
 let total=0;
 for(const r of rows){
  const prior=Math.round(total);
  total+=r.cap*r.rate*scale;
  r.rate=r.cap?(Math.round(total)-prior)/r.cap:t.price;
 }
 return t.sections=rows;
}
function changeSeats(e,count,refund=false){
 const t=e.tickets,rows=seatInventory(e);
 let left=Math.max(0,Math.min(Math.round(count),refund?t.sold:e.capacity-t.sold));
 const appeal=(t.openingHype??50)/100,relative=t.price/eventPrices(e).ticketPrice;
 const weights=rows.map(r=>refund?r.sold:r.cap*Math.pow(r.rate/t.price,(appeal-.95)*Math.min(2,relative)));
 const value=r=>Math.round((r.sold-r.legacy)*r.rate+r.legacy*t.price);
 // Redistribute excess demand when one section fills.
 while(left>0){
  const room=rows.map(r=>refund?r.sold:r.cap-r.sold);
  const total=weights.reduce((s,w,i)=>s+(room[i]>0?w:0),0);
  if(!total)break;
  let cumulative=0,assigned=0;
  const batch=left;
  rows.forEach((r,i)=>{
   if(!room[i])return;
   cumulative+=weights[i];
   const target=Math.round(batch*cumulative/total);
   const qty=Math.min(room[i],target-assigned);
   assigned=target;
   if(!qty)return;
   const before=value(r);
   if(refund)r.legacy-=Math.round(qty*r.legacy/r.sold);
   r.sold+=refund?-qty:qty;
   t.sold+=refund?-qty:qty;
   if(refund)t.refunds+=before-value(r);
   else t.gross+=value(r)-before;
   left-=qty;
  });
 }
}
function sellSeats(e,n){changeSeats(e,n)}
function openSales(e){
 if(e.tickets||!e.finalised||!e.publication||changedCard(e)||finalProblem(e))return;
 const h=audienceHype(e),d=demand(e,h),ranges=[[1,5],[5,12],[12,25],[25,42],[42,65],[65,95]];
 const [lo,hi]=ranges[h>=90?5:h>=75?4:h>=60?3:h>=40?2:h>=20?1:0];
 const opening=Math.min(e.capacity,Math.round(e.capacity*(lo+(hi-lo)*d/100)/100*Math.min(1.3,d/60)*Math.min(1.3,eventPrices(e).ticketPrice/e.ticketPrice)));
 e.tickets={opened:state.date,price:e.ticketPrice,openingHype:h,sold:0,gross:0,refunds:0,last:state.date,opening,history:[]};
 sellSeats(e,opening*(eventDate(e)<=state.date||opening===e.capacity?1:.7));
 e.tickets.history.push([state.date,e.tickets.sold]);
}
function publishCard(e){
 const invalid=protectCard(e);if(invalid)return invalid;
 if(!e.venueBooked)return 'Book a venue first.';
 if(e.bouts.length>15)return 'Maximum of 15 fights.';
 if(e.finalised&&!e.tickets&&finalProblem(e))e.finalised=false;
 const before=publicCard(e),old=audienceHype(e),next=publicationOf(e);
 if(changedCard(e)){
  const version=e.releaseVersion=(e.releaseVersion||0)+1;
  socialPost('News',e.name+(e.publication?' · Card update':' · Event announced'),e.venue+' · '+eventDate(e),{key:'release-'+e.id+'-'+version});
  e.publication=next;
  for(const b of next.bouts)if(!before.some(x=>fightKey(x)===fightKey(b))){
   socialPost('News','Fight announced: '+eventBoutName(b),e.name+' · '+b.slot,{key:'bout-'+e.id+'-'+version+'-'+fightKey(b),fighterIds:[b.aid,b.bid]});
  }
  if(e.tickets){
   const removed=before.filter(b=>!next.bouts.some(x=>fightKey(x)===fightKey(b)));
   const t=e.tickets;
   if(removed.length){
    const lost=Math.round(t.sold*Math.min(.25,removed.reduce((n,b)=>n+(b.slot==='Main Event'?.12:b.slot==='Co-Main Event'?.05:.008),0)));
    changeSeats(e,lost,true);
    socialPost('News',e.name+' · Withdrawals',removed.map(eventBoutName).join(', ')+' removed from the card.',{key:'withdraw-'+e.id+'-'+version});
   }
   sellSeats(e,(e.capacity-t.sold)*Math.max(0,audienceHype(e)-old)/250);
   if(t.history.at(-1)?.[0]===state.date)t.history.pop();
   t.history.push([state.date,t.sold]);
  }
 }
 recordHype(e);openSales(e);return '';
}
function finaliseCard(e){
 const problem=finalProblem(e);if(problem)return problem;
 e.finalised=true;openSales(e);return '';
}
function runCampaign(e,x){
 if(x.done||!e.publication||!publicCard(e).length)return;
 const [name,cost,power]=campaignTypes[x.kind];
 if(state.cash<cost){x.done=true;x.failed=true;log(e.name+' · Campaign cancelled for insufficient funds.');return}
 state.cash-=cost;e.extraMarketing=(e.extraMarketing||0)+cost;
 const recent=e.campaigns.filter(y=>y.done&&!y.failed&&y.date>=addDays(state.date,-14));
 const p=publicEvent(e),quality=depth(p),repeat=recent.filter(y=>y.kind===x.kind).length;
 const head=p.bouts[0],fighters=[eventDayFighter(head.aid),eventDayFighter(head.bid)].filter(Boolean);
 const appeal=fighters.reduce((n,f)=>n+Number(f.hiddenPersonalityFactors?.assertiveness??50),0)/Math.max(1,fighters.length);
 const roll=Math.random()+appeal/500+eventBoutFactors(p,head)?.rivalry/700;
 x.impact=power*(.2+.8*quality/100)*(roll<.25?-.6:roll>1.05?1.6:roll)/(1+repeat*.8+recent.length*.25)-Math.max(0,recent.length-3);
 x.done=true;
 if(x.kind===1||x.kind===6){
  for(const b of publicCard(e))for(const id of [b.aid,b.bid]){
   const fighter=eventDayFighter(id);if(!fighter)continue;
   ensureFighterPersonality(fighter);
   const good=Math.random()*100<40+fighter.hiddenPersonalityFactors.composure*.3;
   changeFighterMorale(fighter,good?4:-3,name);
  }
 }
 socialPost('News',e.name+' · '+name,x.impact<0?'Fans question the promotion’s latest campaign.':'Coverage focuses on '+eventBoutName(head)+'.',{key:'campaign-'+e.id+'-'+x.kind+'-'+x.date});
 log(e.name+' · '+name+' completed.');
}
function salesTick(){
 for(const e of state.events.filter(x=>!x.done&&!x.started&&eventDate(x)>=state.date)){
  for(const x of e.campaigns||[])if(!x.done&&x.date<=state.date)runCampaign(e,x);
  if(!e.lastRumourCheck||e.lastRumourCheck!==state.date){
   e.lastRumourCheck=state.date;
   for(const b of e.bouts){
    const key=fightKey(b);if(publicCard(e).some(x=>fightKey(x)===key)||e.rumours?.some(x=>x.key===key))continue;
    const f=eventDayFighter(b.aid),g=eventDayFighter(b.bid);if(!f||!g)continue;
    const risk=.00003*(1+Number(!!b.title)+rivalryIntensity(f,g)/50+(200-(f.hiddenPersonalityFactors?.discipline??50)-(g.hiddenPersonalityFactors?.discipline??50))/100+(f.popularity+g.popularity)/100);
    if(Math.random()<risk){(e.rumours??=[]).push({date:state.date,key});socialPost('News','Unconfirmed matchup rumour',eventBoutName(b)+' is being discussed. No official confirmation.',{key:'rumour-'+e.id+'-'+key});break}
   }
  }
  recordHype(e);
  const t=e.tickets;if(!t||t.last===state.date)continue;
  const h=audienceHype(e),d=demand(e,h),days=(Date.parse(eventDate(e))-Date.parse(state.date))/86400000;
  if(t.last===t.opened)sellSeats(e,t.opening-Math.round(t.opening*.7));
  const rate=Math.pow(d/100,2)*(.034+Math.max(0,7-days)*.009)*Math.min(1.5,eventPrices(e).ticketPrice/t.price);
  sellSeats(e,e.capacity*rate*(.85+.3*Math.random()));
  t.last=state.date;t.history.push([state.date,t.sold]);
 }
}
function plannerHTML(e){
 const t=e.tickets;
 return '<section class="feed"><div class="row"><strong>'+salesStatus(e)+(e.publication&&changedCard(e)?' · Unpublished changes':'')+'</strong><span>'+e.bouts.length+' / 15 confirmed</span></div>'+
 '<div class="event-fields"><label>Projected hype'+hypeMeter(audienceHype(e,true),e,'projected')+'</label><label>Public hype'+hypeMeter(audienceHype(e),e)+'</label></div>'+
 (t?'<div class="row"><strong>'+t.sold.toLocaleString()+' / '+e.capacity.toLocaleString()+' tickets sold</strong><span>'+Math.round(t.sold/e.capacity*100)+'% · Average ticket price '+money(t.price)+'</span></div><progress style="width:100%" max="'+e.capacity+'" value="'+t.sold+'"></progress><details><summary>Sales history</summary>'+t.history.map(([d,n])=>'<div class="row"><span>'+esc(shortDate(d))+'</span><strong>'+n.toLocaleString()+'</strong></div>').join('')+'</details>':'<label>Average ticket price<input id="ticket-price" type="number" min="1" max="10000" value="'+Number(e.ticketPrice)+'"></label>')+
 '<div class="actions" style="margin:14px 0;flex-wrap:wrap"><button id="saveEventDetails">Save</button><button class="primary" id="publish-card">'+(e.publication?'Publish update':'Publish')+'</button><button id="finalise-card" '+(e.finalised?'disabled':'')+'>'+(e.finalised?'Finalised':'Finalise Event')+'</button><button id="discard-editor">Cancel</button></div>'+
 '<p class="muted">'+esc(e.tickets?'Sales remain open during card updates.':finalProblem(e)||'Publish and manually finalise the same card to open ticket sales.')+'</p>'+
 (e.publication&&publicCard(e).length?'<h3>Promotion calendar</h3><div class="event-fields"><label>Activity<select id="campaign-type">'+campaignTypes.map(([name,cost],i)=>'<option value="'+i+'">'+name+' · '+money(cost)+'</option>').join('')+'</select></label><label>Date<input type="date" id="campaign-date" min="'+state.date+'" max="'+eventDate(e)+'" value="'+state.date+'"></label></div><button id="schedule-campaign">Run or schedule</button>'+ (e.campaigns||[]).map(x=>'<div class="row"><span>'+esc(x.date)+' · '+campaignTypes[x.kind][0]+'</span><span>'+(x.failed?'Insufficient funds':x.done?'Completed':'Scheduled')+'</span></div>').join(''):'')+'</section>';
}
let plannerUndo=null;
function plannerCheckpoint(e){
 plannerUndo={id:e.id,date:state.date,event:state.events.includes(e)?JSON.stringify(e):null,
  offers:JSON.stringify((state.inbox||[]).filter(m=>String(m.fightOffer?.eventId)===String(e.id)))};
}
function bindPlanner(e){
 bindBooking(e);
 if(!plannerUndo||plannerUndo.id!==e.id||plannerUndo.date!==state.date)plannerCheckpoint(e);
 const commit=action=>{
  const fields={};
  for(const el of document.querySelectorAll('[data-event-field]'))fields[el.dataset.eventField]=el.value;
  const date=e.venueBooked?e.date:bookingDates(e).find(d=>d.weeks===Number(fields.date))?.date;
  if(!fields.name?.trim()||!date||date<state.date||bookedEvent(date,e))return alert('Check the event name and date.');
  if(fields.type!==e.type&&!Object.hasOwn(bookingTypes,fields.type))return alert('Choose Fight Night or Pay Per View.');
  if(date!==e.date&&(e.acceptedHold||e.bouts.length))return alert('Keep the agreed date for booked fighters.');
  const price=Number($('ticket-price')?.value??e.ticketPrice);
  if(!Number.isInteger(price)||price<1||price>10000)return alert('Choose a whole average ticket price between 1 and 10,000.');
  if(action==='finalise'&&!e.venueBooked)return alert('Save or publish the venue booking first.');
  const draft={...e,...fields,date,venueId:e.venueBooked?e.venueId:fields.venueId,venueBooked:true};
  if(draft.broadcast==='PPV'&&draft.type!=='PPV')return alert('Pay Per View requires a Pay Per View event.');
  const conflict=venueConflict(VENUE_CATALOG.find(v=>v.id===draft.venueId),date,e);
  if(conflict)return alert(conflict+'. Choose an available venue.');
  refreshEventPrices(draft);draft.ticketPrice=e.tickets?.price??price;
  if(action==='finalise'&&finalProblem(draft))return alert(finalProblem(draft));
  if(action==='publish'&&draft.bouts.length>15)return alert('Maximum of 15 fights.');
  Object.assign(e,draft);
  const error=action==='publish'?publishCard(e):action==='finalise'?finaliseCard(e):'';
  if(error)return alert(error);
  recordHype(e);plannerCheckpoint(e);save();render();
 };
 $('saveEventDetails').onclick=()=>commit('save');
 $('publish-card').onclick=()=>commit('publish');
 $('finalise-card').onclick=()=>commit('finalise');
 $('discard-editor').onclick=()=>{
  if(plannerUndo?.id===e.id&&plannerUndo.date===state.date){
   if(plannerUndo.event)state.events[state.events.indexOf(e)]=JSON.parse(plannerUndo.event);
   else {state.events=state.events.filter(x=>x!==e);state.selectedEventId=null}
   if(Array.isArray(state.inbox))state.inbox=[...JSON.parse(plannerUndo.offers),...state.inbox.filter(m=>String(m.fightOffer?.eventId)!==String(e.id))];
  }
  plannerUndo=null;state.eventScreen='list';save();render();
 };
 const schedule=$('schedule-campaign');
 if(schedule)schedule.onclick=()=>{
  const kind=Number($('campaign-type').value),date=$('campaign-date').value;
  if(!campaignTypes[kind]||!date||date<state.date||date>eventDate(e))return alert('Choose a campaign date before the event starts.');
  e.campaigns??=[];
  if(e.campaigns.some(x=>x.date===date&&x.kind===kind))return alert('Already scheduled for this date.');
  if(date===state.date&&state.cash<campaignTypes[kind][1])return alert('Insufficient funds.');
  const x={date,kind};e.campaigns.push(x);if(date===state.date)runCampaign(e,x);
  recordHype(e);plannerCheckpoint(e);save();render();
 };
}

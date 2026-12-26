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
// Game balance parameters, independent of real ticket prices.
const marketPower={'United States':90,'United Arab Emirates':95,Canada:80,Australia:85,'New Zealand':74,'United Kingdom':82,France:76,Germany:80,Japan:72,Singapore:88,'South Korea':70,Brazil:38,Mexico:42,Thailand:35,'South Africa':40};
const marketRegions=['United States|Canada|Mexico','Brazil|Argentina|Peru|Chile|Colombia','Australia|New Zealand|Samoa|Fiji','United Kingdom|Ireland|France|Germany|Spain|Poland|Italy|Netherlands|Portugal|Sweden|Denmark','Japan|South Korea|China|Mongolia','Singapore|Thailand|Philippines|Indonesia|Vietnam','United Arab Emirates|Saudi Arabia|Bahrain|Qatar','South Africa|Nigeria|Cameroon|Ghana'].map(s=>s.split('|'));
const marketDays=(a,b)=>(Date.parse(a)-Date.parse(b))/86400000;
const marketText=s=>String(s||'').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
function localSupport(f,e,b){
 if(!f||!e.country)return {hype:0,sales:0};
 const country=f.homeCountry||({USA:'United States',UK:'United Kingdom',England:'United Kingdom',Scotland:'United Kingdom',Wales:'United Kingdom'})[f.nationality]||f.nationality;
 const city=marketText(f.homeCity||f.hometown||f.homeTown).split(',')[0];
 const home=country===e.country;
 const level=home&&city&&city===marketText(e.city)?3:home?2:marketRegions.some(r=>r.includes(country)&&r.includes(e.country))?1:0;
 if(!level)return {hype:0,sales:0};
 const previous=level===3?state.events.filter(x=>x.done&&x.id!==e.id&&eventDate(x)<eventDate(e)&&x.city===e.city&&x.country===e.country&&x.bouts?.some(y=>[y.aid,y.bid].includes(f.id))).map(eventDate).sort().pop():null;
 const returnVisit=!!previous&&marketDays(eventDate(e),previous)>=365;
 const other=eventDayFighter(f.id===b.aid?b.bid:b.aid);
 const profile=.42+.46*reviewClamp(f.popularity)/100+(b.title?.1:0)+.025*Math.min(4,f.winStreak||0)+(other&&other.nationality!==e.country?.001*rivalryIntensity(f,other):0)+(returnVisit?.18:0);
 const scale=profile*({'Main Event':1,'Co-Main Event':.94,'Main Card':.78,Preliminary:.58,'Early Prelims':.44}[b.slot]||.78);
 return {level,returnVisit,hype:[0,3,5,10][level]*scale,sales:[0,3,6,12][level]*scale};
}
function localBout(e,b){
 const pair=[b.aid,b.bid].map(id=>localSupport(eventDayFighter(id),e,b));
 const combined=k=>Math.max(...pair.map(x=>x[k]))+.25*Math.min(...pair.map(x=>x[k]));
 return {hype:combined('hype'),sales:combined('sales')};
}
function priceResponse(r){
 if(r<=1)return 1+.30*(1-Math.exp(-3*(1-r)));
 const curve=[[1,1],[1.1,.95],[1.2,.88],[1.3,.78],[1.5,.58],[1.75,.35],[2,.15]];
 for(let i=1;i<curve.length;i++){
  const [x,y]=curve[i],[a,b]=curve[i-1];
  if(r<=x)return b+(y-b)*(r-a)/(x-a);
 }
 return .15*Math.exp(-2*(r-2));
}
function ticketMarket(e,h=audienceHype(e,true)){
 const promotion=eventPromotion(e),base=eventPrices(e).ticketPrice,power=marketPower[e.country]??55;
 const fb=state.social?.fanbases?.[promotion],prestige=fb?.prestige??state.prestige??50;
 const prior=state.events.filter(x=>x.id!==e.id&&eventPromotion(x)===promotion&&x.country===e.country&&x.city===e.city&&eventDate(x)<eventDate(e)&&!x.cancelled&&!x.canceled);
 const history=prior.filter(x=>x.done&&x.capacity&&(x.tickets||x.eventDayFinancials)).sort((a,b)=>eventDate(b).localeCompare(eventDate(a))).slice(0,6);
 let performance=0,weight=0;
 for(const x of history){
  const w=Math.exp(-marketDays(eventDate(e),eventDate(x))/365);
  performance+=w*((x.tickets?.sold??x.eventDayFinancials.attendance)/x.capacity-.7);weight+=w;
 }
 const record=reviewClamp(50+150*performance/Math.max(1.5,weight));
 const small=1+(100-prestige)/150;
 const fatigue=Math.min(.45,prior.filter(x=>x.done||x.publication).reduce((n,x)=>n+Math.max(0,1-marketDays(eventDate(e),eventDate(x))/100)*.23*small,0));
 const ratings=eventRatings(e,true),quality=depth(e),pop=ratings.parts?.popularity||0;
 const reach=reviewClamp(100*(fb?.fans||0)/(e.capacity*30));
 const fit=reviewClamp(55+reach*.45-32*Math.log10(Math.max(.1,e.capacity/5000)));
 const local=e.bouts.map(b=>localBout(e,b).sales).sort((a,b)=>b-a);
 const support=Math.min(.25,local.reduce((n,x,i)=>n+x/(1+i*2),0)*small*(.85+record*.003)/100);
 const index=.25*h+.2*pop+.15*ratings.eventPrestige+.15*power+.1*fit+.1*prestige+.05*record;
 const fair=Math.max(10,base*(.28+index/78)*(1+(record-50)/500));
 const trust=state.ticketTrust?.[promotion]?.loyalty??50;
 const competing=state.events.some(x=>x.id!==e.id&&x.publication&&eventDate(x)===eventDate(e));
 const strength=(.04+.005*h+.004*quality+.002*ratings.eventPrestige+.0015*prestige+.001*reach)*(.65+.005*fit);
 const interest=strength*(1+support)*(1-fatigue)*(1+(record-50)/450)*(1+(trust-50)/220)*(competing?.94:1);
 const anchor=base*(.5+power/250+prestige/400+fit/700);
 return {fair,interest,trust,max:5*Math.ceil(anchor*2.6/5),anchor,h,quality};
}
function ticketTarget(e,m,price){
 const ratio=price/m.fair;
 const sensitive=ratio>1?1+Math.max(0,50-m.trust)/75:1;
 return Math.round(e.capacity*Math.min(1,m.interest*priceResponse(1+(ratio-1)*sensitive)));
}
function demand(e,h){
 const card=publicEvent(e);
 return 100*ticketTarget(card,ticketMarket(card,h),e.tickets?.price??e.ticketPrice)/e.capacity;
}
function settleTicketValue(e){
 const t=e.tickets,score=eventRating(e)?.score;
 if(!t?.marketPrice||score==null||t.assessed)return;
 t.assessed=true;
 const promo=eventPromotion(e),fb=state.social?.fanbases?.[promo];
 const trust=(state.ticketTrust??={})[promo]??={loyalty:50,strikes:0};
 const ratio=t.price/t.marketPrice;
 const disappointment=ratio>1.08&&score<Math.min(82,49+30*(ratio-1));
 if(disappointment){
  trust.strikes=Math.min(6,trust.strikes+1);
  trust.loyalty=Math.max(0,trust.loyalty-Math.min(7,2+4*(ratio-1)));
  if(trust.strikes>=2&&fb){
   fb.prestige=Math.max(0,fb.prestige-Math.min(1.25,.25*(trust.strikes-1)*ratio));
   state.prestige=Math.round(fb.prestige);
  }
  socialPost('Fans','Fans question ticket prices',e.name+' left fans asking whether the fights were worth the ticket price.',{key:'value-'+e.id});
 }else{
  trust.strikes=Math.max(0,trust.strikes-1);
  trust.loyalty=Math.min(100,trust.loyalty+(score>=80?3:ratio<.9?1:0));
  if(score>=80)socialPost('Fans','Worth the price of admission',e.name+' delivered a night to remember.',{key:'value-'+e.id});
 }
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
 const appeal=(t.openingHype??50)/100,relative=t.price/(t.marketPrice||eventPrices(e).ticketPrice);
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
 const h=audienceHype(e),m=ticketMarket(publicEvent(e),h);
 const target=ticketTarget(e,m,e.ticketPrice);
 const opening=Math.min(target,Math.round(target*(eventDate(e)<=state.date?1:.07+.78*Math.pow(h/100,1.6))));
 e.tickets={opened:state.date,marketPrice:m.fair,price:e.ticketPrice,openingHype:h,sold:0,gross:0,refunds:0,last:state.date,opening,history:[]};
 sellSeats(e,opening*(eventDate(e)<=state.date||opening===e.capacity?1:.7));
 e.tickets.history.push([state.date,e.tickets.sold]);
}
function publishCard(e){
 if(e.injuryWithdrawals?.some(w=>!w.resolved))return 'Resolve withdrawals before publishing.';
 const invalid=protectCard(e);if(invalid)return invalid;
 if(!e.venueBooked)return 'Book a venue first.';
 if(e.bouts.length>15)return 'Maximum of 15 fights.';
 if(e.finalised&&!e.tickets&&finalProblem(e))e.finalised=false;
 const before=publicCard(e),old=audienceHype(e),next=publicationOf(e);
 for(const w of e.injuryWithdrawals||[])if(w.resolved)settleCardChange(e,w,next.bouts);
 if(changedCard(e)){
  const version=e.releaseVersion=(e.releaseVersion||0)+1;
  socialPost('News',e.name+(e.publication?' · Card update':' · Event announced'),e.venue+' · '+eventDate(e),{key:'release-'+e.id+'-'+version});
  e.publication=next;
  for(const b of next.bouts)if(!before.some(x=>fightKey(x)===fightKey(b))){
   for(const id of [b.aid,b.bid]){
    const f=eventDayFighter(id);
    if(localSupport(f,e,b).returnVisit)socialPost('Fans',f.name+' returns to '+e.city,'A hometown crowd awaits '+f.name+' at '+e.name+'.',{key:'homecoming-'+e.id+'-'+id,fighterIds:[id],localEngagement:4});
   }
   socialPost('News','Fight announced: '+eventBoutName(b),e.name+' · '+b.slot,{key:'bout-'+e.id+'-'+version+'-'+fightKey(b),fighterIds:[b.aid,b.bid]});
  }
  if(e.tickets){
   const removed=before.filter(b=>!next.bouts.some(x=>fightKey(x)===fightKey(b)));
   const t=e.tickets;
   if(removed.length){
    const lost=Math.round(t.sold*Math.min(.25,removed.reduce((n,b)=>n+withdrawalImpact(e,b,next.bouts),0)));
    changeSeats(e,lost,true);
    socialPost('News',e.name+' · Withdrawals',removed.map(eventBoutName).join(', ')+' removed from the card.',{key:'withdraw-'+e.id+'-'+version});
   }
   sellSeats(e,Math.max(0,e.capacity*demand(e,audienceHype(e))/100-t.sold)*Math.max(0,audienceHype(e)-old)/250);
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
// Fight-week dates are derived from the bout date, including across month boundaries.
function fightWeek(e){
 const night=eventDate(e),day=new Date(night+'T12:00:00Z').getUTCDay();
 const monday=addDays(night,-((day+6)%7));
 return {night,monday,friday:addDays(monday,4),press:addDays(night,-((day+3)%7||7)),weigh:addDays(night,-1)};
}
function scheduleProblem(e,kind,date){
 const week=fightWeek(e);
 if(!e.publication||!publicCard(e).length)return 'Publish a fight before scheduling promotions.';
 if(e.started||e.done||!campaignTypes[kind]||!date||date<state.date||date>=week.night)return 'Choose a date from today through the day before the event.';
 if(kind===6&&e.type==='PPV')return 'Pay Per View press conferences are automatic.';
 if(kind===7&&(date<week.monday||date>week.friday))return 'Open workouts are available Monday to Friday of fight week.';
 if(e.campaigns?.some(x=>x.date===date&&x.kind===kind))return 'Already scheduled on this day.';
 if(date===state.date&&state.cash<campaignTypes[kind][1])return 'Insufficient funds.';
 return '';
}
function syncFightWeek(e){
 if(e.done||e.started)return;
 const week=fightWeek(e);
 e.campaigns=(e.campaigns||[]).filter(x=>x.done||(
  x.date<week.night&&!(x.kind===7&&(x.date<week.monday||x.date>week.friday))&&
  !(x.kind===6&&(e.type==='PPV'||x.mandatory))));
 if(e.type==='PPV'&&!e.campaigns.some(x=>x.kind===6&&x.date===week.press&&x.done)){
  e.campaigns.push({date:week.press,kind:6,mandatory:true});
 }
}
function processFightWeek(e){
 if(e.done||e.started)return;
 checkReserves(e);
 syncFightWeek(e);
 const week=fightWeek(e);
 if(state.date>=week.weigh&&!e.weighInHeld)holdOfficialWeighIn(e);
 for(const x of e.campaigns)if(!x.done&&x.date<=state.date)runCampaign(e,x);
}
function calendarEntries(e){
 const week=fightWeek(e);
 const items=(e.campaigns||[]).map((x,index)=>({...x,index,label:campaignTypes[x.kind]?.[0]||'Promotion',color:x.kind===6?'press':x.kind===7?'workout':'promo'}));
 items.push({date:week.weigh,label:'Official weigh-in',mandatory:true,done:e.weighInHeld,color:'weigh'});
 items.push({date:week.night,label:e.name||'Fight night',mandatory:true,color:'night'});
 return items;
}
function calendarMonth(date,delta){
 const d=new Date(date.slice(0,7)+'-01T12:00:00Z');d.setUTCMonth(d.getUTCMonth()+delta);return iso(d);
}
function calendarHTML(e,month,selected,preview=false){
 const entries=calendarEntries(e),first=calendarMonth(month,0),next=calendarMonth(first,1);
 const earliest=[state.date,...entries.map(x=>x.date)].sort()[0];
 const stamp=new Date(first+'T12:00:00Z'),title=stamp.toLocaleDateString('en-GB',{month:'long',year:'numeric',timeZone:'UTC'});
 const active=entries.filter(x=>x.date===selected);
 const dot=color=>'<i class="pc-dot pc-'+color+'" aria-hidden="true"></i>';
 const locked=preview||!e.publication||!publicCard(e).length;
 let grid=['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(x=>'<small>'+x+'</small>').join('');
 grid+='<span></span>'.repeat((stamp.getUTCDay()+6)%7);
 for(let day=first;day<next;day=addDays(day,1)){
  const list=entries.filter(x=>x.date===day);
  const label=[shortDate(day),...list.map(x=>x.label+(x.mandatory?' (automatic)':''))].join(' · ');
  const closed=day<state.date||day>=eventDate(e)||locked;
  grid+='<button type="button" data-pc-day="'+day+'" title="'+esc(label)+'" aria-label="'+esc(label)+'" aria-pressed="'+(day===selected)+'" class="'+
   (day===state.date?'pc-today ':'')+(day===eventDate(e)?'pc-event ':'')+(closed?'pc-off':'')+'" '+(closed&&!list.length?'disabled':'')+'><span>'+Number(day.slice(-2))+'</span><b>'+
   [...new Set(list.map(x=>x.color))].map(dot).join('')+'</b></button>';
 }
 const lines=active.map(x=>'<div class="pc-item">'+dot(x.color)+'<span>'+esc(x.label)+'</span><small>'+
  (x.failed?'Failed':x.done?'Completed':x.mandatory?'Automatic':money(campaignTypes[x.kind][1]))+'</small>'+
  (!preview&&!x.done&&!x.mandatory&&x.date>=state.date?'<button type="button" data-pc-cancel="'+x.index+'">Cancel</button>':'')+'</div>').join('');
 const options=campaignTypes.map(([name,cost],kind)=>{
  if(kind===6&&e.type==='PPV')return '';
  const problem=scheduleProblem(e,kind,selected);
  return '<option value="'+kind+'" '+(problem?'disabled':'')+'>'+name+' · '+money(cost)+(problem&&kind===7?' (fight week only)':'')+'</option>';
 }).join('');
 const canBook=!locked&&selected>=state.date&&selected<eventDate(e);
 const note=preview?'Save the event changes to schedule activities.':locked?'Publish a fight to schedule promotions.':'Select a date before fight night to add activities.';
 return `<div class="pc-month"><div class="row"><button type="button" data-pc-move="-1" aria-label="Previous month" ${first<=calendarMonth(earliest,0)?'disabled':''}>‹</button><strong>${title}</strong><button type="button" data-pc-move="1" aria-label="Next month" ${next>eventDate(e)?'disabled':''}>›</button></div>
 <div class="pc-grid">${grid}</div></div><div class="pc-day"><strong>${shortDate(selected)}</strong>
 ${lines||'<p class="muted">No activities scheduled.</p>'}
 ${active.some(x=>x.color==='weigh')&&e.weighInReport?.length?'<details><summary>Weigh-in results</summary>'+e.weighInReport.map(r=>'<div>'+esc(r)+'</div>').join('')+'</details>':''}
 ${canBook?'<label>Activity<select id="campaign-type">'+options+'</select></label><button type="button" id="schedule-campaign">Schedule activity</button>':'<p class="muted">'+note+'</p>'}
 <div class="pc-key">${dot('night')}Event date ${dot('press')}Press conference ${dot('weigh')}Weigh-in ${dot('workout')}Open workouts ${dot('promo')}Promotion</div>
 <small class="muted">White outline marks today. Automatic activities are included in production costs.</small></div>`;
}
function bindCalendar(e){
 const root=$('promo-calendar');if(!root)return;
 let month=eventDate(e),selected=month,view=e;
 const draw=()=>{root.innerHTML=calendarHTML(view,month,selected,view!==e)};
 function preview(){
  const date=bookingDates(e).find(x=>x.weeks===Number($('planDate').value))?.date||eventDate(e);
  const type=$('planType').value||e.type;
  view=date===eventDate(e)&&type===e.type?e:{...e,date,type,campaigns:[...(e.campaigns||[])]};
  syncFightWeek(view);month=selected=date;draw();
 }
 for(const key of ['planDate','planType'])$(key)?.addEventListener('change',preview);
 root.onclick=ev=>{
  const btn=ev.target.closest('button');if(!btn||btn.disabled)return;
  const {pcDay,pcMove,pcCancel}=btn.dataset;
  if(pcMove){
   month=calendarMonth(month,Number(pcMove));
   selected=month===calendarMonth(eventDate(view),0)?eventDate(view):month===calendarMonth(state.date,0)?state.date:month;
   return draw();
  }
  if(pcDay){selected=pcDay;return draw()}
  if(view!==e)return;
  if(pcCancel!=null){
   const x=e.campaigns[Number(pcCancel)];
   if(!x||x.date!==selected||x.mandatory||x.done||x.date<state.date)return;
   e.campaigns.splice(Number(pcCancel),1);
  }else if(btn.id==='schedule-campaign'){
   const control=$('campaign-type');if(!control.value)return;
   const kind=Number(control.value),issue=scheduleProblem(e,kind,selected);
   if(issue)return alert(issue);
   const x={date:selected,kind};e.campaigns.push(x);
   if(selected===state.date)runCampaign(e,x);
  }else return;
  recordHype(e);plannerCheckpoint(e);save();draw();
 };
 draw();
}
function runCampaign(e,x){
 if(x.done||!e.publication||!publicCard(e).length)return;
 const [name,fee,power]=campaignTypes[x.kind],cost=x.mandatory?0:fee;
 if(cost>0&&state.cash<cost){x.done=true;x.failed=true;log(e.name+' · Campaign cancelled for insufficient funds.');return}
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
  campDay(e);processFightWeek(e);
  if(eventDate(e)===state.date)for(const w of e.injuryWithdrawals||[])settleCardChange(e,w,publicCard(e));
  if(!e.lastRumourCheck||e.lastRumourCheck!==state.date){
   e.lastRumourCheck=state.date;
   for(const b of e.bouts){
    if(e.injuryWithdrawals?.some(w=>!w.resolved&&[b.aid,b.bid].includes(w.fighterId)))continue;
    const key=fightKey(b);if(publicCard(e).some(x=>fightKey(x)===key)||e.rumours?.some(x=>x.key===key))continue;
    const f=eventDayFighter(b.aid),g=eventDayFighter(b.bid);if(!f||!g)continue;
    const risk=.00003*(1+Number(!!b.title)+rivalryIntensity(f,g)/50+(200-(f.hiddenPersonalityFactors?.discipline??50)-(g.hiddenPersonalityFactors?.discipline??50))/100+(f.popularity+g.popularity)/100);
    if(Math.random()<risk){(e.rumours??=[]).push({date:state.date,key});socialPost('News','Unconfirmed matchup rumour',eventBoutName(b)+' is being discussed. No official confirmation.',{key:'rumour-'+e.id+'-'+key});break}
   }
  }
  recordHype(e);
  const t=e.tickets;if(!t||t.last===state.date)continue;
  const h=audienceHype(e),d=demand(e,h),days=(Date.parse(eventDate(e))-Date.parse(state.date))/86400000;
  if(t.last===t.opened)sellSeats(e,Math.max(0,Math.min(t.opening,e.capacity*d/100)-t.sold));
  const remaining=Math.max(0,e.capacity*d/100-t.sold);
  const pace=days<=0?1:(.85+.3*Math.random())/(days+1)*(days<7?1.4:.85);
  sellSeats(e,remaining*Math.min(1,pace));
  t.last=state.date;t.history.push([state.date,t.sold]);
 }
}
const priceStyles=['Affordable','Competitive','Balanced','Premium','Luxury'];
function priceStops(m){return [.6,.8,1,1.2,1.6].map(x=>Math.max(10,5*Math.round(x*m.anchor/5)))}
function ticketEstimate(e,m,price){
 const announced=e.bouts.filter(b=>publicCard(e).some(x=>fightKey(x)===fightKey(b)&&x.slot===b.slot&&!!x.title===!!b.title)).length;
 const spread=.065+.24*(1-Math.min(1,announced/Math.max(8,e.bouts.length)));
 const center=ticketTarget(e,m,price);
 const range=[-1,1].map(sign=>Math.max(0,Math.min(e.capacity,Math.round(center+sign*spread*(center*.65+e.capacity*.35)))));
 const gate=range.map(n=>{
  const sample={...e,tickets:{price,sold:0,gross:0,refunds:0,marketPrice:m.fair,openingHype:m.h}};
  sellSeats(sample,n);return sample.tickets.gross;
 });
 return {center,range,gate};
}
function estimateHTML(e,m,price){
 const {range,gate}=ticketEstimate(e,m,price);
 const stat=(label,value)=>'<div><small>'+label+'</small><strong>'+value+'</strong></div>';
 return stat('Estimated attendance',range.map(n=>n.toLocaleString()).join(' – '))+
  stat('Occupancy',range.map(n=>Math.round(100*n/e.capacity)+'%').join(' – '))+
  stat('Estimated gate',gate.map(n=>money(n)).join(' – '));
}
function financialRange(e,f,m=ticketMarket(e),price=e.ticketPrice){
 const {gate}=ticketEstimate(e,m,price);
 const revenue=gate.map(g=>Math.max(g,e.tickets?e.tickets.gross-e.tickets.refunds:0)+f.broadcastRevenue+f.sponsorship);
 return '<div class="feed">Projected revenue · '+revenue.map(money).join(' – ')+'</div>'+
  '<div class="feed">Projected fighter purses · '+money(f.purses)+'</div>'+
  '<div class="feed">Projected total costs · '+money(f.costs)+'</div>'+
  '<div class="feed"><strong>Projected profit · '+revenue.map(n=>money(n-f.costs)).join(' – ')+'</strong></div>';
}
function priceEditor(e){
 const m=ticketMarket(e),price=reviewClamp(e.ticketPrice,10,m.max);
 return `<section class="price-panel"><div><label for="ticket-price">Average ticket price</label>
 <div class="price-entry"><button type="button" id="less-price" aria-label="Decrease by five dollars">−</button>
 $<input id="ticket-price" type="number" min="10" max="${m.max}" step="1" value="${price}">
 <button type="button" id="more-price" aria-label="Increase by five dollars">+</button></div></div>
 <div class="price-track"><input id="price-slider" list="price-ticks" aria-label="Average ticket price in dollars" type="range" min="10" max="${m.max}" step="5" value="${price}">
 <datalist id="price-ticks"></datalist><div class="price-stops">${priceStyles.map((label,i)=>`<button type="button" data-strategy="${i}">${label}<small>${money(priceStops(m)[i])}</small></button>`).join('')}</div>
 </div><div class="price-market">Market demand<div id="price-demand" aria-live="polite">${hypeMeter(ticketTarget(e,m,price)/e.capacity*100)}</div></div>
 <details><summary>Ticket forecast</summary><div id="price-estimate">${estimateHTML(e,m,price)}</div>
 <small class="muted">Estimates narrow as fights are announced. Prices lock when tickets go on sale.</small></details></section>`;
}
function bindPriceEditor(e){
 const input=$('ticket-price'),slider=$('price-slider');
 if(e.tickets||!input||!slider||!slider.max)return;
 const buttons=[...document.querySelectorAll('[data-strategy]')];
 let draft,m,stops,finance;
 function update(value,typing=false){
  const price=reviewClamp(Math.round(value),10,m.max);
  if(!typing)input.value=price;
  slider.value=price;
  slider.setAttribute('aria-valuetext',money(price));
  buttons.forEach((btn,i)=>btn.setAttribute('aria-pressed',String(stops[i]===price)));
  $('price-demand').innerHTML=$('planArena').value?hypeMeter(ticketTarget(draft,m,price)/draft.capacity*100):'Choose venue';
  $('price-estimate').innerHTML=estimateHTML(draft,m,price);
  $('less-price').disabled=price<=10;$('more-price').disabled=price>=m.max;
  if($('price-financials'))$('price-financials').innerHTML=$('planArena').value?financialRange(draft,finance,m,price):'Select a venue for financial projections.';
  if(!$('planArena').value)$('price-estimate').textContent='Select an available venue to see the forecast.';
 }
 function refresh(){
  const venueId=$('planArena').value;
  draft={...e,venueId:venueId||e.venueId,type:$('planType').value||e.type,date:bookingDates(e).find(d=>d.weeks===Number($('planDate').value))?.date||e.date};
  refreshEventPrices(draft);
  finance=forecast(draft);m=ticketMarket(draft);stops=priceStops(m);input.max=slider.max=m.max;
  $('price-ticks').innerHTML=stops.map(n=>'<option value="'+n+'"></option>').join('');
  buttons.forEach((btn,i)=>btn.querySelector('small').textContent=money(stops[i]));
  update(+input.value);
  
 }
 buttons.forEach((btn,i)=>btn.onclick=()=>update(stops[i]));
 slider.oninput=()=>update(+slider.value);
 input.oninput=()=>{if(input.value)update(+input.value,true)};
 input.onchange=()=>update(+input.value);
 $('less-price').onclick=()=>update(+input.value-5);
 $('more-price').onclick=()=>update(+input.value+5);
 for(const id of ['planArena','planCity','planType','planDate'])$(id).addEventListener('change',refresh);
 refresh();
}
function plannerHTML(e){
 syncFightWeek(e);
 const t=e.tickets;
 return '<section class="feed"><div class="row"><strong>'+salesStatus(e)+(e.publication&&changedCard(e)?' · Unpublished changes':'')+'</strong><span>'+e.bouts.length+' / 15 confirmed</span></div>'+
 '<div class="event-fields"><label>Projected hype'+hypeMeter(audienceHype(e,true),e,'projected')+'</label><label>Public hype'+hypeMeter(audienceHype(e),e)+'</label></div>'+
 (t?'<div class="row"><strong>'+t.sold.toLocaleString()+' / '+e.capacity.toLocaleString()+' tickets sold</strong><span>'+Math.round(t.sold/e.capacity*100)+'% · Average ticket price '+money(t.price)+' · Locked'+'</span></div><progress style="width:100%" max="'+e.capacity+'" value="'+t.sold+'"></progress><details><summary>Sales history</summary>'+t.history.map(([d,n])=>'<div class="row"><span>'+esc(shortDate(d))+'</span><strong>'+n.toLocaleString()+'</strong></div>').join('')+'</details>':priceEditor(e))+
 '<div class="actions" style="margin:14px 0;flex-wrap:wrap"><button id="saveEventDetails">Save</button><button class="primary" id="publish-card">'+(e.publication?'Publish update':'Publish')+'</button><button id="finalise-card" '+(e.finalised?'disabled':'')+'>'+(e.finalised?'Finalised':'Finalise Event')+'</button><button id="discard-editor">Cancel</button></div>'+
 '<p class="muted">'+esc(e.tickets?'Sales remain open during card updates.':finalProblem(e)||'Publish and manually finalise the same card to open ticket sales.')+'</p>'+
 '<h3>Promotion calendar</h3><div id="promo-calendar">'+calendarHTML(e,eventDate(e),eventDate(e))+'</div></section>';
}
let plannerUndo=null;
function plannerCheckpoint(e){
 plannerUndo={id:e.id,date:state.date,event:state.events.includes(e)?JSON.stringify(e):null,
  offers:JSON.stringify((state.inbox||[]).filter(m=>String(m.fightOffer?.eventId)===String(e.id)))};
}
function bindPlanner(e){
 bindBooking(e);bindPriceEditor(e);
 if(!plannerUndo||plannerUndo.id!==e.id||plannerUndo.date!==state.date)plannerCheckpoint(e);
 const commit=action=>{
  const fields={};
  for(const el of document.querySelectorAll('[data-event-field]'))fields[el.dataset.eventField]=el.value;
  const date=e.venueBooked?e.date:bookingDates(e).find(d=>d.weeks===Number(fields.date))?.date;
  if(!fields.name?.trim()||!date||date<state.date||bookedEvent(date,e))return alert('Check the event name and date.');
  if(fields.type!==e.type&&!Object.hasOwn(bookingTypes,fields.type))return alert('Choose Fight Night or Pay Per View.');
  if(date!==e.date&&(e.acceptedHold||e.bouts.length))return alert('Keep the agreed date for booked fighters.');
  const price=Number(e.tickets?.price??$('ticket-price')?.value??e.ticketPrice);

  if(action==='finalise'&&!e.venueBooked)return alert('Save or publish the venue booking first.');
  const draft={...e,...fields,date,venueId:e.venueBooked?e.venueId:fields.venueId,venueBooked:true};
  if(draft.broadcast==='PPV'&&draft.type!=='PPV')return alert('Pay Per View requires a Pay Per View event.');
  const conflict=venueConflict(VENUE_CATALOG.find(v=>v.id===draft.venueId),date,e);
  if(conflict)return alert(conflict+'. Choose an available venue.');
  refreshEventPrices(draft);draft.ticketPrice=e.tickets?.price??price;
  if(!e.tickets&&(!Number.isInteger(price)||price<10||price>ticketMarket(draft).max))return alert('Choose a price from $10 to '+money(ticketMarket(draft).max)+'.');
  if(action==='finalise'&&finalProblem(draft))return alert(finalProblem(draft));
  if(action==='publish'&&draft.bouts.length>15)return alert('Maximum of 15 fights.');
  Object.assign(e,draft);
  const error=action==='publish'?publishCard(e):action==='finalise'?finaliseCard(e):'';
  if(error)return alert(error);
  processFightWeek(e);recordHype(e);plannerCheckpoint(e);save();render();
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
 bindCalendar(e);
}

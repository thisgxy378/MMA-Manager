const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..');
function boot(saved=null){
 const storage=new Map(saved?[['mma_gm_management_v01',saved]]:[]);
 const el=()=>({innerHTML:'',value:'',style:{},dataset:{},addEventListener(){},querySelector(){return el()},querySelectorAll(){return []},setAttribute(){},appendChild(){},classList:{add(){},remove(){},toggle(){}}});
 const elements=new Map(),document={getElementById(id){if(!elements.has(id))elements.set(id,el());return elements.get(id)},querySelectorAll(){return []},querySelector(){return el()},addEventListener(){},body:el(),createElement:el};
 const ctx=vm.createContext({console,document,localStorage:{getItem:k=>storage.get(k)||null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},alert(){},confirm(){return true},setTimeout(){},clearTimeout(){},Intl,Blob,URL});
 ctx.window=ctx;ctx.globalThis=ctx;
 const html=fs.readFileSync(path.join(root,'index.html'),'utf8');
 for(const m of html.matchAll(/<script(?: src="([^"]+)")?>([\s\S]*?)<\/script>/g)){
  const filename=m[1]?.split('?')[0];
  const code=filename?fs.readFileSync(path.join(root,filename),'utf8'):m[2];
  vm.runInContext(code,ctx,{filename:filename||'index.html'});
 }
 return {ctx,run:code=>vm.runInContext(code,ctx),storage};
}
const {run}=boot();
run("state=initial('UFC');migrate();save()");
run(`
const team=state.fighters.filter(f=>f.promotion===state.player&&f.status==='Professional'&&!holderLabel(f));
const show=eventNormalize({id:'night',name:'Night',date:addDays(state.date,21),bouts:[],venueBooked:true});
state.events=[show];state.selectedEventId='night';state.eventScreen='edit';tab='Events';
function match(i){return {aid:team[i*2].id,bid:team[i*2+1].id,slot:i===0?'Main Event':i===1?'Co-Main Event':'Main Card',rounds:3}}
show.bouts=Array.from({length:5},(_,i)=>match(i));
`);
assert.match(run('finaliseCard(show)'),/six/);
assert.equal(run('audienceHype(show)'),0);
assert.equal(run('publishCard(show)'),"");
assert.equal(run('!!show.tickets'),false);
run("show.bouts.push(match(5));show.bouts[1].slot='Preliminary'");
assert.match(run('finaliseCard(show)'),/co-main/);
run("show.bouts[1].slot='Co-Main Event'");
assert.equal(run('!!show.finalised'),false);
assert.equal(run('finaliseCard(show)'),"");
assert.equal(run('!!show.tickets'),false);
assert.equal(run('publishCard(show)'),"");
assert.ok(run('show.tickets.sold>0&&show.tickets.sold<=show.capacity'));
const sold=run('show.tickets.sold');
run('publishCard(show);salesTick()');
assert.equal(run('show.tickets.sold'),sold);
run("show.campaigns=[{kind:6,date:addDays(state.date,1)}];advance(7)");
assert.ok(run('show.tickets.sold>=show.tickets.opening&&show.campaigns[0].done'));
assert.ok(run("hypeMeter(audienceHype(show),show).match(/Stable|Rising|Falling/)"));
assert.ok(run("finalProblem({...show,bouts:Array(16).fill(match(0))}).includes('15')"));
run("show.bouts.pop();publishCard(show)");
assert.ok(run("show.tickets.refunds>0&&show.tickets.opened===addDays(state.date,-7)"));
run("show.bouts.push(match(6));publishCard(show)");
assert.equal(run("show.tickets.opened"),run("addDays(state.date,-7)"));
run("advance(14);runEvent()");
assert.ok(run('show.started&&show.eventDaySnapshot.attendance===show.tickets.sold'));
assert.ok(run('show.eventDaySnapshot.ticketRevenue===show.tickets.gross-show.tickets.refunds'));
run("while(!show.done&&show.nextFightIndex>=0){const i=show.nextFightIndex;runEvent('instant');if(i===show.nextFightIndex)break}");
assert.ok(run('show.done&&show.eventDayFinancials.attendance===show.tickets.sold'));

const editor=boot();
editor.run(`state=initial('UFC');migrate();tab='Events';state.eventScreen='edit';
const example=eventNormalize({id:'draft',date:addDays(state.date,14),name:'Original',bouts:[]});
state.events=[example];state.selectedEventId=example.id;render();
example.name='Unsaved';state.cash+=500;const unrelated=state.cash;
$('discard-editor').onclick();`);
assert.ok(editor.run("state.events[0].name==='Original'&&state.cash===unrelated&&state.eventScreen==='list'"));

const planner=boot().run;
planner(`state=initial('UFC');migrate();tab='Events';state.eventScreen='create';
state.events=[eventNormalize({id:'book',name:'Taken & Co',date:saturdayAfterWeeks(6),bouts:[]})];render();
function attempt(w,t){$('createWeeks').value=w;$('createType').value=t;$('createName').value='Test';$('createEvent').onclick()}`);
const form=planner('events()');
assert.match(form,/value="6" disabled[^<]+Booked — Taken &amp; Co/);
assert.match(form,/value="7" selected/);
assert.match(form,/Pay Per View/);
assert.doesNotMatch(form,/Tournament|Regional|value="5"/);
planner("attempt(5,'PPV');attempt(6,'PPV');attempt(17,'PPV');attempt(7,'Regional')");
assert.equal(planner('state.events.length'),1);
planner("attempt(7,'PPV')");
assert.ok(planner("state.events.length===2&&state.events[1].type==='PPV'&&state.events[1].date===saturdayAfterWeeks(7)"));
planner("state.events=bookingDates().map(d=>({date:d.date,name:'Booked'}))");
assert.match(planner('createEventScreen()'),/id="createEvent" disabled/);

const book=boot().run;
book(`state=initial('UFC');migrate();
const night=eventNormalize({id:'venue-test',name:'Test',date:saturdayAfterWeeks(6),bouts:[]});
state.events=[night];state.selectedEventId=night.id;
const athlete=state.fighters.find(f=>fighterAvailable(f,night));
athlete.unavailableUntil=addDays(night.date,1);
const blocked=VENUE_CATALOG.find(v=>venueConflict(v,night.date,night));
const openVenue=VENUE_CATALOG.find(v=>!venueConflict(v,night.date,night));
$('planDate').value='6';$('planType').value='Fight Night';bindBooking(night);`);
assert.match(book("$('planArena').innerHTML"),/disabled>[^<]+Outside booking/);
assert.doesNotMatch(book("broadcastOptions('Fight Night','PPV')"),/PPV/);
assert.match(book("broadcastOptions('PPV','Streaming')"),/Pay Per View/);
assert.match(book("eventFighterCards([athlete],night)"),/Medical Suspension until .*button disabled data-pick-fighter/);
assert.equal(book("pickerIssue(athlete,night,athlete.unavailableUntil)"),'');
book(`const formFields={name:'Test',date:'6',venueId:blocked.id,type:'Fight Night',broadcast:'Streaming'};
document.querySelectorAll=q=>q==='[data-event-field]'?Object.entries(formFields).map(([eventField,value])=>({dataset:{eventField},value})):[];
$('ticket-price').value='75';bindPlanner(night);$('saveEventDetails').onclick()`);
assert.ok(!book('night.venueBooked'));
book("formFields.venueId=openVenue.id;formFields.broadcast='PPV';$('saveEventDetails').onclick()");
assert.ok(!book('night.venueBooked'));
book("formFields.broadcast='Streaming';$('saveEventDetails').onclick()");
assert.ok(book('night.venueBooked&&night.venueId===openVenue.id&&night.city===openVenue.city'));
assert.equal(book("venueConflict(openVenue,night.date,{})"),'Reserved');
assert.equal(book("venueConflict(openVenue,night.date,night)"),'');

const picker=book("eventFighterCards([athlete],night)");
assert.doesNotMatch(picker,/potential/i);
assert.match(picker,/Hide unavailable fighters/);
assert.ok(book('eventFighterCards([athlete],night).includes(fighterFlag(athlete))&&eventFighterCards([athlete],night).includes(eventDayCornerSnapshot(athlete).rank)'));
book(`const unavailableCard={dataset:{fighterCard:String(athlete.id),search:'test'},querySelector:()=>({disabled:true})};
$('eventFighterGrid').querySelectorAll=()=>[unavailableCard];
$('hideUnavailable').checked=true;bindFighterCards()`);
assert.ok(book('unavailableCard.hidden'));
assert.ok(book("$('eventResetFilters').onclick();!unavailableCard.hidden"));
assert.match(run('plannerHTML(show)'),/Average ticket price/);
assert.ok(run(`VENUE_CATALOG.every(v=>{
 const e={venueId:v.id,capacity:v.capacity,tickets:{price:99,sold:0,gross:0,refunds:0,openingHype:35}},t=e.tickets;
 sellSeats(e,Math.floor(e.capacity/2));
 if(t.gross>=t.sold*t.price)return false;
 changeSeats(e,100,true);
 sellSeats(e,e.capacity);
 if(t.sold!==e.capacity||t.gross-t.refunds!==e.capacity*99)return false;
 changeSeats(e,e.capacity,true);
 return t.sold===0&&t.gross===t.refunds;
})`));
assert.ok(run(`const oldSale={capacity:1500,tickets:{price:80,sold:700,gross:64000,refunds:8000}};
sellSeats(oldSale,0);
oldSale.tickets.gross===64000&&oldSale.tickets.refunds===8000&&oldSale.tickets.sold===700`));
assert.match(run('eventDaySummary(show)'),/Gate revenue/);assert.doesNotMatch(run('eventDaySummary(show)'),/Gross ticket sales|Ticket refunds/);

// Resolve an upset through the event engine, keeping the historical corners intact.
const belt=boot();
belt.run(`state=initial('UFC');migrate();tab='Events';state.eventScreen='edit';
const beltKey='UFC|Male|Lightweight',beltTitle=state.championships[beltKey];
const former=eventDayFighter(beltTitle.championId),contenders=()=>rankingPositions('UFC','Male','Lightweight');
const challenger=eventDayFighter(contenders()[0]);
const defence={aid:former.id,bid:challenger.id,weightClass:'Lightweight',title:false,titleType:null,rounds:3,slot:'Main Event'};
const showBelt=eventNormalize({id:'upset',name:'Upset',promotion:'UFC',date:state.date,bouts:[defence],started:true,nextFightIndex:0,results:[],pursesPaid:0,finishers:[],bestFightScore:-1});
state.events=[showBelt];state.selectedEventId='upset';eventDayStartSnapshot(showBelt);
const upset=simulateFightRounds(former,challenger,5);
upset.winner=challenger;upset.loser=former;
runEvent('instant',upset);`);
assert.ok(belt.run("beltTitle.championId===challenger.id&&fighterCardRanking(challenger)==='Champion'&&!holderLabel(former)"));
assert.ok(belt.run("contenders().length===Math.min(15,state.fighters.filter(f=>f.promotion==='UFC'&&f.gender==='Male'&&f.division==='Lightweight'&&f.status!=='Amateur'&&!holderLabel(f)).length)&&contenders().every((id,i)=>fighterCardRanking(eventDayFighter(id))==='#'+(i+1))"));
assert.ok(belt.run("defence.eventDayCorners[former.id].rank==='Champion'&&eventDayCornerSnapshot(challenger).rank==='Champion'"));
assert.ok(belt.run("rankingsView().includes(esc(challenger.name)+'</strong> <span class=\"pill\">Champion')"));
const reloadBelt=boot(belt.storage.get('mma_gm_management_v01'));
assert.equal(reloadBelt.run("state.championships['UFC|Male|Lightweight'].championId"),belt.run('challenger.id'));
belt.run("beltTitle.championId=former.id;beltTitle.championName=former.name;delete state.beltResultsVersion;save()");
const repaired=boot(belt.storage.get('mma_gm_management_v01'));
assert.equal(repaired.run("state.championships['UFC|Male|Lightweight'].championId"),belt.run('challenger.id'));
assert.equal(repaired.run("state.championships['UFC|Male|Lightweight'].history.length"),1);
belt.run("recoverBeltResults()");
assert.ok(belt.run("titleOfferProblem(defence,former,eventDayFighter(contenders().find(id=>id!==former.id)))"));
assert.equal(belt.run("titleOfferProblem(defence,former,challenger)"),'');
belt.run(`applyBeltResult(showBelt,{...defence,title:false},former,challenger)`);
assert.ok(belt.run("beltTitle.championId===challenger.id&&beltTitle.history.length===1"));
belt.run(`applyBeltResult(showBelt,{...defence,titleType:'interim'},former,eventDayFighter(contenders().find(id=>id!==former.id)))`);
assert.ok(belt.run("beltTitle.championId===challenger.id&&fighterCardRanking(former)==='Interim champion'&&!contenders().includes(former.id)"));
belt.run("applyBeltResult(showBelt,defence,challenger,former)");
assert.ok(belt.run('beltTitle.defenses===1&&beltTitle.interimChampionId===null'));

// A previous migration already ran. Only the archived result sentence survives.
const legacy=JSON.parse(belt.storage.get('mma_gm_management_v01'));
legacy.beltResultsVersion=1;
const legacyKey='UFC|Male|Lightweight',oldTitle=legacy.championships[legacyKey],oldBout=legacy.events[0].bouts[0];
const winner=oldBout.review.winnerId;
delete oldBout.review;delete oldBout.result;delete legacy.events[0].publication;
oldTitle.history=[];
const fromLegacy=()=>boot(JSON.stringify(legacy));
assert.equal(fromLegacy().run("state.championships['UFC|Male|Lightweight'].championId"),winner);
oldTitle.history=[{date:legacy.date,description:'strip by manager'}];
assert.equal(fromLegacy().run("state.championships['UFC|Male|Lightweight'].championId"),oldTitle.championId);
oldTitle.history=[];oldBout.title=false;
legacy.beltResultsVersion=2;
const automatic=fromLegacy();
assert.equal(automatic.run("state.championships['UFC|Male|Lightweight'].championId"),winner);
assert.doesNotMatch(automatic.run('rankingsView()'),/Review title result|Confirm title change/);
assert.equal(boot(automatic.storage.get('mma_gm_management_v01')).run("state.championships['UFC|Male|Lightweight'].history.length"),1);
oldBout.titleType=null;
legacy.beltResultsVersion=3;
assert.equal(fromLegacy().run("state.championships['UFC|Male|Lightweight'].championId"),winner);
delete oldBout.eventDayCorners;
assert.equal(fromLegacy().run("state.championships['UFC|Male|Lightweight'].championId"),oldTitle.championId);
assert.ok(belt.run("defence.title&&defence.titleType==='undisputed'&&defence.rounds===5"));
assert.ok(belt.run(`(()=>{
 const terms={title:false,rounds:3};
 if(titleOfferProblem(terms,former,challenger)||!terms.title||terms.rounds!==5)return false;
 if(!titleOfferProblem({},challenger,{...former,division:'Featherweight'}))return false;
 const card={bouts:[{aid:former.id,bid:challenger.id,rounds:3}]};
 card.publication=publicationOf(card);
 if(protectCard(card)||changedCard(card)||!card.publication.bouts[0].title)return false;
 $('newFightA').value=former.id;$('newFightB').value=challenger.id;lockDefenceControls();
 return $('newFightTitle').checked&&$('newFightTitle').disabled&&$('newFightRounds').disabled;
})()`));

const market=boot().run;
market(`state=initial('UFC');migrate();
const fm=state.fighters.filter(f=>f.promotion==='UFC'&&f.status==='Professional'&&!holderLabel(f)).slice(0,16);
fm.forEach(f=>{f.nationality='Japan';f.popularity=80});
const night=eventNormalize({id:'pricing',name:'Market test',date:addDays(state.date,56),promotion:'UFC',venueId:'vegas-arena',venueBooked:true,bouts:Array.from({length:8},(_,i)=>({aid:fm[2*i].id,bid:fm[2*i+1].id,slot:i===0?'Main Event':i===1?'Co-Main Event':i<5?'Main Card':'Preliminary'}))});
state.events=[night];state.selectedEventId=night.id;
const head=night.bouts[0],away=eventBoutHype(head,night),awayMarket=ticketMarket(night);
fm[0].nationality=night.country;
const national=eventBoutHype(head,night);fm[0].homeCity=night.city;
const near=ticketMarket(night),stops=priceStops(near);
const width=()=>{const r=ticketEstimate(night,near,stops[2]).range;return r[1]-r[0]};
const early=width();`);
assert.ok(market('eventBoutHype(head,night)>national&&national>away&&near.h>awayMarket.h&&near.interest>awayMarket.interest'));
assert.ok(market('stops.length===5&&stops.every((p,i)=>p%5===0&&(!i||p>stops[i-1]))'));
assert.ok(market('[1.1,1.2,1.3,1.5,1.75,2].every((v,i)=>Math.abs(priceResponse(v)-[.95,.88,.78,.58,.35,.15][i])<1e-6)'));
assert.ok(market('ticketTarget(night,near,stops[0])>ticketTarget(night,near,stops[4])'));
assert.doesNotMatch(market('priceEditor(night)'),/recommended|fair price|ringside|nosebleed/i);
market(`$('ticket-price').value='75';$('price-slider').max='300';$('planArena').value=night.venueId;$('planType').value=night.type;
bindPriceEditor(night);$('price-slider').value='90';$('price-slider').oninput();`);
assert.equal(market("Number($('ticket-price').value)"),90);
assert.match(market("$('price-estimate').innerHTML"),/Estimated gate/);
market("$('more-price').onclick();");
assert.equal(market("Number($('ticket-price').value)"),95);
market(`const old={...night,id:'previous',date:addDays(night.date,-400),done:true,tickets:{sold:night.capacity}};
state.events.push(old);
const past=ticketMarket(night);
const comeback=localSupport(fm[0],night,head).returnVisit;
old.date=addDays(night.date,-10);const repeat=ticketMarket(night);
state.events.pop();`);
assert.ok(market('comeback&&past.fair>near.fair&&repeat.interest<past.interest'));
market('night.publication=publicationOf(night)');
assert.ok(market('width()<early'));
market('night.ticketPrice=stops[2];finaliseCard(night)');
assert.doesNotMatch(market('plannerHTML(night)'),/price-slider/);
assert.ok(market('night.tickets.price===stops[2]&&night.tickets.sold>0'));
market(`function sampleValue(id,score){return {id,name:id,promotion:'UFC',tickets:{marketPrice:100,price:160},bouts:[{review:{score}}]}}
const basePrestige=state.social.fanbases.UFC.prestige;
const first=sampleValue('poor',25);settleTicketValue(first);settleTicketValue(first)`);
assert.ok(market('state.social.fanbases.UFC.prestige===basePrestige&&state.ticketTrust.UFC.strikes===1'));
market("settleTicketValue(sampleValue('again',30))");
assert.ok(market('state.social.fanbases.UFC.prestige<basePrestige&&state.ticketTrust.UFC.loyalty<50'));
market("const priorLoyalty=state.ticketTrust.UFC.loyalty;settleTicketValue(sampleValue('excellent',95))");
assert.ok(market("state.ticketTrust.UFC.loyalty>priorLoyalty&&state.ticketTrust.UFC.strikes===1"));

const calendar=boot(),cal=calendar.run;
cal(`state=initial('UFC');migrate();state.date='2026-07-23';
const fighters=state.fighters.filter(f=>f.promotion==='UFC'&&!holderLabel(f));
const card=eventNormalize({id:'month',name:'New month',type:'PPV',date:'2026-08-01',venueBooked:true,bouts:[{aid:fighters[0].id,bid:fighters[1].id,slot:'Main Event',rounds:5}]});
state.events=[card];state.selectedEventId=card.id;
const html=plannerHTML(card);
const clickCal=dataset=>$('promo-calendar').onclick({target:{closest:()=>({dataset})}});
bindCalendar(card);`);
assert.match(cal('html'),/pc-event/);
assert.doesNotMatch(cal('html'),/campaign-date|fightWeighIn/);
assert.ok(cal("scheduleProblem(card,0,'2026-07-25')"));
assert.equal(cal('fightWeek(card).press'),'2026-07-30');
assert.equal(cal('fightWeek(card).weigh'),'2026-07-31');
cal("card.publication=publicationOf(card);clickCal({pcMove:'-1'})");
assert.match(cal("$('promo-calendar').innerHTML"),/July 2026/);
assert.match(cal("$('promo-calendar').innerHTML"),/Press conference \(automatic\)/);
assert.match(cal("$('promo-calendar').innerHTML"),/Official weigh-in \(automatic\)/);
assert.ok(cal("scheduleProblem(card,7,'2026-07-26')&&scheduleProblem(card,6,'2026-07-28')&&scheduleProblem(card,0,card.date)"));
assert.equal(cal("scheduleProblem(card,7,'2026-07-27')"),'');
assert.equal(cal("scheduleProblem(card,7,'2026-07-31')"),'');
cal(`clickCal({pcDay:'2026-07-27'});
function bookActivity(kind){$('campaign-type').value=String(kind);$('promo-calendar').onclick({target:{closest:()=>({dataset:{},id:'schedule-campaign'})}})}
bookActivity(7);bookActivity(0);`);
assert.equal(cal("card.campaigns.filter(x=>x.date==='2026-07-27').length"),2);
assert.ok(cal("scheduleProblem(card,7,'2026-07-27')"));
cal("clickCal({pcCancel:'2'});clickCal({pcCancel:'1'});clickCal({pcDay:'2026-07-30'});clickCal({pcCancel:'0'})");
assert.ok(cal('card.campaigns.length===1&&card.campaigns[0].mandatory'));
cal("advance(6);const beforeMoney=state.cash;advance(1)");
assert.ok(cal("card.campaigns[0].done&&!card.weighInHeld&&state.cash===beforeMoney&&!card.extraMarketing"));
cal("advance(1);const reports=card.weighInReport;processFightWeek(card);save()");
assert.ok(cal("reports.length===2&&reports===card.weighInReport&&card.campaigns.length===1"));
const calReload=boot(calendar.storage.get('mma_gm_management_v01'));
assert.ok(calReload.run("eventSelected().weighInHeld&&eventSelected().campaigns.filter(x=>x.kind===6&&x.done).length===1"));
cal(`const optional={...card,type:'Fight Night',campaigns:[]};syncFightWeek(optional)`);
assert.ok(cal("!optional.campaigns.length&&!scheduleProblem(optional,6,state.date)&&calendarEntries(optional).some(x=>x.color==='weigh')"));

// Independent starts, title contingencies, preparation retention and fees.
const campGame=boot(),camp=campGame.run;
camp(`state=initial('UFC');migrate();tab='Events';state.eventScreen='edit';
const key='UFC|Male|Lightweight',champ=eventDayFighter(state.championships[key].championId);
const group=state.fighters.filter(f=>f.promotion==='UFC'&&f.gender==='Male'&&f.division==='Lightweight'&&!holderLabel(f));
const challenger=group[0],initialDate=state.date;
const e=eventNormalize({id:'reserve',name:'Reserve test',promotion:'UFC',date:addDays(state.date,61),venueBooked:true,bouts:[],acceptedHold:{fighterId:champ.id,opponentId:challenger.id,date:addDays(state.date,61),acceptedOn:state.date}});
state.events=[e];state.selectedEventId=e.id;syncCamps(e);
const starting=e.camps[champ.id].physical;`);
assert.ok(camp("campDisplay(e,champ.id).includes('Fitness')&&!campDisplay(e,champ.id).includes('Tactics')"));
camp(`for(let i=0;i<4;i++){state.date=addDays(state.date,1);gymDailyTick();campDay(e)}
const bout={aid:champ.id,bid:challenger.id,title:true,titleType:'undisputed',slot:'Main Event',weightClass:champ.division,rounds:5,acceptedOn:{[champ.id]:initialDate,[challenger.id]:state.date}};
delete e.acceptedHold;e.bouts.push(bout);syncCamps(e);
const reserve=group.find(x=>backupEligible(e,bout,x)&&!backupConsent(e,bout,x).length);
const q=backupQuote(e,bout,reserve),before=state.cash;`);
assert.ok(camp('e.camps[champ.id].physical>starting&&e.camps[champ.id].plans[challenger.id]>0&&e.camps[challenger.id].plans[champ.id]===0'));
assert.ok(camp("events().includes('Assign backup fighter')&&events().includes('Tactics')"));
assert.ok(camp('signBackup(e,bout,reserve,0,0)&&state.cash===before'));
assert.equal(camp('signBackup(e,bout,reserve,q.fee,q.purse)'),'');
assert.ok(camp('state.cash===before-q.fee&&!fighterAvailable(reserve,e)&&Object.keys(e.camps[reserve.id].plans).length===2'));
camp(`for(let i=0;i<6;i++){state.date=addDays(state.date,1);gymDailyTick();campDay(e)}
e.publication=publicationOf(e);save()`);
const savedCamp=campGame.storage.get('mma_gm_management_v01');
for(const championOut of [true,false]){
 const scenario=boot(savedCamp),step=scenario.run;
 step(`const e=eventSelected(),b=e.bouts[0],r=b.backup,champ=b.aid,out=${championOut?'b.aid':'b.bid'},other=out===b.aid?b.bid:b.aid;
 const balance=state.cash,physical=e.camps[other].physical,prior=e.camps[other].plans[out],plan=e.camps[r.id].plans[other];
 state.date=addDays(e.date,-1);processFightWeek(e);`);
 assert.ok(step('e.weighInHeld&&e.weighInReport.length===3&&bookingClosed(e)&&r.weighed'));
 step(`e.injuryWithdrawals=[{fighterId:out,resolved:false}];checkReserves(e);checkReserves(e)`);
 assert.equal(step('b.titleType'),championOut?'interim':'undisputed');
 assert.ok(step("r.status==='Activated'&&e.injuryWithdrawals[0].resolved&&!changedCard(e)&&state.cash===balance-r.purse&&e.activationPaid===r.purse"));
 assert.ok(step("e.camps[other].physical===physical&&e.camps[other].plans[r.id]<prior&&e.camps[r.id].plans[other]===plan"));
 step(`state.date=e.date;Object.assign(e,{started:true,nextFightIndex:0,results:[],pursesPaid:0,finishers:[],bestFightScore:-1});
 eventDayStartSnapshot(e);const cash=state.cash;
 const fight=simulateFightRounds(eventDayFighter(b.aid),eventDayFighter(b.bid),5,e.camps);
 fight.winner=eventDayFighter(r.id);fight.loser=eventDayFighter(other);runEvent('instant',fight);
 const belt=state.championships['UFC|Male|Lightweight'];`);
 assert.ok(step(championOut?'belt.championId===champ&&belt.interimChampionId===r.id':'belt.championId===r.id'));
 assert.ok(step('e.done&&state.cash===cash+e.actualProfit+e.backupFees+e.activationPaid&&e.eventDayFinancials.costs.some(([k,v])=>k==="Backup preparation fees"&&v===r.fee)'));
}
assert.equal(camp("[84,56,42,28,14,8,7,0].map(noticeName).join('|')"),'Full training camp|Standard notice|Reduced training camp|Short notice|Late notice|Emergency replacement|Fight week replacement|Closed');
const approval=boot(savedCamp).run;
assert.ok(approval(`(()=>{
 const card=eventSelected(),b=card.bouts[0],f=eventDayFighter(b.backup.id);
 const fee=b.backup.fee,purse=b.backup.purse,oldCash=state.cash;
 delete b.backup;
 const original=socialHash;
 try{
  for(const reject of [b.aid,b.bid]){
   socialHash=k=>k==='reserve|'+card.id+'|'+reject+'|'+f.id?0:.999;
   if(!signBackup(card,b,f,fee,purse).includes(eventDayFighter(reject).name)||b.backup||state.cash!==oldCash)return false;
  }
 }finally{socialHash=original}
 state.date=addDays(card.date,-2);
 if(bookingClosed(card)||!offerDates({eventId:card.id}).includes(card.date))return false;
 state.date=addDays(card.date,-1);
 return bookingClosed(card)&&!!signBackup(card,b,f,fee,purse);
})()`));

// Force a developing injury, then vary the assessment independently of the initial roll.
for(const outcome of ['clear','cover','replace','provisional']){
 const check=boot(savedCamp).run;
 check(`
 const e=eventSelected(),b=e.bouts[0],original=incidentRandom;
 if(['replace','provisional'].includes('${outcome}'))delete b.backup;
 if('${outcome}'==='provisional'){
  b.aid=state.fighters.find(f=>backupEligible(e,b,f)).id;
  b.title=false;b.rounds=3;delete b.titleType;syncCamps(e);e.publication=publicationOf(e);
 }
 const initialKey=fightKey(b);
 incidentRandom=k=>k.endsWith('|camp')?0:k.endsWith('|outcome')?${outcome==='clear'?1:0}:.99;
 withdrawalTick();withdrawalTick();
 const c=e.concerns[0];
 `);
 assert.ok(check("e.concerns.length===1&&c.phase==='Monitoring'&&ensureInbox()[0].caseId===c.id&&events().includes('Withdraw fighter')"));
 check("state.date=c.next;withdrawalTick()");
 assert.ok(check("c.phase==='At risk'&&ensureInbox().filter(m=>m.caseId===c.id&&m.status==='Pending').length===1"));
 if(outcome==='provisional')assert.equal(check(`(()=>{
 const f=state.fighters.find(x=>backupEligible(e,b,x)&&!backupConsent(e,b,x).length);
 const q=backupQuote(e,b,f);return signBackup(e,b,f,q.fee,q.purse);
 })()`),'');
 check("state.date=c.next;withdrawalTick();incidentRandom=original");
 if(outcome==='clear')assert.ok(check("c.closed&&c.phase==='Confirmed'&&fightKey(b)===initialKey"));
 if(outcome==='cover')assert.ok(check("b.titleType==='interim'&&b.backup.status==='Activated'&&e.injuryWithdrawals[0].resolved"));
 if(outcome==='provisional')assert.ok(check("!b.title&&b.rounds===3&&b.backup.status==='Activated'"));
 if(outcome==='replace')assert.ok(check("!publicCard(e).length&&publishCard(e).includes('withdrawals')&&events().includes('Postpone fight')"));
}
const move=boot(savedCamp).run;
move(`
const e=eventSelected(),b=e.bouts[0],date=e.date;
delete b.backup;
const c={key:fightKey(b),id:'move',fighterId:b.bid,other:b.aid,reason:'Illness'};
withdrawFighter(e,b,c);
const target=eventNormalize({id:'later',name:'Later',promotion:'UFC',date:addDays(date,14),venueBooked:true,bouts:[]});
state.events.push(target);
globalThis.prompt=()=>'1';
fighterRelationshipFightModifier=()=>null;
evaluateFightOffer=()=>({status:'Rejected'});
rescheduleBout(e,b,e.injuryWithdrawals[0]);
`);
assert.ok(move('e.date===date&&e.bouts.length===1&&!target.bouts.length'));
move("evaluateFightOffer=()=>({status:'Accepted'});rescheduleBout(e,b,e.injuryWithdrawals[0])");
assert.ok(move('e.date===date&&!e.bouts.length&&target.bouts.length===1&&e.injuryWithdrawals[0].resolved'));

// A cleared and weighed reserve can step in after weigh-in or on fight day.
for(const after of [true,false]){
 const check=boot(savedCamp).run;
 check(`
 const e=eventSelected(),b=e.bouts[0],r=b.backup;
 state.date=addDays(e.date,-1);processFightWeek(e);
 if(!${after})state.date=e.date;
 incidentRandom=()=>0;
 withdrawalTick(${after});withdrawalTick(${after});
 `);
 assert.ok(check("e.injuryWithdrawals.length===1&&e.injuryWithdrawals[0].afterWeigh&&r.status==='Activated'&&b.titleType==='interim'"));
}
// Neutral 12-fight baseline. Integrate the roll threshold at each opportunity.
const balance=boot().run(`(()=>{
 const factors=Array(11).fill(1),clear=[1,1,1,1,1];
 for(let d=63;d>=0;d--)for(const post of d===1?[false,true]:[false]){
  let lo=0,hi=1;
  for(let i=0;i<45;i++){
   const mid=(lo+hi)/2;
   if(withdrawalRoll(d,mid,factors,post)<0)hi=mid;else lo=mid;
  }
  const survival=(1-lo*(post||!d?1:.55))**24;
  [true,d<=7,d<=2,post||!d,!d].forEach((include,i)=>{if(include)clear[i]*=survival});
 }
 return clear.map(n=>1-n);
})()`);
[[.54,.56],[.1,.12],[.03,.05],[.01,.02],[.005,.01]].forEach(([min,max],i)=>assert.ok(balance[i]>=min&&balance[i]<=max));

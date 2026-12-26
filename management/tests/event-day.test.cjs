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
const ratingsTest=boot();
ratingsTest.run("state=initial('UFC');migrate();save()");
assert.ok(ratingsTest.run(`(()=>{
 const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
 if(!eq(EVENT_PRESTIGE_WEIGHTS,{popularity:30,rankings:25,championship:25,promotion:10,milestone:5,venue:5}))return false;
 if(!eq(EVENT_HYPE_WEIGHTS,{popularity:25,rankings:15,rivalry:15,social:15,championship:15,style:5,milestone:4,promotion:3,venue:3}))return false;
 const [a,b,c,d]=state.fighters.filter(f=>f.promotion===state.player&&f.status==='Professional');
 state.events=Array.from({length:49},(_,i)=>({id:'prior-'+i,promotion:'UFC',date:addDays(state.date,-7*(49-i)),done:true,bouts:[]}));
 state.events.push({id:'other',promotion:'PFL',date:state.date,done:true,bouts:[]});
 const e=eventNormalize({id:'test-rating',promotion:'UFC',date:state.date,bouts:[{aid:a.id,bid:b.id,slot:'Main Event',title:true},{aid:c.id,bid:d.id,slot:'Early Prelims'}]});
 state.events.push(e);
 const r=eventRatings(e),ctx=eventRatingContext(e),f=eventBoutFactors(e,e.bouts[0],ctx),g=eventBoutFactors(e,e.bouts[1],ctx);
 if(r.number!==50||r.milestone.score!==85||eventMilestone(100).score!==100||eventMilestone(51).score!==0)return false;
 const expected=Object.fromEntries(Object.keys(f).map(k=>[k,(3*f[k]+.35*g[k])/3.35]));
 if(r.hype!==eventRatingWeighted(expected,EVENT_HYPE_WEIGHTS)||r.eventPrestige!==eventRatingWeighted(expected,EVENT_PRESTIGE_WEIGHTS))return false;
 if(eventBoutHype(e.bouts[0],e)!==eventRatingWeighted(f,EVENT_HYPE_WEIGHTS))return false;
 const original=eventRatings(e);e.marketing+=500000;e.hype+=50;
 if(eventRatings(e).hype!==original.hype)return false;
 const topicBefore=s2Hype(a,b);eventPublicity(e,'press conference','test-media');
 if(s2Hype(a,b)<=topicBefore)return false;

 // Social discussion/rivalry drive hype independently of prestige.
 const topic=s2Topic(s2Pair(a,b),'Test',[a.id,b.id],'UFC');topic.hype=100;increaseRivalry(a,b,100,'Test');
 const heated=eventRatings(e);
 if(heated.hype<=original.hype||heated.eventPrestige!==original.eventPrestige)return false;
 const before=eventVenueFactors(e).score;
 e.venueId='london-stadium';refreshEventPrices(e);
 if(e.capacity!==80000||eventVenueFactors(e).score<before)return false;
 e.started=true;e.nextFightIndex=1;eventDayStartSnapshot(e);
 const locked=eventRatings(e);a.popularity=0;topic.hype=0;
 if(eventRatings(e).hype!==locked.hype||eventRatings(e).eventPrestige!==locked.eventPrestige||e.eventSequence!==50)return false;
 return eventRatings({id:'legacy',done:true,date:state.date,bouts:[]}).eventPrestige===null;
})()`));

let {run,storage}=boot();
run("state=initial('UFC');migrate();save()");
run(`(()=>{
 const roster=state.fighters.filter(f=>f.promotion===state.player&&f.status==='Professional');
 const [a,b,c,d]=roster.filter(f=>f.division==='Lightweight'&&f.gender==='Male'&&!holderLabel(f));
 state.events=[eventNormalize({id:'day-test',name:'Event Day Test',date:state.date,done:false,bouts:[{aid:a.id,bid:b.id,slot:'Main Event',rounds:5},{aid:c.id,bid:d.id,slot:'Main Card',rounds:3}]})];
 state.selectedEventId='day-test';state.eventScreen='edit';tab='Events';
 // Make B a champion so the booked order must reverse without swapping IDs.
 state.championships[championshipKey(b.promotion,b.gender||'Male',b.division)]={promotion:b.promotion,gender:b.gender||'Male',division:b.division,championId:b.id};
 // If A is a champion in another division, remove that title for this fixture.
 for(const t of Object.values(state.championships)){if(t.championId===a.id)t.championId=null;if(t.interimChampionId===a.id)t.interimChampionId=null}
 const booked=events(),bout=eventSelected().bouts[0];
 if(eventFightCorners(bout)[0]!==b.id||bout.aid!==a.id||bout.bid!==b.id||!booked.includes('title="Red corner">'+esc(b.name)))throw Error('booking red corner not assigned to champion');
 // Existing small cards already underway remain playable after the ticketing upgrade.
 const legacyEvent=state.events[0];
 Object.assign(legacyEvent,{started:true,nextFightIndex:1,results:[],pursesPaid:0,finishers:[],bestFightScore:-1});
 eventDayStartSnapshot(legacyEvent);legacyEvent.reviewPreHype=legacyEvent.eventDaySnapshot.hype;save();render();
})()`);
const rootHTML=()=>run("$('root').innerHTML.split('</style>').pop()");
let html=rootHTML();
assert.ok(html.includes('Event in progress'));
assert.ok(html.includes('Event prestige')&&html.includes('Event #1'));
const eventPrestige=run('eventSelected().eventDaySnapshot.eventPrestige');
assert.ok(Number.isFinite(eventPrestige));

assert.ok(html.includes('Crowd atmosphere')&&html.includes('Fight centre')&&html.includes('Award watch'));
assert.ok(html.includes('aria-expanded="false"')&&html.includes('ed-group-heading')&&html.includes('Hype '));
assert.ok(run(`(()=>{
 const e=eventSelected(),b=e.bouts[0],h=b.eventDayHype;
 if(!Number.isFinite(h)||!Number.isFinite(eventCrowd(e).initial)||eventCrowd(e).timeline.length!==0)return false;
 eventDaySelect(e,0);let html=eventDayCard(e);
 if(!html.includes('data-ed-bout="0" aria-expanded="true"')||!html.includes('Training sessions (14d)'))return false;
 eventDaySelect(e,0);html=eventDayCard(e);
 if(!html.includes('data-ed-bout="0" aria-expanded="false"'))return false;
 eventDaySelect(e,1);e.eventDayExpanded=null;return true;
})()`));
assert.ok(run(`(()=>{
 const parts=Object.fromEntries(['threats','pace','drama','competition'].map(k=>[k,95]));
 const hot={aid:1,bid:2,review:{score:95,expectation:65,parts,winnerId:1}};
 const cold={aid:1,bid:2,review:{score:15,expectation:65,parts:{threats:5,pace:10,drama:5,competition:20},winnerId:2}};
 const high=eventCrowdShift(65,hot),low=eventCrowdShift(65,cold);
 return high>65&&low<65&&high<=75&&low>=55&&eventCrowdShift(99,hot)<=100&&eventCrowdShift(1,cold)>=0;
})()`));

assert.ok(html.includes('aria-label="Event metrics"')&&html.includes('Attendance')&&html.includes('Capacity:')&&html.includes('Event hype'));
assert.ok(run(`(()=>{
 const e=eventSelected(),h=eventDayMetricsHTML(e),p=e.eventDaySnapshot;
 if(!h.includes(p.attendance.toLocaleString())||!h.includes(hypeMeter(p.hype,e))||!h.includes('0 / 2'))return false;
 const legacy={...e};delete legacy.eventDaySnapshot;
 const estimated=eventDayMetricsHTML(legacy);
 return estimated.includes('(estimated)')&&Number.isFinite(legacy.eventDayMetricEstimate.attendance)&&!legacy.eventDaySnapshot;
})()`));

assert.ok(html.includes('RED CORNER')&&html.includes('BLUE CORNER'));
assert.ok(html.indexOf('Main Event')<html.indexOf('Main Card'));
assert.ok(html.indexOf('ed-corner red')<html.indexOf('ed-corner blue'));
assert.ok(html.includes('ed-next')&&html.includes('Tale of the Tape'));
assert.ok(!html.includes('Financial results')&&!html.includes('Ticket revenue'));
assert.equal(run('eventSelected().nextFightIndex'),1);
assert.equal(run('eventSelected().eventDaySelected'),1);
assert.ok(run(`(()=>{
 const b=eventSelected().bouts[0],red=b.bid,a=b.aid;
 const card=eventDayCard(eventSelected()).split('data-ed-bout="0"')[1].split('data-ed-bout="1"')[0];
 const redPart=card.split('ed-corner red')[1].split('ed-corner blue')[0];
 const bluePart=card.split('ed-corner blue')[1];
 if(!redPart.includes(esc(eventDayFighter(red).name))||!bluePart.includes(esc(eventDayFighter(a).name)))return false;
 const tale=eventDayTale(b),redTale=tale.split('ed-tale-fighter red')[1].split('ed-tale-fighter blue')[0];
 if(!redTale.includes(esc(eventDayFighter(red).name)))return false;
 const cases=[['#10','#2',red],['#2','#10',a],['Not Ranked','#15',red],['Not Ranked','Not Ranked',a],['#3','#3',a],['#1','Champion',red],['Interim champion','Champion',red]];
 for(const [rankA,rankB,expected] of cases){
  const test={aid:a,bid:red,eventDayCorners:{[a]:{rank:rankA},[red]:{rank:rankB}}};
  if(eventFightCorners(test)[0]!==expected)return false;
 }
 // Fixed corner persists independently of later changes in rankings.
 if(eventFightCorners({...b,eventDayCorners:{[a]:{rank:'Champion'},[red]:{rank:'Not Ranked'}}})[0]!==red)return false;
 const stat=(landed)=>({landed,attempted:99,sig:0,sigAttempt:0,kd:0,td:0,tdAttempt:0,sub:0,control:0});
 const result=eventDayStats({...b,review:{method:'Unanimous Decision'},scorecards:[{a:28,b:30}],fightStatistics:{overall:{[a]:stat(11),[red]:stat(22)}}});
 return result.includes('<strong>22/99</strong><span>Total strikes</span><strong>11/99</strong>')&&result.includes('<strong>30</strong><span>Judge 1</span><strong>28</strong>');
})()`));
const lockedRed=run('eventSelected().bouts[0].cornerRedId');
const revenue=run('eventSelected().eventDaySnapshot.revenue');
run("$('ed-run').onclick=function(){runEvent('instant')}; $('ed-run').onclick()");
html=rootHTML();
assert.ok(html.includes('Post-Fight Review')&&html.includes('Overall fight rating'));
assert.ok(html.includes('Fight statistics'));
assert.equal(run('eventSelected().nextFightIndex'),0);
assert.ok(run("eventDayMetricsHTML(eventSelected()).includes('1 / 2')"));

assert.ok(run('eventSelected().bouts[1].review&&!eventSelected().bouts[0].review'));
assert.ok(run(`(()=>{
 const e=eventSelected(),c=eventCrowd(e);if(c.timeline.length!==1||c.timeline[0].bout!==e.bouts[1])return false;
 eventDaySelect(e,1);const html=eventDayCard(e);return html.includes('data-ed-bout="1" aria-expanded="true"')&&html.includes('Fight statistics')&&html.includes('Fight review');
})()`));
const beforeResume=run('eventCrowd(eventSelected()).current');

run("$('ed-exit').onclick()");
assert.equal(run("state.eventScreen"),'list');
let reopened=boot(storage.get('mma_gm_management_v01'));
run=reopened.run;storage=reopened.storage;
run("tab='Events';state.selectedEventId='day-test';state.eventScreen='edit';render()");
assert.ok(rootHTML().includes('Post-Fight Review'));
assert.equal(run('eventSelected().bouts[0].cornerRedId'),lockedRed);
assert.equal(run('eventSelected().eventDaySnapshot.eventPrestige'),eventPrestige);
assert.equal(run('eventCrowd(eventSelected()).current'),beforeResume);

run("$('ed-next').onclick()");
assert.equal(run('eventSelected().eventDaySelected'),0);
assert.ok(rootHTML().includes('Tale of the Tape'));
// Campaign cost has already been paid; event settlement must not debit it a second time.
run("eventSelected().extraMarketing=25000;state.cash-=25000");
const cashBeforeSettlement=run('state.cash');
run("$('ed-remaining').onclick()");
assert.equal(run('state.cash'),cashBeforeSettlement+run('eventSelected().actualProfit')+25000);

html=rootHTML();
assert.ok(html.includes('Post-Event Review')&&html.includes('Financial results'));
assert.ok(html.includes('Net profit / loss')&&html.includes('Fight of the Night'));
for(const label of ['Overall event rating','Fight ratings','Standout performances','Fighter popularity changes','Fanbase change','Media &amp; fan reaction','Crowd reaction by fight'])assert.ok(html.includes(label),label);
assert.ok(run(`(()=>{
 const e=eventSelected(),r=eventRating(e),c=eventCrowd(e);
 const expected=Math.round((e.bouts[0].review.score*1.35+e.bouts[1].review.score)/2.35);
 return r.score===expected&&r.count===2&&c.timeline.length===2&&c.timeline[0].bout===e.bouts[1]&&c.timeline[1].bout===e.bouts[0]&&Number.isFinite(e.eventDayFansAfter)&&e.eventDayPublicReactions.length>0;
})()`));

assert.equal(run('eventSelected().eventDayFinancials.revenue'),revenue);
assert.equal(run('eventSelected().eventDayFinancials.eventPrestige'),eventPrestige);
assert.ok(run('(()=>{const e=eventSelected(),f=e.eventDayFinancials;return Math.abs(f.revenue-f.totalCosts-e.actualProfit)<.001&&Math.abs(f.ticketRevenue+f.broadcastRevenue+f.sponsorship-f.revenue)<.001})()'));
assert.equal(run('eventSelected().bouts.filter(b=>b.review).length'),2);
// Internal development data remains available, but public results and profiles do not reveal it.
assert.ok(run('eventSelected().bouts.every(b=>Number.isFinite(b.damage)&&Object.keys(b.potentialChanges).length===2&&!/; damage|; potential/i.test(b.result))'));
assert.ok(run(`(()=>{
 const e=eventSelected(),b=e.bouts[0],previousResult=b.result,previousReview=b.review;
 const legacy='Winner defeats Loser by Unanimous Decision (round 3, 30-27; damage 46.066029133534904/100; potential +1 / -3)';
 const clean='Winner defeats Loser by Unanimous Decision (round 3, 30-27)';
 if(publicFightResult(legacy)!==clean)return false;
 b.result=legacy;delete b.review;e.eventDaySelected=0;e.eventDayPane='card';
 const html=eventDayHTML(e).split('</style>').pop(),booking=events();
 const fighter=eventDayFighter(b.aid),bio=fighterBioHTML(fighter.id),career=rosterBioTabContent(fighter,'career');
 b.result=previousResult;b.review=previousReview;
 return html.includes(clean)&&!html.includes('46.066029')&&!booking.includes('46.066029')&&!bio.includes('Last potential change')&&!bio.includes('Career damage')&&!career.includes('Career damage');
})()`));

run("eventSelected().eventDayPane='social';render()");
assert.ok(rootHTML().includes('Event social feed'));
assert.ok(rootHTML().includes('defeats'));
run("delete eventSelected().eventDayFinancials;delete eventSelected().eventDayPane;render()");
assert.ok(rootHTML().includes('Detailed financial records were not saved'));
console.log('PASS: event start, corner order, sequential progress, recap, save and resume, instant completion, event social and financial reconciliation');

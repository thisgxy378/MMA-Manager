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
const team=state.fighters.filter(f=>f.promotion===state.player&&f.status==='Professional');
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

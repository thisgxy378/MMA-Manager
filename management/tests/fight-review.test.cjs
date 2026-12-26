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
let {run,storage}=boot();
run("state=initial('UFC');migrate();save()");
const sample=run(`(()=>{
 const roster=state.fighters.filter(f=>f.promotion===state.player&&f.status==='Professional'),scores=[],individual=[],methods={};
 for(let i=0;i<160;i++){
  const a=roster[i%roster.length],b=roster.find(f=>f.id!==a.id&&f.gender===a.gender&&f.division===a.division)||roster[(i+1)%roster.length];
  const fight=simulateFightRounds(a,b,i%3===0?5:3),r=reviewTelemetry(fight,[a.id,b.id]);
  scores.push(r.score);individual.push(...Object.values(r.individual).map(x=>x.score));
  (methods[fight.method]??=[]).push(r.score);
 }
 return {min:Math.min(...scores),max:Math.max(...scores),mean:scores.reduce((a,b)=>a+b)/scores.length,stars:Array.from({length:10},(_,i)=>scores.filter(s=>reviewStars(s)===(i+1)/2).length),individual:[Math.min(...individual),Math.max(...individual)],methods:Object.fromEntries(Object.entries(methods).map(([k,v])=>[k,[v.length,Math.round(v.reduce((a,b)=>a+b)/v.length)]]))};
})()`);
console.log('160 fight calibration:',sample);
assert(sample.max>sample.min&&sample.min>=0&&sample.max<=100);
assert.equal(run('Object.values(REVIEW_WEIGHTS).reduce((a,b)=>a+b,0)'),100);
assert.equal(run('reviewFatigueMultiplier(0)'),1);
assert.equal(run('reviewFatigueMultiplier(10)'),.2);
assert.ok(run(`(()=>{
 const slow={finishRound:3,actionEvents:[{round:1,clock:300,phase:'round',type:'start'},{round:3,clock:0,phase:'round',type:'end'}]};
 const quick={finishRound:1,actionEvents:[{round:1,clock:285,actor:1,target:2,phase:'striking',type:'cross',outcome:'landed',importance:.72},{round:1,clock:282,actor:1,target:2,phase:'striking',type:'knockdown',outcome:'success',importance:.98},{round:1,clock:280,actor:1,target:2,phase:'finish',type:'TKO',outcome:'stoppage',importance:1}]};
 const boring=reviewTelemetry(slow,[1,2]),exciting=reviewTelemetry(quick,[1,2]);
 return boring.score<30&&exciting.score>70&&exciting.individual[1].score>exciting.individual[2].score;
})()`));
assert.ok(run(`(()=>{
 const f=state.fighters.find(f=>f.promotion===state.player),old=f.popularity,oldDate=state.date;
 f.popularity=50;f.decisionFatigue=10;
 for(let i=0;i<10;i++){state.date=addDays(oldDate,7*i);reviewSocialGrowth({type:'Fighters',author:f.name,key:'test-'+i,likes:2000})}
 const ok=f.popularity>50&&f.decisionFatigue===10;
 f.popularity=old;state.date=oldDate;return ok;
})()`));
assert.ok(run('reviewFatigueStep(4,90,true,true)<reviewFatigueStep(4,25,true,true)'));
const results=run(`(()=>{
 const roster=state.fighters.filter(f=>f.promotion===state.player&&f.status==='Professional');
 const [a,b,c,d]=roster.filter(f=>f.division==='Lightweight'&&f.gender==='Male'&&!holderLabel(f));
 state.events=[eventNormalize({id:'review-test',name:'Test Event',date:state.date,done:false,bouts:[{aid:a.id,bid:b.id,slot:'Main Event',rounds:5},{aid:c.id,bid:d.id,slot:'Main Card',rounds:3}]})];
 state.selectedEventId='review-test';state.eventScreen='edit';tab='Events';
 // Existing small cards already underway remain playable after the ticketing upgrade.
 const legacyEvent=state.events[0];
 Object.assign(legacyEvent,{started:true,nextFightIndex:1,results:[],pursesPaid:0,finishers:[],bestFightScore:-1});
 eventDayStartSnapshot(legacyEvent);legacyEvent.reviewPreHype=legacyEvent.eventDaySnapshot.hype;save();render();runEvent('instant');
 const e=state.events[0],first=e.bouts[1],summary=events();
 const continued=!e.done&&first.review&&summary.includes('Post-Fight Review')&&summary.includes('Overall fight rating');
 const fight=simulateFightRounds(a,b,5);runEvent('commentary',fight);
 const r=e.bouts[0].review;
 const same=JSON.stringify(reviewTelemetry(fight,[a.id,b.id]).score)===JSON.stringify(r.score);
 const history=a.entertainmentHistory.length===1&&reviewHistoryHTML(a).includes('Career best');
 const previous=a.popularity,record=JSON.stringify(r);createFightReview(e,e.bouts[0],a,b,fight,reviewContext(e,e.bouts[0],a,b));
 return {continued:!!continued,done:e.done,reviewCount:e.bouts.filter(x=>x.review).length,same,history,unchanged:previous===a.popularity&&record===JSON.stringify(r),award:e.bestFightScore===Math.max(...e.bouts.map(x=>x.review.score)),hasReview:events().includes('Post-Fight Review'),score:r.score};
})()`);
console.log('Event integration:',results);
for(const key of ['continued','done','same','history','unchanged','award','hasReview'])assert.equal(results[key],true,key);
assert.equal(results.reviewCount,2);
const reopened=boot(storage.get('mma_gm_management_v01'));
assert.equal(reopened.run('state.events[0].bouts.filter(b=>b.review).length'),2);
assert.equal(reopened.run("state.events[0].bouts[0].review.score"),results.score);
console.log('PASS: telemetry, ratings, fatigue, two simulation modes, awards, persistence and post-fight UI HTML');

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
run("state=initial('UFC');migrate();save();tab='Gyms';render()");
assert.match(run('view()'),/Gym network/);
assert.match(run('view()'),/Brazilian Jiu-Jitsu/);
assert.equal(run('GYM_KEYS.length'),19);
assert.equal(run('gymOverall({ratings:Object.fromEntries(GYM_KEYS.map(k=>[k,5]))})'),5);
assert.equal(run('gymOverall({ratings:Object.fromEntries(GYM_KEYS.map(k=>[k,0]))})'),0);
const career=run("advance(7);({count:state.fighters.length,sessions:state.fighters.filter(f=>f.gymSessions?.length).length,secondary:state.fighters.filter(f=>f.secondaryGymIds?.length).length,date:state.date})");
console.log('Actual career tick:',career);
assert.ok(career.sessions>0&&career.secondary>0);
assert.ok(run('state.fighters.every(f=>f.secondaryGymIds.length<=2&&new Set(f.gymSessions.map(s=>s.date)).size===f.gymSessions.length)'));
assert.match(run("rosterFighterBioHTML(state.fighters.find(f=>f.promotion===state.player).id,'training')"),/Training &amp; gyms/);
const saved=storage.get('mma_gm_management_v01');
const reload=boot(saved);
assert.equal(reload.run('state.date'),career.date);
assert.ok(reload.run('state.fighters.some(f=>f.gymSessions.length>0)'));
const outcomes=run(`(()=>{
 const original=state;
 const result={};
 try{
  const f=JSON.parse(JSON.stringify(original.fighters.find(f=>f.name==='Dustin Poirier')||original.fighters[0]));
  Object.assign(f,{gymId:'att',gymLoyalty:85,gymSatisfaction:72,gymTenureWeeks:60,gymLastProgress:'2026-01-05',gymHistory:[],gymSessions:[],gymActivity:[],gymTransferReview:{},gymLastProcessedDate:null,secondaryGymIds:['fl-bjj','fl-box','rio-bjj','ckb'],temporaryGym:null,promotion:'UFC',status:'Professional',salary:400000,unavailableUntil:null,careerBreak:null,moraleRecoveryBreak:null,potentialHistory:[]});
  state={...original,fighters:[f],events:[],contracts:[],date:'2027-03-01',gymWorld:{},inbox:[],news:[]};
  const base=ensureFighterGym(f);result.secondary=f.secondaryGymIds.join(',');result.distance=gymDistance(base,gymById('fl-bjj'));result.overseas=gymDistance(base,gymById('rio-bjj'));
  gymReviewTransfer(f);result.stable=f.gymId==='att';
  f.potentialHistory=[{won:false}];state.date='2027-04-01';gymReviewTransfer(f);result.singleLoss=f.gymId==='att';
  f.gymLastProcessedDate=null;result.camp=gymStartCamp(f,base,{g:gymById('rio-bjj'),km:6500,k:'bjj'});
  let awaySessions=0,homeLeak=false,overlap=false;
  f.gymSessions=[];
  for(let i=0;i<30;i++){
   gymDailyTick();gymDailyTick();
   const today=f.gymSessions.filter(s=>s.date===state.date);
   if(today.length>1)overlap=true;
   if(i<25){awaySessions+=today.length;if(today.some(s=>['att','fl-bjj','fl-box'].includes(s.gymId)))homeLeak=true;}
   state.date=addDays(state.date,1);
  }
  result.noOverlap=!overlap;result.noHomeLeak=!homeLeak;result.awaySessions=awaySessions;
  result.returned=!f.temporaryGym&&f.gymId==='att';
  result.returnHistory=!!f.gymActivity.find(a=>a.type==='Returned from camp');
  state.gymWorld={att:{closed:true}};f.gymTransferReview={};gymReviewTransfer(f);result.forced=f.gymId!=='att'&&f.gymHistory.length===1;result.inbox=state.inbox.some(m=>m.subject.includes('changes primary gym'));result.publicReason=state.social?.posts?.some(p=>p.body?.includes('Gym closure'))||false;
  return result;
 }finally{state=original}
})()`);
console.log('Gym fixtures:',outcomes);
assert.equal(outcomes.secondary,'fl-bjj,fl-box');
assert.ok(outcomes.distance<25&&outcomes.overseas>150&&outcomes.awaySessions>0);
for(const k of ['stable','singleLoss','camp','noOverlap','noHomeLeak','returned','returnHistory','forced','inbox'])assert.equal(outcomes[k],true,k);
assert.equal(outcomes.publicReason,false);
console.log('PASS: ratings, UI HTML, migration, weekly calendar, save reload, local limits, camp isolation, rare transfers and privacy');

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
const game=boot(),run=game.run;
run(`
state=initial('UFC');migrate();save();
const rosterGroup=state.fighters.filter(x=>x.promotion===state.player&&!holderLabel(x)&&x.division==='Lightweight');
const [f,o,r]=rosterGroup;
const card=eventNormalize({id:'medical',name:'Medical',date:addDays(state.date,700),bouts:[],promotion:state.player});
const terms={event:card,date:card.date,slot:'Main Card',weightClass:f.division,purse:0};
const seed=Career.random('test');
`);
assert.ok(run(`state.fighters.every(x=>{
 const h=x.med.archive;
 if(x.realFighter)return !h;
 return h?.length===x.wins+x.losses+x.amateurWins+x.amateurLosses&&h.every((b,i)=>b.date<state.date&&b.age>=(b.amateur?16:18)&&b.entrant.id&&b.regionDamage&&(!i||b.date>h[i-1].suspension))
})`));
assert.ok(run("state.fighters.some(x=>x.med.archive&&Career.archiveHTML(x).includes('Generated career history'))"));
const before=game.storage.get('mma_gm_management_v01');
assert.ok(before.length<2000000);
const previous=JSON.parse(before);
for(const f of previous.fighters){delete f.med;delete f.generated}
previous.fighters[0].trainingInjury={severity:'Serious',since:previous.date,until:'2026-02-05'};
const legacy=boot(JSON.stringify(previous)).run;
assert.ok(legacy('state.fighters[0].med.archive.length&&Career.block(state.fighters[0],"2027-01-01")'));
assert.equal(legacy('state.fighters[0].wins'),previous.fighters[0].wins);
run(`
const initialCash=state.cash,chief=Career.diagnose(f,'ACL injury · Grade 3','left knee',state.date,'PPV',()=>.55);
const minor=Career.diagnose(f,'Facial cut · Grade 1','face',state.date,'PPV',()=>.55);
const bout={aid:o.id,bid:r.id,title:true,weightClass:f.division};
`);
assert.ok(run("chief.operation&&chief.until>minor.until&&chief.light<chief.contact&&chief.contact<chief.until&&initialCash===state.cash"));
assert.ok(run("!fighterAvailable(f,card)&&!backupEligible(card,bout,f)&&!eventMedicalReady(card,[{aid:o.id,bid:f.id}])"));
assert.equal(run('evaluateFightOffer(f,o,terms).status'),'Rejected');
assert.ok(run("!Career.training(f,state.date)&&Career.training(f,chief.light)===1&&Career.training(f,chief.contact)===2"));
assert.match(run("rosterFighterBioHTML(f.id,'injuries')"),/Ligament reconstruction/);
run("state.date=minor.until;Career.review(f,minor,state.date,seed);state.date=chief.until;Career.review(f,chief,state.date,()=>.999);save()");
assert.ok(run("minor.actual&&!chief.actual&&chief.failed===1&&chief.until>chief.original&&!!Career.block(f,card.date)"));
const restored=boot(game.storage.get('mma_gm_management_v01')).run;
assert.ok(restored("state.fighters.some(x=>x.med.records.some(y=>y.failed===1&&!y.actual))"));
run("state.date=chief.until;Career.review(f,chief,state.date,()=>0)");
assert.ok(run("chief.actual&&!Career.block(f,card.date)&&state.cash===initialCash"));
run(`
const second=Career.diagnose(o,'ACL injury · Grade 3','right knee',state.date,'Gym',()=>.012);
Career.review(o,second,second.revision,()=>.6);
const p=Career.profile(r),orig=Career.effective(r).chin;
p.regions.head=[0,25,25,0];p.regions.body=[0,25,25,0];p.last=state.date;
Career.heal(r,addDays(state.date,30));
`);
assert.ok(run("second.operations.length===2&&second.operation.outcome==='Successful'"));
assert.ok(run("p.regions.head[1]>p.regions.body[1]&&p.regions.head[2]===25&&Career.effective(r).chin<orig"));
assert.ok(run(`(()=>{
 const recent=state.date;
 f.med.faced={[r.id]:[[recent],[recent]]};
 const bonus=Career.familiarity(f,r);
 f.med.faced[r.id]=[[addDays(recent,-1900)]];
 return bonus===24&&Career.familiarity(f,r)===1;
})()`));
assert.ok(run(`(()=>{
 const t={...terms,date:addDays(state.date,14),purse:0};
 const a=Career.assessment(f,r,t),b=Career.assessment(f,r,{...t,title:true,slot:'Main Event'});
 return Number.isFinite(a.chance)&&a.chance<=.98&&b.mult===1.5&&b.chance>=a.chance&&a.chance===Career.assessment(f,r,t).chance
})()`));
console.log('PASS: medical restrictions, treatment, persistent recovery, archive, familiarity and offers');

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
const {run,ctx}=boot();
if(process.argv[2]){
 ctx.csv=fs.readFileSync(process.argv[2],'utf8');
 const rows=run("prepareRosterImport(csv,'Roster.csv')");
 console.log('Validated',rows.length);
 ctx.testRows=rows;
 run("state=initial('UFC');installStartingRoster(testRows);");
 const verify=()=>run('testRows.flatMap((row,i)=>{const f=state.fighters[i],s=row.masterSeed;return (s.rank&&fighterCardRanking(f)!=="#"+s.rank||s.title&&!holderLabel(f)||row.noContests!==undefined&&f.noContests!==row.noContests)?[[row.name,s,fighterCardRanking(f)]]:[]})');
 assert.equal(verify().length,0);
 run('save();state=JSON.parse(localStorage.getItem("mma_gm_management_v01"));migrate()');
 assert.equal(run("crPrepare(csv,'Roster.csv').counts.newFighters"),0);
 assert.equal(verify().length,0);
}
const sample=boot(),test=sample.run;
sample.ctx.csv=`fighter_name,gender,promotion,weight_class,date_of_birth,no_contests,nickname,gym_or_team,championship_status,divisional_rank
Alice,Female,RIZIN,Women's Super Atomweight,2001-01-06,2,Ace,City Kickboxing,Champion,
Bea,Female,RIZIN,Women's Super Atomweight,1991-07-02,0,B,Independent,,2
Cara,Female,RIZIN,Women's Super Atomweight,,0,,,,1
David,Male,ONE,Strawweight,1998-05-20,0,,,Interim champion,
David,Male,RIZIN,Megaton,1999-01-01,0,,,,`;
test("const input=prepareRosterImport(csv,'Roster.csv');state=initial('RIZIN');installStartingRoster(input);const [a,b,c,d]=state.fighters;");
assert.equal(test("a.age"),24);
assert.equal(test("a.gymId"),'ckb');
assert.equal(test("holderLabel(a)"),'Champion');
assert.equal(test("holderLabel(d)"),'Interim champion');
assert.equal(test("fighterCardRanking(b)"),'#2');
assert.match(test("rosterBioTabContent(a,'information')"),/Ace/);
assert.equal(test("crMasterData(a,crMasterSchema()).noContests"),2);
test("advance(1)");
assert.equal(test("a.age"),25);
test("const update=crPrepare('fighterId,name,noContests,nickname,championshipStatus\\n2,Bea,3,BB,Champion','edits.csv');crApplyMaster(update)");
assert.equal(test("b.nickname"),'BB');
assert.equal(test("b.noContests"),0);
assert.equal(test("holderLabel(a)"),'Champion');
test("crMasterUpdateRecords=true;crUpdateStandings=true;crApplyMaster(update)");
assert.equal(test("b.noContests"),3);
assert.equal(test("holderLabel(b)"),'Champion');
assert.equal(test("holderLabel(a)"),'');
assert.throws(()=>test("crParseMaster([{name:'Alice',dateOfBirth:'2002-02-29',gender:'Female'}])"),/dateOfBirth|birthday/);
assert.throws(()=>test("crParseMaster([{name:'Bea',fighterId:2,divisionalRank:16}])"),/15/);
assert.throws(()=>test("crParseMaster([{name:'Bea',fighterId:2,divisionalRank:1},{name:'Alice',fighterId:1,divisionalRank:1}])"),/Duplicate/);
assert.throws(()=>test("crParseMaster([{name:'David',gender:'Male'}])"),/multiple fighters/);
test("crDownload=(name,content)=>{globalThis.exported=content};crMasterExport(false)");
assert.equal(test("crPrepare(exported,'export.csv').total"),5);
console.log('Roster import checks passed');

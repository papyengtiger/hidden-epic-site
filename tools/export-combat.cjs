// Build-time extractor only. The website does not need TypeScript or any library.
// Usage: node tools/export-combat.cjs <game-root>
// Or: node tools/export-combat.cjs <move.ts> <ability.ts> [game-root]
// Uses the game's already installed TypeScript, parses AST, and never executes game code.
const fs=require('node:fs'),path=require('node:path');
const first=process.argv[2],second=process.argv[3];
if(!first){console.error('Usage: node tools/export-combat.cjs <game-root> OR <move.ts> <ability.ts> [game-root]');process.exit(1);}
const root=second?(process.argv[4]||path.dirname(path.resolve(first))):first;
const resolveTs=()=>process.env.HE_TYPESCRIPT_PATH||require.resolve('typescript',{paths:[root,process.cwd(),__dirname]});
const ts=require(resolveTs());
const moveFile=second?first:path.join(root,'src','data','moves','move.ts');
const abilityFile=second||path.join(root,'src','data','abilities','ability.ts');
const excluded=(process.env.HE_PRIVATE_EXCLUDES?fs.readFileSync(process.env.HE_PRIVATE_EXCLUDES,'utf8').replace(/^\uFEFF/,'').split(/\r?\n/).map(s=>s.trim().toLowerCase()).filter(Boolean):[]);
const safe=text=>!excluded.some(s=>text.toLowerCase().includes(s));
function entries(file,fn,arr){
 const source=ts.createSourceFile(file,fs.readFileSync(file,'utf8'),ts.ScriptTarget.Latest,true);
 if(source.parseDiagnostics.length)throw new Error('TypeScript parse errors in '+path.basename(file));
 const root=source.statements.find(n=>ts.isFunctionDeclaration(n)&&n.name?.text===fn);
 if(!root)throw new Error(fn+' not found');
 const pushes=[];
 const visit=n=>{if(ts.isCallExpression(n)&&ts.isPropertyAccessExpression(n.expression)&&n.expression.expression.getText(source)===arr&&n.expression.name.text==='push')pushes.push(n);ts.forEachChild(n,visit)};
 visit(root);
 if(!pushes.length)throw new Error(arr+'.push not found');
 const items=[],excludedIds=[];
 for(const call of pushes)for(const raw of call.arguments){
   let node=raw,chain=[];
   while(ts.isCallExpression(node)&&ts.isPropertyAccessExpression(node.expression)){
     chain.unshift({method:node.expression.name.text,args:node.arguments.map(x=>x.getText(source))});
     node=node.expression.expression;
   }
   if(!ts.isNewExpression(node))throw new Error('Unsupported '+fn+' entry');
   const cls=node.expression.getText(source),a=(node.arguments||[]).map(x=>x.getText(source));
   const id=a[0]?.match(/^(?:MoveId|AbilityId)\.([A-Z0-9_]+)$/)?.[1];
   if(!id)throw new Error('Unrecognized constructor ID');
   if(id==='NONE')continue;
   if(!safe(raw.getText(source))){excludedIds.push(id);continue;}
   items.push({cls,id,a,chain});
 }
 if(new Set(items.map(x=>x.id)).size!==items.length)throw new Error('Duplicate constructor IDs');
 return {items,excludedIds};
}
const enumValue=(s,p)=>s?.match(new RegExp('^'+p+'\\.([A-Z0-9_]+)$'))?.[1]||null;
const num=s=>/^[-+]?\d+(?:\.\d+)?$/.test(s??'')?Number(s):null;
const camel=s=>s.toLowerCase().replace(/_([a-z0-9])/g,(_,c)=>c.toUpperCase());
const has=(x,m)=>x.chain.some(c=>c.method===m);
const getLast=(x,m)=>x.chain.filter(c=>c.method===m).at(-1);
const implementation=x=>has(x,'unimplemented')?'unimplemented':has(x,'partial')?'partial':'unmarked';
const moveSource=entries(moveFile,'initMoves','allMoves');
const abilitySource=entries(abilityFile,'initAbilities','allAbilities');
const allowedFlags=['punchingMove','kickMove','bitingMove','slicingMove','soundBased','windMove','pulseMove','ballBombMove','danceMove','powderMove','recklessMove','risingMove','lightMove','beamMove','wingMove','triageMove','ignoresProtect','ignoresSubstitute','ignoresAbilities','reflectable'];
function moveMeta(x){
 const attack=['AttackMove','ChargingAttackMove'].includes(x.cls);
 if(!attack&&!['StatusMove','SelfStatusMove','ChargingSelfStatusMove'].includes(x.cls))throw new Error('Unrecognized move constructor class: '+x.cls);
 const [power,accuracy,pp,chance,priority,generation]=attack?x.a.slice(3).map(num):[-1,...x.a.slice(2).map(num)];
 const category=attack?enumValue(x.a[2],'MoveCategory'):'STATUS',type=enumValue(x.a[1],'PokemonType');
 if(!type||!category||[power,accuracy,pp,chance,priority,generation].some(x=>x===null||x===undefined))throw new Error('Unexpected move argument type; check source syntax');
 const tg=getLast(x,'target');
 const target=tg?enumValue(tg.args[0],'MoveTarget'):(x.cls.includes('SelfStatus')?'USER':'NEAR_OTHER');
 const ct=getLast(x,'makesContact');
 const contact=ct?(ct.args.length===0||ct.args[0]==='true'?true:ct.args[0]==='false'?false:null):category==='PHYSICAL';
 const flags=allowedFlags.filter(m=>{const c=getLast(x,m);return c&&(!c.args.length||c.args[0]==='true');});
 return {id:x.id,key:camel(x.id),type,category,power,accuracy,pp,chance,priority,generation,target,contact,charging:x.cls.startsWith('Charging'),flags,implementation:implementation(x)};
}
function abilityMeta(x){
 if(x.cls!=='Ability')throw new Error('Unsupported ability constructor');
 const gen=num(x.a[1]),priority=x.a.length>2?num(x.a[2]):0;
 if(gen===null||priority===null)throw new Error('Unexpected ability argument type');
 return {id:x.id,key:camel(x.id),generation:gen,postSummonPriority:priority,bypassFaint:has(x,'bypassFaint'),ignorable:has(x,'ignorable'),suppressable:!has(x,'unsuppressable'),copiable:!has(x,'uncopiable'),replaceable:!has(x,'unreplaceable'),implementation:implementation(x)};
}
const moves=moveSource.items.map(moveMeta),abilities=abilitySource.items.map(abilityMeta);
fs.writeFileSync(path.join(__dirname,'..','assets','combat-data.js'),'window.HE_COMBAT = '+JSON.stringify({moves,abilities})+';\n','utf8');
// Never publish the private exclusion list or excluded IDs to the generated asset.
console.log(JSON.stringify({moves:moves.length,abilities:abilities.length,excludedMoves:moveSource.excludedIds.length,excludedAbilities:abilitySource.excludedIds.length}));

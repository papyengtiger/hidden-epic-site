'use strict';
// Merge current static source extracts with existing public wiki detail; never load game code.
const fs=require('node:fs'),path=require('node:path');
const game=path.resolve(process.argv[2]||'.'),site=path.resolve(__dirname,'..'),assets=path.join(site,'assets');
const previous=process.argv[3]?path.resolve(process.argv[3]):assets;
const ts=require(process.env.HE_TYPESCRIPT_PATH||require.resolve('typescript',{paths:[game,site,__dirname]}));
const terms=process.env.HE_PRIVATE_EXCLUDES?fs.readFileSync(process.env.HE_PRIVATE_EXCLUDES,'utf8').replace(/^\uFEFF/,'').split(/\r?\n/).map(s=>s.trim().toLowerCase()).filter(Boolean):[];
const safe=v=>!terms.some(s=>JSON.stringify(v).toLowerCase().includes(s));
const read=(dir,file,key)=>{const s=fs.readFileSync(path.join(dir,file+'.js'),'utf8').trim(),p='window.'+key+' = ';if(!s.startsWith(p)||!s.endsWith(';'))throw Error('Invalid '+file);return JSON.parse(s.slice(p.length,-1));};
const write=(file,key,data)=>{if(!safe(data))throw Error('Private terms in '+file);fs.writeFileSync(path.join(assets,file+'.js'),'window.'+key+' = '+JSON.stringify(data)+';\n','utf8');};
const parse=f=>{const p=path.join(game,f),s=ts.createSourceFile(p,fs.readFileSync(p,'utf8'),ts.ScriptTarget.Latest,true);if(s.parseDiagnostics.length)throw Error('Invalid source '+f);return s;};
const list=(src,pred)=>{const a=[];(function walk(n){if(pred(n))a.push(n);ts.forEachChild(n,walk);})(src);return a;};
const member=(n,owner)=>n&&ts.isPropertyAccessExpression(n)&&n.expression.getText()===owner?n.name.text:null;
const str=n=>n&&ts.isStringLiteralLike(n)?n.text:null;
const num=n=>n&&ts.isNumericLiteral(n)?Number(n.text):null;
const l=read(assets,'locale-data','HE_LOCALE'),old=read(previous,'locale-data','HE_LOCALE'),combat=read(assets,'combat-data','HE_COMBAT'),ref=read(assets,'reference-data','HE_REFERENCE');
const mystery=read(previous,'mystery-data','HE_MYSTERY');
const oldItems=new Map(old.items.map(x=>[x.id,x]));
let recovered=0;
for(const row of l.items){
 const prior=oldItems.get(row.id);if(!prior||!safe(prior))continue;
 if(!row.desc&&prior.desc){row.desc=prior.desc;recovered++;}
 if(Array.isArray(prior.itemTargets))row.itemTargets=prior.itemTargets.filter(safe);
 if(prior.key&&!row.key)row.key=prior.key;
}
// The current runtime keeps paid disguises over ordinary waves; don't retain outdated locale text.
const battleEnd=fs.readFileSync(path.join(game,'src/phases/battle-end-phase.ts'),'utf8'),pokemon=fs.readFileSync(path.join(game,'src/field/pokemon.ts'),'utf8');
if(battleEnd.includes('pokemon.hasTacticalIllusion() && (pokemon.isFainted() || !pokemon.isOnField())')&&pokemon.includes('preservedTacticalIllusionBattle')&&pokemon.includes('this.breakTacticalIllusion();')){
 const row=l.items.find(x=>x.id==='ILLUSION_AMULET');
 if(row)row.desc='배틀에 등장할 때 다른 포켓몬의 모습으로 둔갑하며 성공 시 1개 소모된다. 생존한 채 계속 출전하면 웨이브·바이옴이 바뀌어도 유지된다. 상대 공격 기술로 직접 피해를 받거나 실제 교체·기절하면 해제된다. 최대 3개.';
}
// Missing move localization: show actual ID and only the effects verified in the current definition.
const moveSrc=parse('src/data/moves/move.ts');
const moveNodes=new Map(list(moveSrc,n=>ts.isNewExpression(n)&&member(n.arguments?.[0],'MoveId')).map(n=>[member(n.arguments[0],'MoveId'),n]));
const byId=new Set(l.moves.map(r=>r.id)),byKey=new Set(l.moves.filter(r=>r.key).map(r=>r.key));
let addedMoves=0;
for(const m of combat.moves){
 if(byId.has(m.id)||byKey.has(m.key)||byId.has(m.key)||!safe(m))continue;
 let node=moveNodes.get(m.id),desc='';
 let call=node;
 while(call?.parent&&ts.isPropertyAccessExpression(call.parent)&&call.parent.expression===call&&call.parent.parent&&ts.isCallExpression(call.parent.parent)&&call.parent.parent.expression===call.parent){
   const outer=call.parent.parent;
   if(call.parent.name.text==='attr'&&outer.arguments[0]?.getText()==='ForceSwitchOutAttr'&&outer.arguments[1]?.kind===ts.SyntaxKind.TrueKeyword)desc='상대를 공격한 뒤 자신을 파티의 다른 포켓몬으로 교체한다. 교체할 수 있는 아군이 필요하다.';
   call=outer;
 }
 const name=m.id==='HIT_AND_RUN'&&desc?'치고빠지기':null;
 const row={id:m.id,key:m.key,name,desc,referenced:false};
 if(safe(row)){l.moves.push(row);byId.add(m.id);byKey.add(m.key);addedMoves++;}
}
// ID-based tactical item limits: derive only from the current literal branching rules.
const mod=parse('src/modifier/modifier.ts'),defs=parse('src/modifier/modifier-type.ts');
const capFn=list(mod,n=>ts.isFunctionDeclaration(n)&&n.name?.text==='getTacticalItemMaxStackCount')[0];
const capMap=new Map();let fallback=null;
if(capFn?.body){
 for(const st of capFn.body.statements){
   if(ts.isIfStatement(st)&&ts.isReturnStatement(st.thenStatement)&&num(st.thenStatement.expression)!==null){
     const keys=[...st.expression.getText().matchAll(/key\s*===\s*"([A-Z0-9_]+)"/g)].map(m=>m[1]);
     for(const key of keys)capMap.set(key,num(st.thenStatement.expression));
   }else if(ts.isReturnStatement(st)&&st.expression&&ts.isConditionalExpression(st.expression)){
     const exp=st.expression;
     if(num(exp.whenTrue)!==null&&num(exp.whenFalse)!==null&&ts.isCallExpression(exp.condition)&&ts.isPropertyAccessExpression(exp.condition.expression)&&exp.condition.expression.name.text==='includes'&&ts.isArrayLiteralExpression(exp.condition.expression.expression)){
       for(const e of exp.condition.expression.expression.elements)if(str(e))capMap.set(str(e),num(exp.whenTrue));
       fallback=num(exp.whenFalse);
     }
   }
 }
}
const publicItems=new Set(l.items.map(r=>r.id));
let tacticalCaps=0;
if(fallback!==null){
 const factory=list(defs,n=>ts.isVariableDeclaration(n)&&n.name.getText()==='modifierTypeInitObj')[0]?.initializer;
 const obj=factory&&ts.isCallExpression(factory)&&factory.arguments[0];
 if(obj&&ts.isObjectLiteralExpression(obj)){
  for(const p of obj.properties){
   if(!ts.isPropertyAssignment(p))continue;
   const id=p.name.getText().replace(/^["']|["']$/g,'');
   if(!publicItems.has(id)||!safe(id)||!list(p,n=>ts.isNewExpression(n)&&n.expression.getText()==='TacticalHeldItemModifier').length)continue;
   ref.items[id]={...ref.items[id],cap:capMap.get(id)??fallback,scope:'held'};tacticalCaps++;
  }
 }
}
// Keep current translated cards and recover verified fallback/card metadata without needing PNGs.
const cardTools=require('./export-cards.cjs'),categories={BATTLE:'전투 카드',GROWTH:'성장 카드',FRIEND:'친밀도 카드',EPIC:'에픽 카드'},tiers={COMMON:'몬스터볼',GREAT:'슈퍼볼',ULTRA:'하이퍼볼',ROGUE:'로그볼',MASTER:'마스터볼'};
const currCards=new Map(l.cards.map(x=>[x.id,x])),prevCards=new Map(old.cards.map(x=>[x.id,x]));
const cards=[];
for(const row of cardTools.cardDefinitions(game,ts)){
 const current=currCards.get(row.key),prior=prevCards.get(row.key);
 if(!current&&!prior&&row.key!=='captureMaster')continue;
 const name=current?.name||row.fallback?.name||prior?.name,desc=current?.desc||row.fallback?.desc||prior?.desc;
 if(!name||!desc)continue;
 const v={...prior,...current,id:row.key,name,desc,category:row.category,tier:row.tier,cardId:row.id,group:categories[row.category]+' · '+tiers[row.tier]+' 등급'};
 if(safe(v))cards.push(v);
}
if(cards.length)l.cards=cards;
// Only existing public mystery entities plus the independently released quiz encounter.
const allowed=new Set(mystery.entries.filter(x=>!x.hidden&&safe(x)).map(x=>x.id));allowed.add('MYSTERY_DOOR');
const mysterySrc=parse('src/data/mystery-monster-species.ts'),levels=parse('src/data/balance/mystery-monster-level-move.ts');
const loc=JSON.parse(fs.readFileSync(path.join(game,'locales/ko/mystery-monster.json'),'utf8').replace(/^\uFEFF/,''));
const levelMap=new Map();
const levelObj=list(levels,n=>ts.isVariableDeclaration(n)&&n.name.getText()==='mysteryMonsterLevelMoves')[0]?.initializer;
if(levelObj&&ts.isObjectLiteralExpression(levelObj))for(const p of levelObj.properties){
 if(!ts.isPropertyAssignment(p)||!ts.isComputedPropertyName(p.name)||!ts.isArrayLiteralExpression(p.initializer))continue;
 const id=member(p.name.expression,'MysteryMonsterId');
 if(!id||!allowed.has(id))continue;
 levelMap.set(id,p.initializer.elements.filter(ts.isArrayLiteralExpression).map(a=>({level:num(a.elements[0]),move:member(a.elements[1],'MoveId')})).filter(x=>x.level!==null&&x.move&&safe(x)));
}
const oldMystery=new Map(mystery.entries.map(x=>[x.id,x])),entries=[];
for(const n of list(mysterySrc,n=>ts.isNewExpression(n)&&n.expression.getText()==='MysteryMonsterSpecies')){
 const a=n.arguments,id=member(a?.[0],'MysteryMonsterId');if(!id||!allowed.has(id)||!safe(id))continue;
 const oldRow=oldMystery.get(id),originalName=str(a[1]),types=[member(a[2],'PokemonType'),member(a[3],'PokemonType')].filter(Boolean);
 const stats=a.slice(7,13).map(num),abilities=a.slice(4,7).map(x=>member(x,'AbilityId')),sprite=str(a[13]);
 if(!originalName||!types.length||stats.length!==6||stats.some(x=>x===null)||abilities.some(x=>!x)||!sprite)throw Error('Unrecognized public mystery definition');
 if(abilities[1]==='NONE')abilities[1]=abilities[0];
 const key=id.toLowerCase(),localized=loc[key]||loc[key.replace('mno248','mno_248')];
 const name=typeof localized==='string'?localized:oldRow?.name||(id==='MYSTERY_DOOR'?'미스터리도어':originalName);
 const row={id,name,originalName,types,stats,bst:stats.reduce((s,v)=>s+v,0),abilities,moves:levelMap.get(id)||[],spriteKeys:[...new Set([sprite,...(oldRow?.spriteKeys||[])])]};
 if(safe(row))entries.push(row);
}
for(const row of mystery.entries)if(row.hidden&&safe(row))entries.push(row);
if(entries.length<1)throw Error('No public mystery entries');
write('locale-data','HE_LOCALE',l);write('reference-data','HE_REFERENCE',ref);write('mystery-data','HE_MYSTERY',{entries});
console.log(JSON.stringify({preservedItemDescriptions:recovered,addedCombatLocaleRows:addedMoves,tacticalCaps,cards:l.cards.length,mysteries:entries.filter(x=>!x.hidden).length,items:l.items.length}));

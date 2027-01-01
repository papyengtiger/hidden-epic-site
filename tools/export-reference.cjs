'use strict';
// Static extraction. No game modules are executed.
// Usage: node tools/export-reference.cjs <game-root>
// Or: node tools/export-reference.cjs <type.ts> <passives.ts> <modifier.ts> <modifier-type.ts> [game-root]
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const a=process.argv.slice(2);if(a.length!==1&&a.length<4)throw Error('Specify game root or four source paths');
const root=a.length===1?a[0]:a[4]||process.cwd();
const ts=require(process.env.HE_TYPESCRIPT_PATH||require.resolve('typescript',{paths:[root,process.cwd(),__dirname]}));
const files=a.length===1?['src/data/type.ts','src/data/balance/passives.ts','src/modifier/modifier.ts','src/modifier/modifier-type.ts'].map(f=>path.join(root,f)):a.slice(0,4);
const parse=f=>{const src=ts.createSourceFile(f,fs.readFileSync(f,'utf8'),ts.ScriptTarget.Latest,true);if(src.parseDiagnostics.length)throw Error('Parse error: '+path.basename(f));return src};
const [typ,pass,mod,defs]=files.map(parse);
const outRoot=path.join(__dirname,'..','assets');
const w={};for(const f of ['dex-data','locale-data','combat-data'])vm.runInNewContext(fs.readFileSync(path.join(outRoot,f+'.js'),'utf8'),{window:w});
const species=new Set(w.HE_DEX.species.map(x=>x.id)),items=new Set(w.HE_LOCALE.items.map(x=>x.id));
const privateTerms=process.env.HE_PRIVATE_EXCLUDES?fs.readFileSync(process.env.HE_PRIVATE_EXCLUDES,'utf8').replace(/^\uFEFF/,'').split(/\r?\n/).map(x=>x.trim().toLowerCase()).filter(Boolean):[];
const safe=node=>!privateTerms.some(x=>node.getText().toLowerCase().includes(x));
function find(root,pred){let result;const visit=n=>{if(result)return;if(pred(n)){result=n;return;}ts.forEachChild(n,visit)};visit(root);return result;}
function list(root,pred){const out=[];const visit=n=>{if(pred(n))out.push(n);ts.forEachChild(n,visit)};visit(root);return out;}
function namedVar(src,id){return find(src,n=>ts.isVariableDeclaration(n)&&n.name.getText()===id)?.initializer;}
const enumId=(node,enumName)=>node&&ts.isPropertyAccessExpression(node)&&node.expression.getText()===enumName?node.name.text:null;
const number=n=>n&&ts.isNumericLiteral(n)?Number(n.text):null;
const keyOf=n=>ts.isComputedPropertyName(n)?n.expression:undefined;
const types=['NORMAL','FIRE','WATER','ELECTRIC','GRASS','ICE','FIGHTING','POISON','GROUND','FLYING','PSYCHIC','BUG','ROCK','GHOST','DRAGON','DARK','STEEL','FAIRY','STELLAR','MYSTERY'];
const hiddenFn=find(typ,n=>ts.isFunctionDeclaration(n)&&n.name?.text==='getHiddenEpicTypeDamageMultiplier');
const defSwitch=find(hiddenFn,n=>ts.isSwitchStatement(n)&&n.expression.getText()==='defType');
const hidden={},original={};
for(const c of defSwitch.caseBlock.clauses){
 if(!ts.isCaseClause(c))continue;const d=enumId(c.expression,'PokemonType');if(!types.includes(d))continue;
 const row=Object.fromEntries(types.map(t=>[t,1]));
 const sw=c.statements.find(ts.isSwitchStatement);
 if(sw){
  let pending=[];
  for(const clause of sw.caseBlock.clauses){
   if(ts.isCaseClause(clause)){const attack=enumId(clause.expression,'PokemonType');if(!attack)throw Error('Unknown matchup case');pending.push(attack);}
   const ret=clause.statements.find(ts.isReturnStatement);
   if(ret){const n=number(ret.expression);if(n===null)throw Error('Unknown matchup return');if(ts.isDefaultClause(clause)){for(const a of types)if(!Object.hasOwn(row,a))row[a]=n;if(n!==1)throw Error('Unexpected default');}else for(const a of pending)row[a]=n;pending=[];}
  }
  if(pending.length)throw Error('Incomplete matchup group');
 }else{const ret=c.statements.find(ts.isReturnStatement);const n=number(ret?.expression);if(n===null)throw Error('Unsupported special type');for(const t of types)row[t]=n;}
 hidden[d]=row;
}
const base=namedVar(typ,'ORIGINAL_TYPE_MATCHUPS');if(!ts.isObjectLiteralExpression(base))throw Error('Base chart missing');
for(const d of types)original[d]=Object.fromEntries(types.map(t=>[t,d==='MYSTERY'?0.5:1]));
for(const prop of base.properties){
 const d=enumId(keyOf(prop.name),'PokemonType');if(!types.includes(d)||!ts.isObjectLiteralExpression(prop.initializer))throw Error('Unknown original chart row');
 for(const a of prop.initializer.properties){const k=enumId(keyOf(a.name),'PokemonType'),n=number(a.initializer);if(!types.includes(k)||n===null)throw Error('Unexpected original chart cell');original[d][k]=n;}
}
if(types.some(d=>!hidden[d]))throw Error('Missing Hidden Epic defense row');
const passiveObj=namedVar(pass,'starterPassiveAbilities');if(!ts.isObjectLiteralExpression(passiveObj))throw Error('Passive data missing');
const passives={};
for(const p of passiveObj.properties){
 if(!ts.isPropertyAssignment(p)||!ts.isObjectLiteralExpression(p.initializer))throw Error('Unknown passive entry');
 const id=enumId(keyOf(p.name),'SpeciesId');if(!id)throw Error('Unknown species key');if(!species.has(id)||!safe(p))continue;
 const rows={};
 for(const f of p.initializer.properties){
  const index=number(f.name);if(index===null)throw Error('Unknown passive form key');
  const values=ts.isArrayLiteralExpression(f.initializer)?f.initializer.elements:[f.initializer];
  const ids=values.map(n=>enumId(n,'AbilityId'));if(ids.some(x=>!x))throw Error('Unknown passive ability');
  rows[index]=ids;
 }
 if(Object.hasOwn(passives,id))throw Error('Duplicate species key');
 passives[id]=rows;
}
const classes=new Map(list(mod,ts.isClassDeclaration).filter(c=>c.name).map(c=>[c.name.text,c]));
const typeClasses=new Map(list(defs,ts.isClassDeclaration).filter(c=>c.name).map(c=>[c.name.text,c]));
const classOf=n=>ts.isNewExpression(n)?n.expression.getText():'';
const classRefs=n=>[...new Set(list(n,ts.isNewExpression).map(classOf).filter(x=>classes.has(x)))];
const method=(c,n)=>c?.members.find(m=>ts.isMethodDeclaration(m)&&m.name.getText()===n);
function literalCap(c,methodName){
 const m=method(c,methodName);if(!m?.body||m.body.statements.length!==1||!ts.isReturnStatement(m.body.statements[0]))return null;
 const e=m.body.statements[0].expression;const n=number(e);if(n!==null)return n;
 if(e&&ts.isPropertyAccessExpression(e)&&e.expression.getText()===c.name.text){const p=c.members.find(p=>ts.isPropertyDeclaration(p)&&p.name.getText()===e.name.text&&p.modifiers?.some(m=>m.kind===ts.SyntaxKind.StaticKeyword));return number(p?.initializer);}
 return null;
}
const factory=namedVar(defs,'modifierTypeInitObj');if(!ts.isCallExpression(factory)||!ts.isObjectLiteralExpression(factory.arguments[0]))throw Error('Item registry missing');
const itemMeta={};
for(const p of factory.arguments[0].properties){
 if(!ts.isPropertyAssignment(p))continue;const id=p.name.getText().replace(/['"]/g,'');if(!items.has(id)||!safe(p))continue;
 let matches=classRefs(p),outer=list(p,ts.isNewExpression);
 if(!matches.length&&outer.length===1){const c=typeClasses.get(classOf(outer[0]));if(c)matches=classRefs(c);}
 if(matches.length!==1)continue;
 const c=classes.get(matches[0]);if(!safe(c))continue;
 const held=literalCap(c,'getMaxHeldItemCount'),stack=literalCap(c,'getMaxStackCount');
 if(held!==null||stack!==null)itemMeta[id]={cap:held??stack,scope:held!==null?'held':'stack'};
}
// Only explicitly verified numeric effect patterns, with exact source guards. If code changes, omit.
function effect(id,cls,patterns,description,cap){
 const c=classes.get(cls);const p=factory.arguments[0].properties.find(x=>x.name?.getText()===id);if(!c||!p||!items.has(id)||!safe(c)||!safe(p))return;
 if(!patterns.every(x=>x.test(c.getText())))return;
 const direct=classRefs(p);if(direct.length!==1||direct[0]!==cls)return;
 itemMeta[id]={...itemMeta[id],...(cap||{}),effect:description};
}
effect('SHINY_CHARM','ShinyRateBoosterModifier',[/Math\.pow\(2, 1 \+ this\.getStackCount\(\)\)/],'보정값에 2의 (1+보유 스택)제곱을 곱합니다. 1~4개일 때 각각 4배·8배·16배·32배입니다. 최종 출현 확률 자체와는 다를 수 있습니다.');
effect('MARK_CHARM','MarkRateBoosterModifier',[/Math\.pow\(2, this\.getStackCount\(\)\)/],'보정값에 2의 보유 스택 제곱을 곱합니다. 1~4개일 때 각각 2배·4배·8배·16배입니다. 최종 출현 확률 자체와는 다를 수 있습니다.');
effect('LEFTOVERS','TurnHealModifier',[/toDmgValue\(pokemon\.getMaxHp\(\) \/ 16\) \* this\.stackCount/],'매 턴 최대 HP의 1/16에 해당하는 회복량을 스택 수만큼 적용합니다. 회복량의 정수 처리는 게임 코드에 따릅니다.');
effect('LIFE_ORB','StackingRiskyPowerBoosterModifier',[/baseBoostPercent = 30/,/maxStack = 3/,/percents = \[0\.1, 0\.06, 0\.02\]/,/1 \+ \(this\.baseBoostPercent \/ 100\) \* currentStack/],'1·2·3스택에서 기술 위력 1.3·1.6·1.9배, 반동은 최대 HP의 10%·6%·2%입니다. 특성·도구 등으로 간접 피해가 무효화되면 반동이 적용되지 않을 수 있습니다.',{cap:3,scope:'held'});
for(const [id,percent] of [['LUCKY_EGG',50],['GOLDEN_EGG',100]]){
 const p=factory.arguments[0].properties.find(x=>x.name?.getText()===id),c=classes.get('PokemonExpBoosterModifier');
 if(p&&safe(p)&&c&&safe(c)&&new RegExp('new PokemonExpBoosterModifierType\\([^\\n]*, '+percent+'\\)').test(p.getText())&&/1 \+ this\.getStackCount\(\) \* this\.boostMultiplier/.test(c.getText())&&/this\.boostMultiplier = boostPercent \* 0\.01/.test(c.getText()))itemMeta[id]={...itemMeta[id],effect:'지닌 포켓몬의 경험치 보정에 스택당 '+percent+'%를 더하는 방식입니다. (1 + 스택 수 × '+percent+'%)'};
}
const data={types,hidden,original,passives,items:itemMeta};
fs.writeFileSync(path.join(outRoot,'reference-data.js'),'window.HE_REFERENCE = '+JSON.stringify(data)+';\n','utf8');
console.log(JSON.stringify({types:types.length,passiveSpecies:Object.keys(passives).length,passiveForms:Object.values(passives).reduce((a,r)=>a+Object.keys(r).length,0),passiveSlots:Object.values(passives).flatMap(r=>Object.values(r).flat()).length,itemCaps:Object.values(itemMeta).filter(x=>x.cap!==undefined).length,itemEffects:Object.values(itemMeta).filter(x=>x.effect).length}));

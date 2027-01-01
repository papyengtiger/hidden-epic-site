'use strict';
// Static data extraction: does not execute original game source.
// node tools/export-growth.cjs <game-root>
// or node tools/export-growth.cjs <starters.ts> <pokemon-evolutions.ts> <egg-moves.ts> <modifier-type.ts> <modifier.ts> <modifier-type.json> [game-root]
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const a=process.argv.slice(2);if(a.length!==1&&a.length<6)throw Error('Specify game root or six source paths');
const root=a.length===1?a[0]:a[6]||process.cwd();
const ts=require(process.env.HE_TYPESCRIPT_PATH||require.resolve('typescript',{paths:[root,process.cwd(),__dirname]}));
const files=a.length===1?['src/data/balance/starters.ts','src/data/balance/pokemon-evolutions.ts','src/data/balance/egg-moves.ts','src/modifier/modifier-type.ts','src/modifier/modifier.ts','locales/ko/modifier-type.json'].map(f=>path.join(root,f)):a.slice(0,6);
function parse(f){const s=ts.createSourceFile(f,fs.readFileSync(f,'utf8'),ts.ScriptTarget.Latest,true);if(s.parseDiagnostics.length)throw Error('Parse error '+path.basename(f));return s;}
const [starter,evo,egg,defs,mod]=files.slice(0,5).map(parse);
const loc=JSON.parse(fs.readFileSync(files[5],'utf8').replace(/^\uFEFF/,''));
const out=path.join(__dirname,'..','assets'),w={};
for(const f of ['dex-data','locale-data','combat-data','reference-data'])vm.runInNewContext(fs.readFileSync(path.join(out,f+'.js'),'utf8'),{window:w});
const species=new Set(w.HE_DEX.species.map(s=>s.id)),moveIds=new Set(w.HE_COMBAT.moves.map(s=>s.id)),items=new Set(w.HE_LOCALE.items.map(x=>x.id));
const exclude=process.env.HE_PRIVATE_EXCLUDES?fs.readFileSync(process.env.HE_PRIVATE_EXCLUDES,'utf8').replace(/^\uFEFF/,'').split(/\r?\n/).map(x=>x.trim().toLowerCase()).filter(Boolean):[];
const safeText=s=>!exclude.some(x=>String(s).toLowerCase().includes(x));
const safe=n=>safeText(n.getText());
function find(root,pred){let r;const visit=n=>{if(r)return;if(pred(n)){r=n;return;}ts.forEachChild(n,visit)};visit(root);return r;}
function list(root,pred){const r=[];const visit=n=>{if(pred(n))r.push(n);ts.forEachChild(n,visit)};visit(root);return r;}
function named(src,id){let n=find(src,n=>ts.isVariableDeclaration(n)&&n.name.getText()===id)?.initializer;while(n&&(ts.isSatisfiesExpression(n)||ts.isAsExpression(n)||ts.isParenthesizedExpression(n)))n=n.expression;return n;}
function enumId(node,p){return node&&ts.isPropertyAccessExpression(node)&&node.expression.getText()===p?node.name.text:null;}
const keyOf=n=>ts.isComputedPropertyName(n)?n.expression:null;
const literal=n=>n&&ts.isNumericLiteral(n)?+n.text:null;
const keyName=n=>ts.isIdentifier(n)||ts.isStringLiteral(n)||ts.isNumericLiteral(n)?n.text:null;
const starterCosts={},priceTable=[];
for(const p of named(starter,'speciesStarterCosts').properties){
 const id=enumId(keyOf(p.name),'SpeciesId'),n=literal(p.initializer);
 if(!id||n===null)throw Error('Unexpected starter entry');
 if(species.has(id)&&safe(p))starterCosts[id]=n;
}
for(const entry of named(starter,'allStarterCandyCosts').elements){
 const row={};for(const prop of entry.properties){
  const k=keyName(prop.name),v=prop.initializer;
  if(ts.isNumericLiteral(v))row[k]=literal(v);
  else if(ts.isArrayLiteralExpression(v)&&v.elements.every(ts.isNumericLiteral))row[k]=v.elements.map(literal);
  else throw Error('Unknown candy cost field');
 }
 if(!Number.isInteger(row.passive)||row.costReduction.length!==2||row.eggCosts.length!==row.eggCostReductionThresholds.length+1)throw Error('Unrecognized candy price table row');
 priceTable.push(row);
}
if(priceTable.length!==10)throw Error('Unexpected starter cost table');
const preSets={},nextSets={};
for(const prop of named(evo,'pokemonEvolutions').properties){
 const source=enumId(keyOf(prop.name),'SpeciesId');if(!source||!ts.isArrayLiteralExpression(prop.initializer))throw Error('Unknown evolution entry');
 if(!species.has(source)||!safeText(source))continue;
 for(const n of prop.initializer.elements){
  if(!ts.isNewExpression(n))throw Error('Unknown evolution constructor');
  const cls=n.expression.getText(),args=n.arguments;
  if(!['SpeciesEvolution','SpeciesFormEvolution'].includes(cls))throw Error('Unknown evolution class');
  const target=enumId(args[0],'SpeciesId');if(!target)throw Error('Unexpected evolution target');
  if(!species.has(target)||!safe(n)||source===target)continue;
  if(cls==='SpeciesFormEvolution'){
   const form=args[2];if(enumId(form,'SpeciesFormKey')?.startsWith('MEGA')||(ts.isStringLiteral(form)&&/^mega/i.test(form.text)))continue;
   if(!ts.isStringLiteral(form)&&form.kind!==ts.SyntaxKind.NullKeyword&&!enumId(form,'SpeciesFormKey'))throw Error('Unknown evolution form key');
  }
  (preSets[target]??=new Set()).add(source);(nextSets[source]??=new Set()).add(target);
 }
}
const prev={},next={},roots={},ambiguous=[];
for(const [id,parents] of Object.entries(preSets)){
 if(parents.size!==1)ambiguous.push(id);else prev[id]=[...parents][0];
}
for(const [id,children] of Object.entries(nextSets))next[id]=[...children];
for(const id of species){
 let cur=id,seen=new Set();
 while(prev[cur]){if(seen.has(cur))throw Error('Evolution graph cycle');seen.add(cur);cur=prev[cur];}
 if(!ambiguous.includes(cur))roots[id]=cur;
}
const eggOwners={},additionalEggs={};
for(const p of named(egg,'eggMoveDescendants').properties){
 const owner=enumId(keyOf(p.name),'SpeciesId');if(!owner||!ts.isArrayLiteralExpression(p.initializer))throw Error('Invalid egg family');
 if(!species.has(owner)||!safeText(owner))continue;
 for(const x of p.initializer.elements){const id=enumId(x,'SpeciesId');if(!id)throw Error('Unknown egg member');if(!species.has(id)||!safe(x))continue;if(eggOwners[id]&&eggOwners[id]!==owner)throw Error('Duplicate egg owner');eggOwners[id]=owner;}
}
for(const p of named(egg,'additionalEggMoves').properties){
 const owner=enumId(keyOf(p.name),'SpeciesId');if(!owner||!ts.isArrayLiteralExpression(p.initializer))throw Error('Unknown additional egg pool');
 if(!species.has(owner)||!safeText(owner)||!safe(p))continue;
 const ids=p.initializer.elements.map(n=>enumId(n,'MoveId'));if(ids.some(x=>!x))throw Error('Unknown additional move');
 // Do not invent slots or silently change slot indices where a definition is unavailable.
 additionalEggs[owner]=ids.map(id=>moveIds.has(id)&&safeText(id)?id:null);
}
// Conservative expression interpreter for literal UI description templates.
// Unsupported expressions return UNKNOWN, never run source, never call game code.
const UNKNOWN=Symbol('unknown');
const known=x=>x!==UNKNOWN&&x!==undefined;
const classes=new Map(list(defs,ts.isClassDeclaration).filter(c=>c.name).map(c=>[c.name.text,c]));
const effectClasses=new Map(list(mod,ts.isClassDeclaration).filter(c=>c.name).map(c=>[c.name.text,c]));
function translated(key,params={}){
 if(typeof key!=='string'||!key.startsWith('modifierType:')||!safeText(key))return UNKNOWN;
 let v=loc;for(const k of key.slice('modifierType:'.length).split('.'))v=v?.[k];
 if(typeof v!=='string'||!safeText(v))return UNKNOWN;
 let missing=false;
 const str=v.replace(/\{\{\s*([\w]+)\s*\}\}/g,(_,k)=>{const x=params[k];if(!known(x)||!['number','string','boolean'].includes(typeof x)){missing=true;return '';}return String(x);});
 if(missing||/\{\{|\[\[|\$t\(/.test(str)||!safeText(str))return UNKNOWN;
 return str.trim();
}
function val(n,env,fields,depth=0){
 if(!n||depth>18)return UNKNOWN;const ev=x=>val(x,env,fields,depth+1);
 if(ts.isStringLiteral(n)||ts.isNoSubstitutionTemplateLiteral(n))return n.text;
 if(ts.isNumericLiteral(n))return +n.text;
 if(n.kind===ts.SyntaxKind.TrueKeyword)return true;if(n.kind===ts.SyntaxKind.FalseKeyword)return false;
 if(n.kind===ts.SyntaxKind.NullKeyword)return null;
 if(ts.isIdentifier(n))return env.has(n.text)?env.get(n.text):UNKNOWN;
 if(ts.isParenthesizedExpression(n)||ts.isAsExpression(n)||ts.isNonNullExpression(n))return ev(n.expression);
 if(ts.isPropertyAccessExpression(n)&&n.expression.kind===ts.SyntaxKind.ThisKeyword)return fields.get(n.name.text)??UNKNOWN;
 if(ts.isPrefixUnaryExpression(n)){const v=ev(n.operand);if(!known(v))return UNKNOWN;if(n.operator===ts.SyntaxKind.MinusToken&&typeof v==='number')return -v;if(n.operator===ts.SyntaxKind.ExclamationToken)return !v;return UNKNOWN;}
 if(ts.isConditionalExpression(n)){const c=ev(n.condition);return known(c)?ev(c?n.whenTrue:n.whenFalse):UNKNOWN;}
 if(ts.isBinaryExpression(n)){
  const a=ev(n.left);if(!known(a))return UNKNOWN;
  if(n.operatorToken.kind===ts.SyntaxKind.AmpersandAmpersandToken)return a?ev(n.right):a;
  if(n.operatorToken.kind===ts.SyntaxKind.BarBarToken)return a?a:ev(n.right);
  const b=ev(n.right);if(!known(b))return UNKNOWN;
  switch(n.operatorToken.kind){
   case ts.SyntaxKind.GreaterThanToken:return a>b;
   case ts.SyntaxKind.GreaterThanEqualsToken:return a>=b;
   case ts.SyntaxKind.LessThanToken:return a<b;
   case ts.SyntaxKind.LessThanEqualsToken:return a<=b;
   case ts.SyntaxKind.EqualsEqualsEqualsToken:return a===b;
   case ts.SyntaxKind.ExclamationEqualsEqualsToken:return a!==b;
   case ts.SyntaxKind.PlusToken:return typeof a==='number'&&typeof b==='number'?a+b:UNKNOWN;
   case ts.SyntaxKind.MinusToken:return typeof a==='number'&&typeof b==='number'?a-b:UNKNOWN;
   case ts.SyntaxKind.AsteriskToken:return typeof a==='number'&&typeof b==='number'?a*b:UNKNOWN;
   case ts.SyntaxKind.SlashToken:return typeof a==='number'&&typeof b==='number'&&b!==0?a/b:UNKNOWN;
  }
 }
 if(ts.isObjectLiteralExpression(n)){const o={};for(const p of n.properties){if(!ts.isPropertyAssignment(p)||!keyName(p.name))return UNKNOWN;o[keyName(p.name)]=ev(p.initializer);}return o;}
 if(ts.isCallExpression(n)&&n.expression.getText()==='i18next.t'){
  const k=ev(n.arguments[0]),p=n.arguments.length>1?ev(n.arguments[1]):{};
  return p&&typeof p==='object'?translated(k,p):UNKNOWN;
 }
 return UNKNOWN;
}
const parent=c=>c.heritageClauses?.find(h=>h.token===ts.SyntaxKind.ExtendsKeyword)?.types[0]?.expression.getText();
function construct(cls,args,fields=new Map(),depth=0){
 const c=classes.get(cls);if(!c||depth>12)return fields;
 const ctr=c.members.find(ts.isConstructorDeclaration),env=new Map();
 if(!ctr){const p=parent(c);if(p)construct(p,args,fields,depth+1);return fields;}
 ctr.parameters.forEach((p,i)=>{const k=p.name.getText();let x=args[i];if(x===undefined)x=p.initializer?val(p.initializer,env,fields):UNKNOWN;env.set(k,x);if(p.modifiers?.some(x=>[ts.SyntaxKind.PublicKeyword,ts.SyntaxKind.PrivateKeyword,ts.SyntaxKind.ProtectedKeyword,ts.SyntaxKind.ReadonlyKeyword].includes(x.kind)))fields.set(k,x);});
 for(const m of c.members)if(ts.isPropertyDeclaration(m)&&m.initializer&&keyName(m.name)){const x=val(m.initializer,env,fields);if(known(x))fields.set(keyName(m.name),x);}
 for(const st of ctr.body?.statements||[]){
  if(!ts.isExpressionStatement(st))continue;
  const e=st.expression;
  if(ts.isCallExpression(e)&&e.expression.kind===ts.SyntaxKind.SuperKeyword){const p=parent(c);if(p)construct(p,e.arguments.map(n=>val(n,env,fields)),fields,depth+1);}
  if(ts.isBinaryExpression(e)&&e.operatorToken.kind===ts.SyntaxKind.EqualsToken&&ts.isPropertyAccessExpression(e.left)&&e.left.expression.kind===ts.SyntaxKind.ThisKeyword)fields.set(e.left.name.text,val(e.right,env,fields));
 }
 return fields;
}
function getDesc(cls,fields,depth=0){
 if(depth>12)return UNKNOWN;const c=classes.get(cls);if(!c)return UNKNOWN;
 const m=c.members.find(x=>ts.isMethodDeclaration(x)&&keyName(x.name)==='getDescription');
 if(!m){const p=parent(c);return p?getDesc(p,fields,depth+1):UNKNOWN;}
 if(m.body?.statements.length!==1||!ts.isReturnStatement(m.body.statements[0]))return UNKNOWN;
 return val(m.body.statements[0].expression,new Map(),fields);
}
const itemDetails={};
const factory=named(defs,'modifierTypeInitObj');
if(!ts.isCallExpression(factory)||!ts.isObjectLiteralExpression(factory.arguments[0]))throw Error('Item registry missing');
const basicClasses=new Set(['PokemonHpRestoreModifierType','PokemonReviveModifierType','PokemonStatusHealModifierType','PokemonPpRestoreModifierType','PokemonAllMovePpRestoreModifierType','PokemonPpUpModifierType','DynamaxMovePpUpModifierType','PokemonZMovePpRestoreModifierType','PokemonMaxMovePpRestoreModifierType','PokemonLevelIncrementModifierType','AllPokemonLevelIncrementModifierType','AllPokemonFullReviveModifierType','DoubleBattleChanceBoosterModifierType','ExpBoosterModifierType','PokemonExpBoosterModifierType','PokemonFriendshipBoosterModifierType','MoneyRewardModifierType','ContactHeldItemTransferChanceModifierType','PokemonMoveAccuracyBoosterModifierType','PokemonMultiHitModifierType','TurnHeldItemTransferModifierType','EnemyAttackStatusEffectChanceModifierType','EnemyEndureChanceModifierType','RememberMoveModifierType','FusePokemonModifierType']);
for(const p of factory.arguments[0].properties){
 const id=keyName(p.name);if(!id||!items.has(id)||!safe(p))continue;
 const body=p.initializer?.body;if(!body||!ts.isNewExpression(body))continue;
 const cls=body.expression.getText();if(!basicClasses.has(cls))continue;
 const args=(body.arguments||[]).map(n=>val(n,new Map(),new Map()));
 const fields=construct(cls,args),d=getDesc(cls,fields),row={};
 if(typeof d==='string'&&d.length&&safeText(d))row.description=d;
 const exp=effectClasses.get('ExpBoosterModifier');
 if(cls==='ExpBoosterModifierType'&&typeof args[2]==='number'&&exp&&safe(exp)&&/this\.boostMultiplier = boostPercent \* 0\.01/.test(exp.getText())&&/this\.boostMultiplier < 1 \? \(this\.boostMultiplier < 0\.6 \? 99 : 30\) : 10/.test(exp.getText())&&/1 \+ this\.getStackCount\(\) \* this\.boostMultiplier/.test(exp.getText())){
  row.cap=args[2]<100?(args[2]<60?99:30):10;row.scope='stack';row.effect='경험치 보정에 스택당 '+args[2]+'%를 더합니다. (1 + 스택 수 × '+args[2]+'%)';
 }
 if(Object.keys(row).length)itemDetails[id]=row;
}
const data={starterCosts,priceTable,prev,next,roots,eggOwners,additionalEggs,itemDetails};
fs.writeFileSync(path.join(out,'growth-data.js'),'window.HE_GROWTH = '+JSON.stringify(data)+';\n','utf8');
console.log(JSON.stringify({starterCosts:Object.keys(starterCosts).length,priceTiers:priceTable.length,evolutions:Object.values(next).flat().length,ambiguousRoots:ambiguous.length,eggFamilyMembers:Object.keys(eggOwners).length,extraEggOwners:Object.keys(additionalEggs).length,itemDescriptions:Object.values(itemDetails).filter(x=>x.description).length,extraItemCaps:Object.values(itemDetails).filter(x=>x.cap!==undefined).length}));

// No dependencies. Run from the site: node tools/export-locales.cjs <locales/ko>
// Accepts canonical .json names or a single numbered copy of each file.
// Optional HE_PRIVATE_EXCLUDES points to a private text file of spoiler terms (one per line).
// Never place the private exclusion file in the publicly hosted site.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const dir=process.argv[2]; if(!dir){console.error('Usage: node tools/export-locales.cjs <locales folder>');process.exit(1);}
const names=fs.readdirSync(dir);
function read(base){
  const exact=base+'.json';
  const candidates=names.filter(n=>new RegExp('^'+base.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')+'\\(\\d+\\)\\.json$').test(n));
  const name=names.includes(exact)?exact:candidates.length===1?candidates[0]:null;
  if(!name)throw new Error('Missing or ambiguous '+base+'.json');
  return JSON.parse(fs.readFileSync(path.join(dir,name),'utf8').replace(/^\uFEFF/,''));
}
const Dctx={window:{}};vm.runInNewContext(fs.readFileSync(path.join(__dirname,'..','assets','dex-data.js'),'utf8'),Dctx);
const D=Dctx.window.HE_DEX;
const exclude=(process.env.HE_PRIVATE_EXCLUDES?fs.readFileSync(process.env.HE_PRIVATE_EXCLUDES,'utf8').replace(/^\uFEFF/,'').split(/\r?\n/).map(s=>s.trim().toLowerCase()).filter(Boolean):[]);
const safe=(...vals)=>!exclude.some(term=>vals.some(x=>String(x??'').toLowerCase().includes(term)));
const norm=s=>String(s).toLowerCase().replace(/[^a-z0-9]/g,'');
const camel=s=>s.toLowerCase().replace(/_([a-z0-9])/g,(_,c)=>c.toUpperCase());
const solid=s=>typeof s==='string'&&s.trim()&&!/\{\{|\[\[|\$t\(/.test(s);
const cleanDesc=s=>solid(s)?s.trim():'';
const index=obj=>{const map=new Map();for(const k of Object.keys(obj)){const n=norm(k);if(!map.has(n))map.set(n,[]);map.get(n).push(k);}return map;};
function findKey(id,obj,idx){const exact=camel(id);if(Object.hasOwn(obj,exact))return exact;if(Object.hasOwn(obj,id))return id;const keys=idx.get(norm(id))||[];return keys.length===1?keys[0]:null;}
const loc={
 species:read('pokemon'),abilities:read('ability'),moves:read('move'),mod:read('modifier-type'),berries:read('berry'),balls:read('pokeball'),cards:read('trainer-card'),strategies:read('trainer-strategy'),modes:read('game-mode')
};
const species={},spIndex=index(loc.species);
for(const s of D.species){const key=findKey(s.id,loc.species,spIndex);const value=key&&loc.species[key];if(solid(value)&&safe(s.id,key,value))species[s.id]=value;}
function recordsFrom(obj,ids,descField){
 const idx=index(obj),used=new Set(),out=[];
 for(const id of ids){
   const key=findKey(id,obj,idx),r=key&&obj[key];
   if(key&&r&&solid(r.name)){used.add(key);if(safe(id,key,r.name,r[descField]))out.push({id,key,name:r.name,desc:cleanDesc(r[descField]),referenced:true});}
   else if(safe(id))out.push({id,key:null,name:null,desc:'',referenced:true});
 }
 for(const [key,r] of Object.entries(obj)){
   if(used.has(key)||!r||!solid(r.name)||!safe(key,r.name,r[descField]))continue;
   out.push({id:key,key,name:r.name,desc:cleanDesc(r[descField]),referenced:false});
 }
 return out;
}
const abilities=recordsFrom(loc.abilities,D.abilityIds,'description'),moves=recordsFrom(loc.moves,D.moveIds,'effect');
const items=[],seen=new Set();
function addItem(key,r,group,extra){
 const label=typeof r==='string'?r:r?.name;
 const raw=typeof r==='object'&&r?r.description:extra;
 if(!solid(label)||/^(none|null|없음)$/i.test(label.trim())||!safe(key,label,raw))return;
 const k=norm(key);if(seen.has(k))return;seen.add(k);
 items.push({id:key,name:label,desc:cleanDesc(raw),group});
}
for(const [k,v] of Object.entries(loc.mod.ModifierType||{}))addItem(k,v,'일반 도구');
const groups={SpeciesBoosterItem:'종족 전용 도구',TempStatStageBoosterItem:'전투 보조',WeatherRockTrainer:'날씨',TerrainSeedTrainer:'필드',AttackTypeBoosterItem:'타입 강화',exclusiveZMoves:'전용 Z크리스탈',TypeSpecificMoveBoosterItem:'타입 강화',BaseStatBoosterItem:'육성',EvolutionItem:'진화',FormChangeItem:'폼 변화'};
for(const [group,label] of Object.entries(groups))for(const [k,v] of Object.entries(loc.mod[group]||{}))addItem(k,v,label,group==='exclusiveZMoves'?loc.mod.exclusiveZMovesDescriptions?.[k]:undefined);
function independent(obj,field){return Object.entries(obj).filter(([k,v])=>v&&solid(v.name)&&safe(k,v.name,v[field])).map(([id,v])=>({id,name:v.name,desc:cleanDesc(v[field])}));}
const berries=independent(loc.berries,'effect'),cards=independent(loc.cards,'description'),strategies=independent(loc.strategies,'description');
const balls=Object.entries(loc.balls).filter(([k,v])=>solid(v)&&safe(k,v,loc.balls.effects?.[k])).map(([id,name])=>({id,name,desc:cleanDesc(loc.balls.effects?.[id])}));
const modes=Object.fromEntries(Object.entries(loc.modes).filter(([k,v])=>['classic','another','tutorial','dailyRun','weeklyRun','monthlyRun','endless'].includes(k)&&solid(v)&&safe(k,v)));
const result={species,abilities,moves,items,berries,balls,cards,strategies,modes};
fs.writeFileSync(path.join(__dirname,'..','assets','locale-data.js'),'window.HE_LOCALE = '+JSON.stringify(result)+';\n','utf8');
console.log(JSON.stringify({species:Object.keys(species).length,abilities:abilities.length,abilityTranslations:abilities.filter(x=>x.name).length,moves:moves.length,moveTranslations:moves.filter(x=>x.name).length,items:items.length,itemDescriptions:items.filter(x=>x.desc).length,berries:berries.length,balls:balls.length,ballDescriptions:balls.filter(x=>x.desc).length,cards:cards.length,strategies:strategies.length}));

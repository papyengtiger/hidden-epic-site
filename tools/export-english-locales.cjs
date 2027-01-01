// Extract only rows already present in the PUBLIC Korean website dataset.
// No story, dialogue, hidden entries, or raw locale files are ever copied.
'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const enDir=process.argv[2],koDir=process.argv[3];
if(!enDir||!koDir)throw Error('Usage: node tools/export-english-locales.cjs <locales/en> <locales/ko>');
const file=process.env.HE_PRIVATE_EXCLUDES;
if(!file)throw Error('Set HE_PRIVATE_EXCLUDES to the existing private spoiler exclusion file.');
const terms=fs.readFileSync(file,'utf8').replace(/^\uFEFF/,'').split(/\r?\n/).map(t=>t.trim().normalize('NFKC').toLowerCase()).filter(Boolean);
if(!terms.length)throw Error('Private exclusion file is empty.');
const norm=t=>String(t??'').normalize('NFKC').toLowerCase();
const compact=t=>norm(t).replace(/[\s_\-]+/gu,'');
function safe(...values){return !terms.some(t=>values.some(v=>norm(v).includes(t)||(compact(t).length>=3&&compact(v).includes(compact(t)))));}
const plain=s=>typeof s==='string'&&s.trim()&&!/[가-힣]|\{\{|\[\[|\$t\(/.test(s)&&safe(s);
const assets=path.join(__dirname,'..','assets'),ctx={window:{}};
vm.runInNewContext(fs.readFileSync(path.join(assets,'locale-data.js'),'utf8'),ctx);
const pub=ctx.window.HE_LOCALE;
function read(dir,base){
 const file=path.join(dir,base+'.json');if(!fs.existsSync(file))return {};
 return JSON.parse(fs.readFileSync(file,'utf8').replace(/^\uFEFF/,''));
}
function idx(obj){const m=new Map();for(const [k,v] of Object.entries(obj||{})){const key=String(k).replace(/[^a-z0-9]/gi,'').toLowerCase();if(m.has(key))m.set(key,null);else m.set(key,v);}return m;}
function find(obj,index,key){if(key==null)return;if(Object.hasOwn(obj,key))return obj[key];return index.get(String(key).replace(/[^a-z0-9]/gi,'').toLowerCase());}
const output={species:{},abilities:{},moves:{},items:{},berries:{},balls:{},cards:{},strategies:{}};
const sp=read(enDir,'pokemon'),spIdx=idx(sp);
for(const [id,ko] of Object.entries(pub.species)){const name=find(sp,spIdx,id);if(plain(name)&&safe(id,ko,name))output.species[id]=name;}
function fill(group,en,ko,descField){
 const ei=idx(en),ki=idx(ko);
 for(const row of pub[group]){
  const e=find(en,ei,row.key||row.id),k=find(ko,ki,row.key||row.id);
  if(!e||!safe(row.id,row.key,row.name,row.desc))continue;
  const name=typeof e==='string'?e:e.name,desc=e[descField];
  // Source must match the current published Korean description. In particular,
  // manually reworked item or card descriptions are not replaced by upstream text.
  const item={};
  if(plain(name))item.name=name.trim();
  if(plain(desc)&&typeof k?.[descField]==='string'&&k[descField].trim()===row.desc?.trim())item.desc=desc.trim();
  if(Object.keys(item).length)output[group][row.id]=item;
 }
}
for(const [g,f,d] of [['abilities','ability','description'],['moves','move','effect'],['berries','berry','effect'],['cards','trainer-card','description'],['strategies','trainer-strategy','description']]){
 fill(g,read(enDir,f),read(koDir,f),d);
}
function flattenMod(obj){
 const out={};
 for(const group of ['ModifierType','SpeciesBoosterItem','TempStatStageBoosterItem','WeatherRockTrainer','TerrainSeedTrainer','AttackTypeBoosterItem','exclusiveZMoves','TypeSpecificMoveBoosterItem','BaseStatBoosterItem','EvolutionItem','FormChangeItem']){
  for(const [k,v] of Object.entries(obj[group]||{})){
   if(Object.hasOwn(out,k))continue;
   out[k]=typeof v==='string'?{name:v,description:group==='exclusiveZMoves'?obj.exclusiveZMovesDescriptions?.[k]:''}:v;
  }
 }
 return out;
}
fill('items',flattenMod(read(enDir,'modifier-type')),flattenMod(read(koDir,'modifier-type')),'description');
function balls(obj){return Object.fromEntries(Object.entries(obj).filter(([k,v])=>typeof v==='string').map(([k,v])=>[k,{name:v,description:obj.effects?.[k]}]));}
fill('balls',balls(read(enDir,'pokeball')),balls(read(koDir,'pokeball')),'description');
const raw=JSON.stringify(output);
if(!safe(raw))throw Error('English export contains a private exclusion. No file written.');
fs.writeFileSync(path.join(assets,'locale-en-data.js'),'window.HE_LOCALE_EN = '+raw+';\n','utf8');
console.log('English public rows:',Object.fromEntries(Object.entries(output).map(([k,v])=>[k,{names:Object.values(v).filter(r=>typeof r==='string'||r.name).length,descriptions:Object.values(v).filter(r=>r.desc).length}])));

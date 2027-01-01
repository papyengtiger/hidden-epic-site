'use strict';
// Read the local game's card definitions and owned PNG files without executing game source.
// Only export the already-public cards plus the verified captureMaster entry.
const fs=require('node:fs'),path=require('node:path');
const exists=f=>fs.existsSync(f);
function readAssigned(file,key){
 const input=fs.readFileSync(file,'utf8').replace(/^\uFEFF/,'').trim(),prefix='window.'+key+' = ';
 if(!input.startsWith(prefix)||!input.endsWith(';'))throw Error('Invalid website data: '+path.basename(file));
 return JSON.parse(input.slice(prefix.length,-1));
}
function writeAssigned(file,key,data){
 const tmp=file+'.card-tmp-'+process.pid;
 try{fs.writeFileSync(tmp,'window.'+key+' = '+JSON.stringify(data)+';\n','utf8');fs.renameSync(tmp,file);}
 finally{if(exists(tmp))fs.unlinkSync(tmp);}
}
const sig=Buffer.from([137,80,78,71,13,10,26,10]);
function pngInfo(file){
 const data=fs.readFileSync(file);if(data.length<33||!data.subarray(0,8).equals(sig)||data.toString('ascii',12,16)!=='IHDR')throw Error('Not a PNG');
 return {data,width:data.readUInt32BE(16),height:data.readUInt32BE(20),depth:data[24],color:data[25],interlace:data[28]};
}
function loadAtlas(json){
 try{
  const o=JSON.parse(fs.readFileSync(json,'utf8').replace(/^\uFEFF/,'')),png=json.replace(/\.json$/i,'.png');
  if(!exists(png))return null;
  const textures=Array.isArray(o.textures)?o.textures: [{frames:o.frames}];
  // Only use a matching single image; avoid guesses for multi-atlas pages.
  if(textures.length!==1)return null;
  const tex=textures[0],rows=tex.frames;
  const matchingImage=name=>typeof name==='string'&&path.basename(name.replace(/\\/g,'/')).replace(/\.png$/i,'').toLowerCase()===path.basename(png).replace(/\.png$/i,'').toLowerCase();
  if(tex.image&&!matchingImage(tex.image))return null;
  if(o.meta?.image&&!matchingImage(o.meta.image))return null;
  const list=Array.isArray(rows)?rows.map(r=>[r.filename??r.name??r.key,r]):Object.entries(rows||{});
  const frames=new Map();
  for(const [name,row] of list){const r=row?.frame??row;if(typeof name!=='string'||!r||row.rotated||r.rotated)continue;const frame={x:r.x,y:r.y,w:r.w??r.width,h:r.h??r.height};if(Object.values(frame).every(Number.isInteger)&&frame.w>0&&frame.h>0)frames.set(name.replace(/\.png$/i,''),frame);}
  return frames.size?{png,frames}:null;
 }catch{return null;}
}
const categories={BATTLE:'전투 카드',GROWTH:'성장 카드',FRIEND:'친밀도 카드',EPIC:'에픽 카드'};
const tiers={COMMON:'몬스터볼',GREAT:'슈퍼볼',ULTRA:'하이퍼볼',ROGUE:'로그볼',MASTER:'마스터볼'};
const expectedImages={BATTLE:'trainer_battle_card',GROWTH:'trainer_growth_card',FRIEND:'trainer_friend_card',EPIC:'trainer_epic_card'};
function locateCardSource(game){
 const srcRoot=path.join(game,'src');
 const preferred=[
  path.join(srcRoot,'data','trainers','trainer-card','trainer-card.ts'),
  path.join(srcRoot,'trainers','trainer-card','trainer-card.ts')
 ];
 const direct=preferred.find(exists);
 if(direct)return direct;
 const candidates=[];
 function scan(dir){
  for(const e of fs.readdirSync(dir,{withFileTypes:true})){
   const p=path.join(dir,e.name);
   if(e.isDirectory()&&!e.name.startsWith('.')&&!['node_modules','dist','build'].includes(e.name))scan(p);
   else if(e.isFile()&&e.name.toLowerCase()==='trainer-card.ts'){
    const text=fs.readFileSync(p,'utf8');
    if(/\ballTrainerCards\b/.test(text)&&/new\s+TrainerCard\s*\(/.test(text))candidates.push(p);
   }
  }
 }
 if(exists(srcRoot))scan(srcRoot);
 if(candidates.length===1)return candidates[0];
 if(candidates.length>1)throw Error('Multiple card definition files found: '+candidates.map(p=>path.relative(game,p)).join(', '));
 throw Error('Could not find trainer-card.ts in src. Run: dir /s /b src\\*trainer-card.ts');
}
function cardDefinitions(game,ts){
 const file=locateCardSource(game);
 console.log('Trainer Card definitions: '+path.relative(game,file));
 const src=ts.createSourceFile(file,fs.readFileSync(file,'utf8'),ts.ScriptTarget.Latest,true);
 const string=n=>n&&ts.isStringLiteralLike(n)?n.text:null;
 const member=(n,owner)=>n&&ts.isPropertyAccessExpression(n)&&n.expression.getText(src)===owner?n.name.text:null;
 const propName=n=>n&&ts.isIdentifier(n)?n.text:string(n);
 let list=null;
 const fallback=new Map();
 function walk(n){
  if(ts.isVariableDeclaration(n)&&ts.isIdentifier(n.name)){
   if(n.name.text==='allTrainerCards'&&n.initializer&&ts.isArrayLiteralExpression(n.initializer))list=n.initializer.elements;
   if(n.name.text==='fallback'&&n.initializer&&ts.isObjectLiteralExpression(n.initializer)){
    for(const p of n.initializer.properties){
     if(!ts.isPropertyAssignment(p)||!ts.isObjectLiteralExpression(p.initializer))continue;
     const record=Object.fromEntries(p.initializer.properties.filter(q=>ts.isPropertyAssignment(q)).map(q=>[propName(q.name),string(q.initializer)]));
     if(record.name&&record.description)fallback.set(propName(p.name),{name:record.name,desc:record.description});
    }
   }
  }
  ts.forEachChild(n,walk);
 }
 walk(src);
 if(!list?.length)throw Error('Could not read the allTrainerCards array');
 const rows=[],ids=new Set(),keys=new Set();
 for(const n of list){
  if(!ts.isNewExpression(n)||n.expression.getText(src)!=='TrainerCard'||(n.arguments?.length??0)<5)throw Error('Unsupported card definition; inspect trainer-card.ts');
  const [idNode,categoryNode,imageNode,keyNode,,tierNode]=n.arguments;
  const id=member(idNode,'TrainerCardId'),category=member(categoryNode,'TrainerCardCategory'),image=string(imageNode),key=string(keyNode),tier=tierNode?member(tierNode,'ModifierTier'):'COMMON';
  if(!id||!/^[A-Z0-9_]+$/.test(id)||!key||!/^[a-zA-Z][a-zA-Z0-9]*$/.test(key)||!Object.hasOwn(categories,category)||image!==expectedImages[category]||!Object.hasOwn(tiers,tier))throw Error('Unrecognized card category, tier or image key; inspect trainer-card.ts');
  if(ids.has(id)||keys.has(key))throw Error('Duplicate card definition');
  ids.add(id);keys.add(key);
  rows.push({id,category,image,key,tier,fallback:fallback.get(key)});
 }
 return rows;
}
function syncCards({game,site,locale,result,ts}){
 if(!Array.isArray(locale.cards))throw Error('Website card list missing; install the full recovery patch first.');
 ts=ts||require(process.env.HE_TYPESCRIPT_PATH||require.resolve('typescript',{paths:[game,site,__dirname]}));
 const definitions=cardDefinitions(game,ts);
 const previous=new Map(locale.cards.map(row=>[row.id,row]));
 const privateTerms=process.env.HE_PRIVATE_EXCLUDES?fs.readFileSync(process.env.HE_PRIVATE_EXCLUDES,'utf8').replace(/^\uFEFF/,'').split(/\r?\n/).map(s=>s.trim().toLowerCase()).filter(Boolean):[];
 const safe=row=>!privateTerms.some(t=>JSON.stringify(row).toLowerCase().includes(t));
 const publicRows=definitions.filter(r=>(previous.has(r.key)||r.key==='captureMaster')&&safe(r));
 if(!publicRows.length)throw Error('No matching public cards');
 const updated=new Map(previous),art={},counts={};
 for(const r of publicRows){
  const existing=previous.get(r.key),name=existing?.name||r.fallback?.name,desc=existing?.desc||r.fallback?.desc;
  if(!name||!desc)throw Error('Card translation missing: '+r.key);
  const row={...existing,id:r.key,name,desc,category:r.category,tier:r.tier,cardId:r.id,group:categories[r.category]+' · '+tiers[r.tier]+' 등급'};
  if(!safe(row))continue;
  updated.set(r.key,row);
  counts[r.category]=(counts[r.category]||0)+1;
 }
 const selected=publicRows.filter(r=>updated.get(r.key)?.cardId===r.id&&safe(updated.get(r.key)));
 if(!selected.length)throw Error('No matched card images after exclusions');
 const mediaRoot=path.join(site,'assets','dex-media');
 // Validate all required card assets before updating the manifest or translations.
 const plans=[];
 for(const category of new Set(selected.map(r=>r.category))){
  const image=expectedImages[category],atlas=loadAtlas(path.join(game,'assets','images','card',image+'.json'));
  // Each of the four card atlas files contains exactly one whole-card image.
  // Keep its original PNG bytes; atlas metadata may describe a stale, smaller size.
  if(!atlas||atlas.frames.size!==1||!atlas.frames.has(image))throw Error('Missing or ambiguous single-card atlas: '+image+'.json / .png');
  const frame=atlas.frames.get(image),info=pngInfo(atlas.png);
  if(!info.width||!info.height||info.width>4096||info.height>4096)throw Error('Invalid card PNG dimensions: '+image);
  const filename='cards-category-'+category.toLowerCase()+'-full.png',rel='assets/dex-media/'+filename;
  plans.push({data:info.data,filename,rel,category});
  console.log(image+': full PNG '+info.width+'x'+info.height+' (atlas frame '+frame.w+'x'+frame.h+')');
 }
 fs.mkdirSync(mediaRoot,{recursive:true});
 for(const p of plans){
  fs.writeFileSync(path.join(mediaRoot,p.filename),p.data);
  for(const r of selected.filter(r=>r.category===p.category))art[r.key]=p.rel;
 }
 // Existing images and every non-card locale field remain untouched.
 locale.cards=[...updated.values()];
 result.cards=art;
 result.ready=true;
 result.counts={...result.counts,cards:Object.keys(art).length};
 return {cards:Object.keys(art).length,images:plans.length,byCategory:counts};
}
function main(){
 const arg=process.argv[2];
 if(!arg)throw Error('Usage: node tools/export-cards.cjs <game-project-path>');
 const game=path.resolve(arg),site=path.resolve(__dirname,'..');
 const localeFile=path.join(site,'assets','locale-data.js'),mediaFile=path.join(site,'assets','media-data.js');
 const locale=readAssigned(localeFile,'HE_LOCALE'),result=readAssigned(mediaFile,'HE_MEDIA');
 const summary=syncCards({game,site,locale,result});
 writeAssigned(localeFile,'HE_LOCALE',locale);
 writeAssigned(mediaFile,'HE_MEDIA',result);
 console.log('Trainer Card export complete: '+JSON.stringify(summary));
 console.log('Existing Pokemon, shiny, item, berry and ball images preserved. Refresh index.html.');
}
module.exports={syncCards,writeAssigned,readAssigned,cardDefinitions};
if(require.main===module)try{main();}catch(e){console.error(e.message);process.exitCode=1;}

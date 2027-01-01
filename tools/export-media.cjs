'use strict';
// Read-only export from the user's installed game. No network, no external packages,
// no game source execution. Publishes only separately cropped, matched local frames.
// Use only assets you are authorized to display/distribute.
const fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib');
const root=process.argv[2];
if(!root){console.error('Usage: node tools/export-media.cjs <game-project-path>');process.exit(1);}
const game=path.resolve(root),site=path.resolve(__dirname,'..'),imageRoot=path.join(game,'assets','images'),pokemonRoot=path.join(imageRoot,'pokemon');
const exists=f=>fs.existsSync(f),safeName=s=>typeof s==='string'&&/^[A-Z0-9_]+$/.test(s);
if(!exists(imageRoot))throw Error('Game assets/images not found. Check the project path.');
function readAssigned(file,key){const text=fs.readFileSync(file,'utf8').trim(),prefix='window.'+key+' = ';if(!text.startsWith(prefix)||!text.endsWith(';'))throw Error('Invalid website data: '+path.basename(file));return JSON.parse(text.slice(prefix.length,-1));}
const w={HE_DEX:readAssigned(path.join(site,'assets','dex-data.js'),'HE_DEX'),HE_LOCALE:readAssigned(path.join(site,'assets','locale-data.js'),'HE_LOCALE')};
if(!w.HE_DEX||!w.HE_LOCALE)throw Error('Website Dex data missing. Install the full recovery ZIP first.');
const ts=require(process.env.HE_TYPESCRIPT_PATH||require.resolve('typescript',{paths:[game,site,__dirname]}));
const enumPath=path.join(game,'src','enums','species-id.ts');
if(!exists(enumPath))throw Error('src/enums/species-id.ts not found.');
const formEnumPath=path.join(game,'src','enums','species-form-key.ts');
const program=ts.createProgram([enumPath,...(exists(formEnumPath)?[formEnumPath]:[])],{noEmit:true,noLib:true,noResolve:true,skipLibCheck:true,target:ts.ScriptTarget.Latest});
const checker=program.getTypeChecker(),src=program.getSourceFile(enumPath);
const enumNode=src?.statements.find(n=>ts.isEnumDeclaration(n)&&n.name.text==='SpeciesId');
if(!enumNode)throw Error('SpeciesId enum not found.');
const idByName=new Map();
for(const member of enumNode.members){const id=checker.getConstantValue(member);if(Number.isSafeInteger(id)&&id>0)idByName.set(member.name.getText(src).replace(/^["']|["']$/g,''),id);}
if(!idByName.size)throw Error('No numeric species IDs resolved.');
const privateTerms=process.env.HE_PRIVATE_EXCLUDES?fs.readFileSync(process.env.HE_PRIVATE_EXCLUDES,'utf8').replace(/^\uFEFF/,'').split(/\r?\n/).map(s=>s.trim().toLowerCase()).filter(Boolean):[];
const safe=s=>!privateTerms.some(t=>String(s).toLowerCase().includes(t));
const norm=s=>String(s).toLowerCase().replace(/[^a-z0-9]/g,''),snake=s=>String(s).replace(/([a-z0-9])([A-Z])/g,'$1_$2').toLowerCase();
const sig=Buffer.from([137,80,78,71,13,10,26,10]);
const crcTab=Uint32Array.from({length:256},(_,n)=>{let c=n;for(let i=0;i<8;i++)c=c&1?0xedb88320^(c>>>1):c>>>1;return c>>>0;});
function crc(buf){let c=0xffffffff;for(const x of buf)c=crcTab[(c^x)&255]^(c>>>8);return (c^0xffffffff)>>>0;}
function chunk(type,data){const name=Buffer.from(type),b=Buffer.alloc(data.length+12);b.writeUInt32BE(data.length,0);name.copy(b,4);data.copy(b,8);b.writeUInt32BE(crc(Buffer.concat([name,data])),8+data.length);return b;}
function pngInfo(file){
 const data=fs.readFileSync(file);if(data.length<33||!data.subarray(0,8).equals(sig)||data.toString('ascii',12,16)!=='IHDR')throw Error('Not a PNG');
 return {data,width:data.readUInt32BE(16),height:data.readUInt32BE(20),depth:data[24],color:data[25],interlace:data[28]};
}
function paeth(a,b,c){const p=a+b-c,pa=Math.abs(p-a),pb=Math.abs(p-b),pc=Math.abs(p-c);return pa<=pb&&pa<=pc?a:pb<=pc?b:c;}
function decode(file){
 const {data,width,height,depth,color,interlace}=pngInfo(file);
 const channels=({0:1,2:3,3:1,4:2,6:4})[color];
 if(!channels||interlace!==0||!width||!height||width*height>32e6||!(depth===8||((color===0||color===3)&&[1,2,4].includes(depth))))throw Error('Unsupported PNG format');
 let at=8,palette=null,trns=null,idat=[];
 while(at+12<=data.length){const len=data.readUInt32BE(at),type=data.toString('ascii',at+4,at+8);if(at+12+len>data.length)throw Error('Invalid PNG chunk');const bytes=data.subarray(at+8,at+8+len);if(type==='PLTE')palette=bytes;if(type==='tRNS')trns=bytes;if(type==='IDAT')idat.push(bytes);at+=len+12;if(type==='IEND')break;}
 const stride=Math.ceil(width*channels*depth/8),bpp=Math.max(1,Math.ceil(channels*depth/8)),raw=zlib.inflateSync(Buffer.concat(idat),{maxOutputLength:(stride+1)*height});
 if(raw.length!==(stride+1)*height)throw Error('PNG scanlines mismatch');
 const pixels=Buffer.alloc(stride*height);let offset=0;
 for(let y=0;y<height;y++){
  const filter=raw[offset++];if(filter>4)throw Error('Unknown PNG filter');
  for(let x=0;x<stride;x++){const pos=y*stride+x,a=x>=bpp?pixels[pos-bpp]:0,b=y?pixels[pos-stride]:0,c=y&&x>=bpp?pixels[pos-stride-bpp]:0;const delta=filter===0?0:filter===1?a:filter===2?b:filter===3?((a+b)>>>1):paeth(a,b,c);pixels[pos]=(raw[offset++]+delta)&255;}
 }
 return {width,height,depth,color,channels,stride,pixels,palette,trns};
}
function getRgba(p,x,y){
 const row=y*p.stride;
 if(p.color===3||p.color===0){
  const bit=x*p.depth,raw=(p.pixels[row+(bit>>3)]>>(8-p.depth-(bit&7)))&((1<<p.depth)-1);
  if(p.color===3){const i=raw*3;if(!p.palette||i+2>=p.palette.length)throw Error('Invalid palette');return [p.palette[i],p.palette[i+1],p.palette[i+2],p.trns?.[raw]??255];}
  const v=Math.round(raw*255/((1<<p.depth)-1));return [v,v,v,p.trns?.length>=2&&raw===p.trns.readUInt16BE(0)?0:255];
 }
 const i=row+x*p.channels,d=p.pixels;
 if(p.color===6)return [d[i],d[i+1],d[i+2],d[i+3]];
 if(p.color===4)return [d[i],d[i],d[i],d[i+1]];
 return [d[i],d[i+1],d[i+2],p.trns?.length>=6&&d[i]===p.trns.readUInt16BE(0)&&d[i+1]===p.trns.readUInt16BE(2)&&d[i+2]===p.trns.readUInt16BE(4)?0:255];
}
function writeCrop(p,frame,file,palette,maxSize=512){
 const {x,y,w,h}=frame;if(![x,y,w,h].every(Number.isInteger)||x<0||y<0||w<1||h<1||w>maxSize||h>maxSize||x+w>p.width||y+h>p.height)throw Error('Invalid frame bounds');
 const raw=Buffer.alloc((w*4+1)*h);let changed=0;
 for(let yy=0;yy<h;yy++)for(let xx=0;xx<w;xx++){
  let q=getRgba(p,x+xx,y+yy);const at=yy*(w*4+1)+1+xx*4;
  const color=palette?.get(q.join(','));if(color&&q[3]!==0){q=color;changed++;}
  for(let k=0;k<4;k++)raw[at+k]=q[k];
 }
 if(palette&&!changed)return false;
 const ihdr=Buffer.alloc(13);ihdr.writeUInt32BE(w,0);ihdr.writeUInt32BE(h,4);ihdr[8]=8;ihdr[9]=6;
 fs.writeFileSync(file,Buffer.concat([sig,chunk('IHDR',ihdr),chunk('IDAT',zlib.deflateSync(raw,{level:9})),chunk('IEND',Buffer.alloc(0))]));
 return true;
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
const mediaRoot=path.join(site,'assets','dex-media');
fs.mkdirSync(mediaRoot,{recursive:true});
const oldManifest=path.join(site,'assets','media-data.js');
// Track old generated files. Remove stale generated thumbnails only after a successful new manifest.
const previous=new Set();
function collectPaths(value,out){
 if(typeof value==='string'&&/^assets\/dex-media\/[a-z0-9_.-]+\.png$/.test(value))out.add(value);
 else if(value&&typeof value==='object')for(const v of Object.values(value))collectPaths(v,out);
}
try{collectPaths(readAssigned(oldManifest,'HE_MEDIA'),previous);}catch{}
const result={ready:true,species:{},items:{},berries:{},balls:{},cards:{},mysteries:{},looks:{}};
const errors={png:0,unmatchedSpecies:0,unresolvedForms:0};
const shared=new Map();
function emitFrame(group,id,atlas,frame,cache=false,palette=null,maxSize=512){
 if(!atlas||!frame||!safe(id))return null;
 const label=String(id).split('-').map(norm).join('-');if(!label||!/^([a-z0-9]+-)*[a-z0-9]+$/.test(label))return null;
 const output=group+'-'+label+'.png',rel='assets/dex-media/'+output;
 try{
  const p=cache?(shared.get(atlas.png)||(()=>{const d=decode(atlas.png);shared.set(atlas.png,d);return d;})()):decode(atlas.png);
  if(!writeCrop(p,frame,path.join(mediaRoot,output),palette,maxSize))return null;
  return rel;
 }catch{errors.png++;return null;}
}
function exportFrame(group,id,atlas,frame,cache=false,maxSize=512){
 const rel=emitFrame(group,id,atlas,frame,cache,null,maxSize);
 if(rel)result[group][id]=rel;
 return !!rel;
}
function numericNames(n){return [...new Set([String(n),String(n).padStart(3,'0'),String(n).padStart(4,'0')])];}
function chooseFirst(atlas){
 const frames=atlas.frames;
 for(const k of ['0001','1','001','0','0000','000'])if(frames.has(k))return frames.get(k);
 return frames.values().next().value;
}
function findIconAtlases(dir,depth=0,out=[]){
 if(depth>5||!exists(dir))return out;
 for(const ent of fs.readdirSync(dir,{withFileTypes:true})){
  const p=path.join(dir,ent.name);
  if(ent.isDirectory()){if(!/^(back|shiny|variant|exp|\.git)$/i.test(ent.name))findIconAtlases(p,depth+1,out);continue;}
  if(!ent.isFile()||!safe(ent.name))continue;
  if(/pokemon[_-]?icons?(?:[_-]\d+v?)?\.json$/i.test(ent.name)||(/[/\\]pokemon(?:[/\\]|$)/i.test(dir)&&/^icons?(?:[_-]\d+v?)?\.json$/i.test(ent.name))){const a=loadAtlas(p);if(a)out.push({...a,variant:/v\.json$/i.test(ent.name)});}
 }
 return out;
}
// Resolve form keys from the actual balance definitions without executing game code.
const formsById=new Map(),formKeys=new Map();
const formEnum=program.getSourceFile(formEnumPath);
for(const n of formEnum?.statements||[])if(ts.isEnumDeclaration(n)&&n.name.text==='SpeciesFormKey'){
 for(const m of n.members){const v=checker.getConstantValue(m);if(typeof v==='string')formKeys.set(m.name.getText(formEnum).replace(/^["']|["']$/g,''),v);}
}
const readKey=n=>{
 if(!n)return null;
 if(ts.isStringLiteral(n)||ts.isNoSubstitutionTemplateLiteral(n))return n.text;
 if(ts.isPropertyAccessExpression(n)&&n.expression.getText()==='SpeciesFormKey')return formKeys.get(n.name.text)??null;
 return null;
};
const balance=path.join(game,'src','data','balance','pokemon-species.ts');
if(exists(balance)){
 const f=ts.createSourceFile(balance,fs.readFileSync(balance,'utf8'),ts.ScriptTarget.Latest,true);
 function visit(n){
  if(ts.isNewExpression(n)&&n.expression.getText(f)==='PokemonSpecies'&&n.arguments?.length){
   const id=n.arguments[0].getText(f).match(/^SpeciesId\.([A-Z0-9_]+)$/)?.[1];
   if(id)formsById.set(id,n.arguments.filter(a=>ts.isNewExpression(a)&&a.expression.getText(f)==='PokemonForm').map(a=>{
    const args=a.arguments||[],override=args[20],key=override&&override.kind!==ts.SyntaxKind.NullKeyword&&override.getText(f)!=='undefined'?readKey(override):readKey(args[1]);
    return {name:readKey(args[0]),key:typeof key==='string'&&/^[a-zA-Z0-9_-]*$/.test(key)?key:null};
   }));
  }
  ts.forEachChild(n,visit);
 }
 visit(f);
}
const variantRoot=path.join(pokemonRoot,'variant');
let master={};
try{master=JSON.parse(fs.readFileSync(path.join(variantRoot,'_masterlist.json'),'utf8').replace(/^\uFEFF/,''));}catch{}
function rgbaHex(value){
 const str=String(value).replace(/^(#|0x)/i,'');
 if(!/^(?:[0-9a-f]{6}|[0-9a-f]{8})$/i.test(str))return null;
 return (str.length===6?str+'ff':str).match(/../g).map(hex=>parseInt(hex,16));
}
function readPalette(base,v){
 try{
  const json=JSON.parse(fs.readFileSync(path.join(variantRoot,base+'.json'),'utf8').replace(/^\uFEFF/,'')),row=json[v];
  if(!row||typeof row!=='object'||Array.isArray(row))return null;
  const map=new Map();
  for(const [k,val] of Object.entries(row)){const from=rgbaHex(k),to=rgbaHex(val);if(!from||!to)return null;if(from.join(',')!==to.join(','))map.set(from.join(','),to);}
  return map.size?map:null;
 }catch{return null;}
}
const iconAtlases=findIconAtlases(imageRoot);
function spriteAtlas(base,folder=''){
 return loadAtlas(path.join(pokemonRoot,folder,base+'.json'));
}
function emitSprite(id,atlas,palette=null){
 if(!atlas)return null;
 return emitFrame('species',id,atlas,chooseFirst(atlas),false,palette);
}
function emitIcon(id,spriteNames,variant=false){
 for(const a of iconAtlases){
  if(a.variant!==variant)continue;
  const frame=spriteNames.map(x=>a.frames.get(x)).find(Boolean);
  if(frame){const src=emitFrame('species',id,a,frame,true);if(src)return src;}
 }
 return null;
}
function exportLooks(id,num,formIndex,key){
 const base=String(num)+(key?'-'+key:''),prefix=formIndex===0?id:id+'-f'+formIndex;
 const out={},names=numericNames(num).map(n=>n+(key?'-'+key:''));
 const normal=names.map(n=>spriteAtlas(n)).find(Boolean);
 let src=emitSprite(prefix,normal);
 if(src)out.normal={src,kind:'sprite'};
 else if((src=emitIcon(prefix,names)))out.normal={src,kind:'icon'};
 const set=master[base];
 const native=names.map(n=>spriteAtlas(n,'shiny')).find(Boolean);
 const shinyIcons=numericNames(num).map(n=>n+'s'+(key?'-'+key:''));
 for(const [v,look] of ['common','rare','epic'].entries()){
  const output=prefix+'-'+look,appearance=Array.isArray(set)?set[v]:undefined;
  let art=null,kind='sprite';
  if(appearance===2){
   art=emitSprite(output,spriteAtlas(base+'_'+(v+1),'variant'));kind='custom';
   if(!art){art=emitIcon(output,[base+'_'+(v+1)],true);if(art)kind='icon';}
  }else if(appearance===1){
   const palette=readPalette(base,v);
   if(palette){art=emitSprite(output,normal,palette);kind='palette';}
   if(!art){art=emitIcon(output,[base+'_'+(v+1)],true);if(art)kind='icon';}
  }
  if(art)out[look]={src:art,kind};
  else if(v>0&&out.common)out[look]={src:out.common.src,kind:'fallback'};
  else{
   art=emitSprite(output,native);kind='native';
   if(!art){art=emitIcon(output,shinyIcons);if(art)kind='icon';}
   if(art)out[look]={src:art,kind:v>0?'fallback':kind};
  }
 }
 return out;
}
for(const s of w.HE_DEX.species){
 const id=s.id,num=idByName.get(id);if(!safeName(id)||!safe(id)||!num){errors.unmatchedSpecies++;continue;}
 const actualForms=formsById.get(id),dataForms=s.forms||[],formLooks={};
 let keys=[];
 if(dataForms.length===0)keys=[''];
 else if(actualForms?.length===dataForms.length&&actualForms.every((f,i)=>f.name===dataForms[i].name))keys=actualForms.map(f=>f.key);
 else keys=dataForms.map(()=>null);
 for(const [i,key] of keys.entries()){
  if(key===null){errors.unresolvedForms++;continue;}
  const looks=exportLooks(id,num,i,key);
  if(Object.keys(looks).length)formLooks[i]=looks;
 }
 if(formLooks[0]?.normal)result.species[id]=formLooks[0].normal.src;
 else{
  // Preserve the base-list sprite even when a form-specific definition is unresolved.
  if(keys[0]===null){
   const x=exportLooks(id,num,0,'');
   if(x.normal){result.species[id]=x.normal.src;formLooks[0]={...x,normal:{...x.normal,kind:'baseFallback'}};}
  }else if(keys[0]){
   const normal=numericNames(num).map(n=>spriteAtlas(n)).find(Boolean);
   const src=emitSprite(id+'-base',normal)||emitIcon(id+'-base',numericNames(num));
   if(src)result.species[id]=src;
  }
 }
 if(Object.keys(formLooks).length)result.looks[id]=formLooks;
 if(!result.species[id])errors.unmatchedSpecies++;
}
const itemAtlas=loadAtlas(path.join(imageRoot,'items.json')),factoryIcon=new Map();
const defsPath=path.join(game,'src','modifier','modifier-type.ts');
if(exists(defsPath)){
 const defs=ts.createSourceFile(defsPath,fs.readFileSync(defsPath,'utf8'),ts.ScriptTarget.Latest,true);
 function find(n,p){if(p(n))return n;let r;ts.forEachChild(n,c=>{if(!r)r=find(c,p);});return r;}
 const reg=find(defs,n=>ts.isVariableDeclaration(n)&&n.name.getText(defs)==='modifierTypeInitObj')?.initializer;
 const obj=reg&&ts.isCallExpression(reg)&&reg.arguments[0];
 if(obj&&ts.isObjectLiteralExpression(obj))for(const p of obj.properties){
  if(!ts.isPropertyAssignment(p))continue;
  const id=p.name.getText(defs).replace(/["']/g,'');
  let icon=null;
  const exact=find(p,n=>ts.isNewExpression(n)&&n.arguments?.length>=2&&ts.isStringLiteral(n.arguments[0])&&ts.isStringLiteral(n.arguments[1])&&n.arguments[0].text===('modifierType:ModifierType.'+id));
  if(exact)icon=exact.arguments[1].text;
  const ball=find(p,n=>ts.isNewExpression(n)&&n.expression.getText(defs)==='AddPokeballModifierType'&&n.arguments?.length&&ts.isStringLiteral(n.arguments[0]));
  if(ball)icon=ball.arguments[0].text;
  if(icon&&safe(icon))factoryIcon.set(norm(id),icon);
 }
}
function itemFrame(keys){
 if(!itemAtlas)return null;
 for(const key of keys.filter(Boolean)){if(!safe(key))continue;const f=itemAtlas.frames.get(key);if(f)return f;}
 return null;
}
if(itemAtlas){
 for(const r of w.HE_LOCALE.items){const id=r.id;exportFrame('items',id,itemAtlas,itemFrame([factoryIcon.get(norm(id)),snake(id),id]),true);}
 for(const r of w.HE_LOCALE.berries){const id=r.id;exportFrame('berries',id,itemAtlas,itemFrame([snake(id)+'_berry','berry_'+snake(id),snake(id)]),true);}
 for(const r of w.HE_LOCALE.balls){const id=r.id;exportFrame('balls',id,itemAtlas,itemFrame([factoryIcon.get(norm(id)),snake(id),id]),true);}
}
// Repair class-based item aliases and restore the verified common item descriptions.
try{
 const itemTools=require('./export-items.cjs');
 const summary=itemTools.syncItems({game,site,locale:w.HE_LOCALE,result});
 itemTools.writeAssigned(path.join(site,'assets','locale-data.js'),'HE_LOCALE',w.HE_LOCALE);
 console.log('Item wiki export complete: '+JSON.stringify(summary));
}catch(e){console.warn('Item wiki export skipped: '+e.message);}
// Reuse the card-only exporter so subsequent full exports retain correct card mappings.
try{
 const cardTools=require('./export-cards.cjs');
 const summary=cardTools.syncCards({game,site,locale:w.HE_LOCALE,result,ts});
 cardTools.writeAssigned(path.join(site,'assets','locale-data.js'),'HE_LOCALE',w.HE_LOCALE);
 console.log('Trainer Card export complete: '+JSON.stringify(summary));
}catch(e){
 console.warn('Card export skipped: '+e.message);
 // Preserve the earlier validated card links when a local card file is missing.
 try{const old=readAssigned(oldManifest,'HE_MEDIA');result.cards=old.cards||{};}catch{}
}
// Preserve or refresh released mystery monster images during a full image export.
try{
 const summary=require('./export-mystery.cjs').syncMysteries({game,site,result});
 console.log('Mystery Monster export complete: '+JSON.stringify(summary));
}catch(e){
 console.warn('Mystery monster export skipped: '+e.message);
 try{result.mysteries=readAssigned(oldManifest,'HE_MEDIA').mysteries||{};}catch{}
}
result.counts=Object.fromEntries(['species','items','berries','balls','cards','mysteries'].map(k=>[k,Object.keys(result[k]).length]));
for(const look of ['common','rare','epic']){
 const entries=Object.values(result.looks).flatMap(forms=>Object.values(forms)).map(v=>v[look]).filter(Boolean);
 result.counts[look]=entries.filter(x=>x.kind!=='fallback').length;
 result.counts[look+'Fallback']=entries.filter(x=>x.kind==='fallback').length;
}
fs.writeFileSync(oldManifest,'window.HE_MEDIA = '+JSON.stringify(result)+';\n','utf8');
const current=new Set();collectPaths(result,current);
for(const rel of previous)if(!current.has(rel)){const file=path.join(site,...rel.split('/'));if(exists(file))fs.unlinkSync(file);}
console.log('Image export complete: '+JSON.stringify(result.counts));
console.log('Unmatched species: '+errors.unmatchedSpecies+'; unresolved form keys: '+errors.unresolvedForms+'; unsupported/invalid PNG frames: '+errors.png);
console.log('Generated images: '+mediaRoot);
console.log('Refresh index.html. Shiny fallback entries are labeled; counts include separately matched forms.');
if(!result.counts.cards)console.log('No exact Trainer Card art match. Send the local trainer card asset paths and any atlas metadata.');

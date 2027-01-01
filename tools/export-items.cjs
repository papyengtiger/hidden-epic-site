'use strict';
// Wiki item-only sync: verified public data from provided game definitions.
// Only use the original local game assets; preserve unrelated images and data.
const fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib');
const exists=f=>fs.existsSync(f);
const data=require('./item-wiki-data.json');
function readAssigned(file,key){const s=fs.readFileSync(file,'utf8').replace(/^\uFEFF/,'').trim(),prefix='window.'+key+' = ';if(!s.startsWith(prefix)||!s.endsWith(';'))throw Error('Invalid website data: '+path.basename(file));return JSON.parse(s.slice(prefix.length,-1));}
function writeAssigned(file,key,value){const tmp=file+'.item-tmp-'+process.pid;try{fs.writeFileSync(tmp,'window.'+key+' = '+JSON.stringify(value)+';\n','utf8');fs.renameSync(tmp,file);}finally{if(exists(tmp))fs.unlinkSync(tmp);}}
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
const imageRel=/^assets\/dex-media\/[a-z0-9_.-]+\.png$/;
function syncItems({game,site,locale,result}){
 if(!Array.isArray(locale.items))throw Error('Website item list missing.');
 const privateTerms=process.env.HE_PRIVATE_EXCLUDES?fs.readFileSync(process.env.HE_PRIVATE_EXCLUDES,'utf8').replace(/^\uFEFF/,'').split(/\r?\n/).map(x=>x.trim().toLowerCase()).filter(Boolean):[];
 const safe=s=>!privateTerms.some(x=>JSON.stringify(s).toLowerCase().includes(x));
 const imageRoot=path.join(game,'assets','images'),mediaDir=path.join(site,'assets','dex-media'),atlas=loadAtlas(path.join(imageRoot,'items.json'));
 let pixels=null; if(atlas)try{pixels=decode(atlas.png);}catch(e){console.warn('Item atlas unavailable: '+e.message);}
 fs.mkdirSync(mediaDir,{recursive:true});
 const images={...result.items},stillMissing=[],fallbacks=[];
 let updated=0,targetItems=0,matched=0,added=0;
 const norm=s=>s.toLowerCase().replace(/[^a-z0-9]/g,'');
 // Current game uses DARKRANITE; support the old spelling only if the installed enum requires it.
 const formEnum=path.join(game,'src','enums','form-change-item.ts');
 let darkId='DARKRANITE';
 if(exists(formEnum)){
  const source=fs.readFileSync(formEnum,'utf8').replace(/\/\*[\s\S]*?\*\//g,'').replace(/\/\/[^\r\n]*/g,'');
  if(/\bDAKRANITE\b/.test(source)&&!/\bDARKRANITE\b/.test(source))darkId='DAKRANITE';
 }
 const legacyId=darkId==='DARKRANITE'?'DAKRANITE':'DARKRANITE';
 const old=locale.items.find(x=>x.id===legacyId);
 if(old&&!locale.items.some(x=>x.id===darkId))old.id=darkId;
 const darkRow=locale.items.find(x=>x.id===darkId);
 if(darkRow){
  if(darkId==='DAKRANITE')darkRow.key='DARKRANITE';
  else if(darkRow.key==='DARKRANITE'||darkRow.key==='DAKRANITE')delete darkRow.key;
 }
 for(const r of locale.items){
  const original=r.id==='DAKRANITE'?'DARKRANITE':r.id;
  const d=data.descriptions[original],targets=data.targets[original];
  if(d&&safe(d)&&!r.desc){updated++;r.desc=d;}
  if(targets){r.itemTargets=targets.filter(safe);if(r.itemTargets.length)targetItems++;}
  const keys=original==='DARKRANITE'?[darkId.toLowerCase(),legacyId.toLowerCase()]:data.icons[original];
  if(!keys||!safe(r.id))continue;
  const had=typeof images[r.id]==='string'&&imageRel.test(images[r.id])&&exists(path.join(site,images[r.id]));
  let found=false;
  const name='items-'+norm(r.id)+'.png',file=path.join(mediaDir,name),rel='assets/dex-media/'+name;
  for(const key of keys){
   if(!/^[a-z0-9_.-]+$/i.test(key)||!safe(key))continue;
   const fr=atlas?.frames.get(key);
   if(fr&&pixels){
    try{writeCrop(pixels,fr,file);found=true;break;}catch(e){console.warn('Could not crop '+r.id+': '+e.message);}
   }
   // Exact standalone asset only; do not substitute another item's artwork.
   const standalone=path.join(imageRoot,'items',key.replace(/\.(png|webp)$/i,'')+'.png');
   if(exists(standalone))try{const info=pngInfo(standalone);if(info.width>0&&info.height>0&&info.width<=2048&&info.height<=2048){fs.copyFileSync(standalone,file);found=true;break;}}catch{}
  }
  if(found){images[r.id]=rel;matched++;if(!had)added++;}
  else if(!had)stillMissing.push(r.id);
  if(original==='DARKRANITE'&&found)delete images[legacyId];
 }
 result.items=images;result.counts={...result.counts,items:Object.keys(images).length};if(matched)result.ready=true;
 // Report unresolved art by the public item ID, not by any unrelated asset found locally.
 return {descriptions:updated,targetItems,matchedIcons:matched,newIcons:added,unmatchedIcons:stillMissing,totalItemImages:result.counts.items};
}
function main(){
 const arg=process.argv[2];if(!arg)throw Error('Usage: node tools/export-items.cjs <game-project-path>');
 const game=path.resolve(arg),site=path.resolve(__dirname,'..');
 const lp=path.join(site,'assets','locale-data.js'),mp=path.join(site,'assets','media-data.js');
 const locale=readAssigned(lp,'HE_LOCALE'),result=readAssigned(mp,'HE_MEDIA');
 const summary=syncItems({game,site,locale,result});
 writeAssigned(lp,'HE_LOCALE',locale);writeAssigned(mp,'HE_MEDIA',result);
 console.log('Item wiki export complete: '+JSON.stringify(summary));
 console.log('Existing species, shiny, cards, berries and balls preserved. Refresh index.html.');
}
module.exports={syncItems,writeAssigned};
if(require.main===module)try{main();}catch(e){console.error(e.message);process.exitCode=1;}

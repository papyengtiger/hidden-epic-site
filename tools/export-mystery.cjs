'use strict';
// Export only the explicitly released mystery monsters listed in mystery-data.js.
// No game source execution, network requests or unreleased asset discovery.
const fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib');
const exists=f=>fs.existsSync(f);
function readAssigned(file,key){const s=fs.readFileSync(file,'utf8').replace(/^\uFEFF/,'').trim(),prefix='window.'+key+' = ';if(!s.startsWith(prefix)||!s.endsWith(';'))throw Error('Invalid website data: '+path.basename(file));return JSON.parse(s.slice(prefix.length,-1));}
function writeAssigned(file,key,value){const tmp=file+'.mystery-tmp-'+process.pid;try{fs.writeFileSync(tmp,'window.'+key+' = '+JSON.stringify(value)+';\n','utf8');fs.renameSync(tmp,file);}finally{if(exists(tmp))fs.unlinkSync(tmp);}}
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
  return frames.size?{png,frames,size:tex.size||o.meta?.size}:null;
 }catch{return null;}
}
function syncMysteries({game,site,result}){
 const data=readAssigned(path.join(site,'assets','mystery-data.js'),'HE_MYSTERY');
 const entries=data.entries.filter(x=>!x.hidden&&/^[A-Z0-9_]+$/.test(x.id)&&Array.isArray(x.spriteKeys));
 const root=path.join(game,'assets','images'),media=path.join(site,'assets','dex-media');
 if(!exists(root))throw Error('Game assets/images not found.');
 const keys=new Set(entries.flatMap(x=>x.spriteKeys).filter(x=>/^[a-z0-9_-]+$/.test(x)));
 const candidates=new Map();
 function walk(dir,depth=0){
  if(depth>8)return;
  for(const e of fs.readdirSync(dir,{withFileTypes:true})){
   const p=path.join(dir,e.name);
   if(e.isDirectory()){
    if(!e.name.startsWith('.')&&!/^(back|shiny|variant|exp|battle[_-]?anims)$/i.test(e.name))walk(p,depth+1);
   }else if(e.isFile()&&/\.json$/i.test(e.name)){
    const key=e.name.slice(0,-5).toLowerCase();
    if(keys.has(key)){const list=candidates.get(key)||[];list.push(p);candidates.set(key,list);}
   }
  }
 }
 walk(root);
 fs.mkdirSync(media,{recursive:true});
 const previous={...result.mysteries},images={},missing=[];
 for(const row of entries){
  let resolved=false;
  for(const key of row.spriteKeys){
   const matches=candidates.get(key)||[];
   const preferred=matches.filter(p=>/mystery[-_ ]?monsters?/i.test(path.dirname(p)));
   const selected=preferred.length===1?preferred[0]:matches.length===1?matches[0]:null;
   if(!selected)continue;
   const a=loadAtlas(selected),f=a?.frames.get('0001')||a?.frames.get('1');
   if(!a||!f)continue;
   try{
    const pixels=decode(a.png),frame={...f};
    if(a.size&&a.size.w&&a.size.h&&(a.size.w!==pixels.width||a.size.h!==pixels.height)){
     const x=pixels.width/a.size.w,y=pixels.height/a.size.h;
     if(x!==y||!Number.isFinite(x)||x<=0)throw Error('Atlas size and PNG dimensions differ');
     for(const k of ['x','y','w','h'])frame[k]*=x;
    }
    const filename='mysteries-'+row.id.toLowerCase().replace(/_/g,'-')+'.png';
    if(!writeCrop(pixels,frame,path.join(media,filename),null,2048))continue;
    images[row.id]='assets/dex-media/'+filename;resolved=true;break;
   }catch(err){console.warn('Could not read '+row.id+': '+err.message);}
  }
  if(!resolved){
   const old=previous[row.id];
   if(typeof old==='string'&&/^assets\/dex-media\/mysteries-[a-z0-9-]+\.png$/.test(old)&&exists(path.join(site,old)))images[row.id]=old;
   else missing.push(row.id);
  }
 }
 result.mysteries=images;result.counts={...result.counts,mysteries:Object.keys(images).length};if(Object.keys(images).length)result.ready=true;
 return {registered:entries.length,images:Object.keys(images).length,unmatched:missing,placeholder:1};
}
function main(){
 const arg=process.argv[2];if(!arg)throw Error('Usage: node tools/export-mystery.cjs <game-project-path>');
 const site=path.resolve(__dirname,'..'),game=path.resolve(arg),manifest=path.join(site,'assets','media-data.js');
 const result=readAssigned(manifest,'HE_MEDIA'),summary=syncMysteries({game,site,result});
 writeAssigned(manifest,'HE_MEDIA',result);
 console.log('Mystery Monster export complete: '+JSON.stringify(summary));
 console.log('Existing item, card and Pokemon image links preserved. Refresh index.html.');
}
module.exports={syncMysteries};
if(require.main===module)try{main();}catch(e){console.error(e.message);process.exitCode=1;}

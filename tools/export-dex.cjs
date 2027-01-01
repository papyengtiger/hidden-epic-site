// No dependencies. node tools/export-dex.cjs "C:\\Game\\pokerogue-hidden-epic"
// Also accepts explicit species-file and egg-moves-file paths.
const fs = require('node:fs');
const path = require('node:path');
const root = process.argv[2];
if(!root){ console.error('Usage: node tools/export-dex.cjs <game-project> OR <species-file> <egg-moves-file>'); process.exit(1); }
const speciesFile = process.argv[3] ? root : path.join(root,'src','data','balance','pokemon-species.ts');
const eggsFile = process.argv[3] || path.join(root,'src','data','balance','egg-moves.ts');
const src=fs.readFileSync(speciesFile,'utf8'), eggs=fs.readFileSync(eggsFile,'utf8');
const terms=process.env.HE_PRIVATE_EXCLUDES?fs.readFileSync(process.env.HE_PRIVATE_EXCLUDES,'utf8').replace(/^\uFEFF/,'').split(/\r?\n/).map(s=>s.trim().toLowerCase()).filter(Boolean):[];
const safe=v=>!terms.some(s=>JSON.stringify(v).toLowerCase().includes(s));
const numeric=/^-?\d+(?:\.\d+)?$/;
const split=s=>s.match(/"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[^,]+/g)?.map(x=>x.trim()).filter(Boolean)||[];
// Use only the flat constructor prefix; no evaluation of source code.
function readStats(a,offset){
  const t=a.slice(offset,offset+2).map(s=>s==='null'?null:s?.replace(/^PokemonType\./,''));
  const abilities=a.slice(offset+4,offset+7).map(s=>s?.replace(/^AbilityId\./,''));
  const ns=a.slice(offset+7,offset+14);
  if(t.length!==2 || !t[0] || abilities.length!==3 || !ns.every(n=>numeric.test(n)) || ns.length!==7) return null;
  return {types:t.filter(Boolean),abilities,bst:+ns[0],stats:ns.slice(1).map(Number)};
}
const species=[]; let current=null; let skipped=0;
for (const line of src.split(/\r?\n/)){
  const sp=line.match(/new PokemonSpecies\((.*)/);
  if(sp){
    const a=split(sp[1]); const id=a[0]?.match(/^SpeciesId\.(\w+)$/)?.[1];
    const data=readStats(a,6);
    if(!id||!data){skipped++;current=null;continue;}
    current={id,gen:+a[1]||null,...data,forms:[]}; if(!safe(current)){current=null;continue;} species.push(current); continue;
  }
  const fm=line.match(/new PokemonForm\((.*)/);
  if(fm&&current){
    const a=split(fm[1]);const name=a[0]?.replace(/^["']|["']$/g,'');const data=readStats(a,2);
    if(name&&data&&safe({name,...data})) current.forms.push({name,...data});
  }
}
const match=eggs.match(/\/\/ BEGIN BASE EGG MOVES([\s\S]*?)\/\/ END BASE EGG MOVES/);
const eggMap={},publicSpecies=new Set(species.map(s=>s.id));
for(const m of (match?.[1]||'').matchAll(/\[SpeciesId\.(\w+)\]\s*:\s*\[([^\]]*)\]/g)){
  if(publicSpecies.has(m[1])&&safe(m[1]))eggMap[m[1]]=[...m[2].matchAll(/MoveId\.(\w+)/g)].map(x=>x[1]).filter(safe);
}
const abilityIds=[...new Set(species.flatMap(s=>[...s.abilities,...s.forms.flatMap(f=>f.abilities)]))].filter(x=>x!=='NONE'&&safe(x)).sort();
const moveIds=[...new Set([...eggs.matchAll(/MoveId\.(\w+)/g)].map(m=>m[1]))].filter(x=>x!=='NONE'&&safe(x)).sort();
const data={generatedFrom:'pokemon-species.ts / egg-moves.ts',species,eggMap,abilityIds,moveIds,skipped};
if(!species.length||!Object.keys(eggMap).length) throw new Error('No records parsed: inspect source format.');
fs.writeFileSync(path.join(__dirname,'..','assets','dex-data.js'),'window.HE_DEX = '+JSON.stringify(data)+';\n','utf8');
console.log(JSON.stringify({species:species.length,forms:species.reduce((n,s)=>n+s.forms.length,0),eggSpecies:Object.keys(eggMap).length,abilities:abilityIds.length,moves:moveIds.length,skipped}));

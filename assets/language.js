(() => {
  'use strict';
  const params=new URLSearchParams(location.search);
  let saved;
  try{saved=localStorage.getItem('he-site-language');}catch{}
  const valid=v=>v==='ko'||v==='en';
  const language=valid(params.get('lang'))?params.get('lang'):valid(saved)?saved:(/^ko(?:-|$)/i.test(navigator.language||'ko')?'ko':'en');
  window.HE_LANG=language;
  document.documentElement.lang=language;
  try{localStorage.setItem('he-site-language',language);}catch{}
  const select=document.getElementById('site-language');
  select.value=language;
  select.addEventListener('change',()=>{
    const next=select.value;if(!valid(next))return;
    const url=new URL(location.href);url.searchParams.set('lang',next);
    try{localStorage.setItem('he-site-language',next);}catch{}
    location.assign(url.href);
  });
  if(language!=='en')return;
  const translate=(v,dict)=>{const key=v.trim();return Object.hasOwn(dict,key)?v.slice(0,v.indexOf(key))+dict[key]+v.slice(v.indexOf(key)+key.length):v;};
  const ui=window.HE_UI_EN||{};
  const walker=document.createTreeWalker(document.documentElement,NodeFilter.SHOW_TEXT);
  for(let node;node=walker.nextNode();){
    if(node.parentElement?.closest('script,style'))continue;
    node.nodeValue=translate(node.nodeValue,ui);
  }
  for(const el of document.querySelectorAll('[aria-label],[placeholder],meta[name="description"]')){
    for(const attr of ['aria-label','placeholder','content'])if(el.hasAttribute(attr))el.setAttribute(attr,translate(el.getAttribute(attr),ui));
  }
  const content=window.HE_CONTENT_TEXT_EN||{},data=window.HE_LOCALE_EN||{};
  const clean=id=>String(id||'').replace(/([a-z0-9])([A-Z])/g,'$1 $2').replace(/_/g,' ').toLowerCase().replace(/\b\w/g,c=>c.toUpperCase());
  const korean=/[가-힣]/;
  const types={NORMAL:'Normal',FIRE:'Fire',WATER:'Water',ELECTRIC:'Electric',GRASS:'Grass',ICE:'Ice',FIGHTING:'Fighting',POISON:'Poison',GROUND:'Ground',FLYING:'Flying',PSYCHIC:'Psychic',BUG:'Bug',ROCK:'Rock',GHOST:'Ghost',DRAGON:'Dragon',DARK:'Dark',STEEL:'Steel',FAIRY:'Fairy',STELLAR:'Stellar',MYSTERY:'Mystery'};
  const groupNames={'일반 도구':'General items','종족 전용 도구':'Species-specific items','전투 보조':'Battle support','날씨':'Weather','필드':'Terrain','타입 강화':'Type boosters','전용 Z크리스탈':'Exclusive Z-Crystals','육성':'Training','진화':'Evolution','폼 변화':'Form change'};
  const cardCategory={BATTLE:'Battle',GROWTH:'Growth',FRIENDSHIP:'Friendship',FRIEND:'Friendship',EPIC:'Epic'};
  function localize(value){
    if(typeof value==='string')return content[value]??(korean.test(value)?'Korean source (translation pending): '+value:value);
    if(Array.isArray(value))return value.map(localize);
    if(value&&typeof value==='object')return Object.fromEntries(Object.entries(value).map(([k,v])=>[k,localize(v)]));
    return value;
  }
  window.HE_LOCALIZE_DATA=(C,N,L,R,coupons)=>{
    const speciesEnglishByKorean=new Map();
    for(const g of ['species','abilities','moves'])for(const id of Object.keys(N[g]||{}))N[g][id]=clean(id);
    for(const [id,original] of Object.entries(L.species)){
      const translated=data.species?.[id]||clean(id);
      speciesEnglishByKorean.set(original,translated);L.species[id]=translated;
    }
    Object.assign(N.types,types);
    const contentEN=localize(C);
    Object.assign(C,contentEN);
    for(const c of coupons){c.name=localize(c.name);for(const r of c.rewards)r.name=localize(r.name);}
    for(const group of ['abilities','moves','items','berries','balls','cards','strategies']){
      for(const row of L[group]){
        const translated=data[group]?.[row.id]||{};
        row.koName=row.name;row.koDesc=group==='items'?(R.items[row.id]?.description||row.desc):row.desc;
        row.name=translated.name||(row.id==='gsBall'?'GS Ball':clean(row.id));
        // Translation files are still in progress. Keep the current Korean text
        // separately so an unavailable English description is never fabricated.
        row.desc=window.HE_MANUAL_DESC_EN?.[row.koDesc]||((row.koDesc===row.desc)?translated.desc:'')||'';
        if(row.group)row.group=groupNames[row.group]||(group==='cards'?(cardCategory[row.category]||clean(row.category))+' card · '+clean(row.tier)+' tier':row.group);
        if(Array.isArray(row.itemTargets))row.itemTargets=row.itemTargets.map(text=>{
          const result=text.replace(/추가 진화 조건 있음/g,'Additional evolution conditions apply').replace(/[가-힣]+/g,word=>speciesEnglishByKorean.get(word)||word);
          return korean.test(result)?'Korean source: '+result:result;
        });
      }
    }
  };
})();

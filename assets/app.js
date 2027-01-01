(() => {
  'use strict';
  const EN=window.HE_LANG==='en',T=(ko,en)=>EN?en:ko;
  const C=window.HE_CONTENT,D=window.HE_DEX,N=window.HE_NAMES, L=window.HE_LOCALE, B=window.HE_COMBAT, R=window.HE_REFERENCE, G=window.HE_GROWTH, M=window.HE_MEDIA||{}, coupons=window.HE_COUPONS;
  if(!C||!D||!N||!coupons||!L||!B||!R||!G)throw new Error('Required site data is missing');
  for(const group of ['abilities','moves']){
    const rows=L[group],byId=new Map(rows.map(x=>[x.id,x])),byKey=new Map(rows.filter(x=>x.key).map(x=>[x.key,x])),used=new Set();
    L[group]=B[group].map(combat=>{
      const match=byId.get(combat.id)||byKey.get(combat.key);
      if(match)used.add(match);
      return {...(match||{name:null,desc:'',referenced:false}),id:combat.id,key:combat.key,combat};
    }).concat(rows.filter(x=>!used.has(x)));
  }
  for(const [id,row] of Object.entries(G.itemDetails))R.items[id]={...R.items[id],...row};
  for(const row of L.items)if(R.items[row.id]?.description&&!EN)row.desc=R.items[row.id].description;
  if(EN)window.HE_LOCALIZE_DATA(C,N,L,R,coupons);
  Object.assign(N.species,L.species);
  for(const group of ['abilities','moves'])for(const r of L[group])if(r.name)N[group][r.id]=r.name;
  for(const m of C.modes){const key={CLASSIC:'classic',ANOTHER:'another'}[m.en];if(!EN&&key&&L.modes[key])m.name=L.modes[key];}
  L.mysteries=window.HE_MYSTERY?.entries||[];
  if(EN)for(const row of L.mysteries)if(!row.hidden&&row.name)row.name=row.originalName||row.id;
  const localeTabs=['abilities','moves','items','berries','balls','cards','strategies','mysteries'];
  const collection=Object.fromEntries(localeTabs.map(k=>[k,new Map(L[k].map(x=>[x.id,x]))]));
  const couponItemNames={GOLDEN_EXP_CHARM:'황금경험치부적',GOLDEN_EGG:'황금알',LUCKY_EGG:'행복의알',SHINY_CHARM:'빛나는부적',MARK_CHARM:'증표부적'};
  for(const c of coupons)for(const r of c.rewards)for(const [key,old] of Object.entries(couponItemNames))if(r.name===old&&collection.items.get(key)?.name)r.name=collection.items.get(key).name;
  const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const clean=id=>String(id||'').replace(/_/g,' ').toLowerCase().replace(/\b\w/g,c=>c.toUpperCase());
  const name=(type,id)=>N[type]?.[id] || clean(id);
  const fmt=n=>new Intl.NumberFormat((EN?'en-US':'ko-KR')).format(n);
  const chips=(ids,group)=>ids.map(x=>`<span class="chip" title="${esc(x)}">${esc(name(group,x))}</span>`).join('');
  const typeTags=types=>types.map(t=>`<span class="type" data-type="${esc(t)}">${esc(name('types',t))}</span>`).join('');
  $$('[data-link]').forEach(a=>{ const url=C.links[a.dataset.link]; if(url) a.href=url; });
  $('#modes').innerHTML=C.modes.map(m=>`<article class="mode-card"><span class="en">${esc(m.en)}</span><h3>${esc(m.name)}</h3><div class="floor">${fmt(m.floor)}${T("<small>층</small></div><p>","<small>floors</small></div><p>")}${esc(m.desc)}</p></article>`).join('');
  const latest=C.updates[0];
  if(latest){
    $('.hero-status').lastChild.nodeValue=T(' 공개 베타 · ',' Public beta · ')+C.updated+T(' 기준','');
    $('.latest-strip .tiny').textContent=T('최신 업데이트 · ','Latest update · ')+latest.date;
    $('.latest-strip h2').textContent=latest.title;
    $('.latest-strip p').textContent=latest.points[0]||'';
  }
  $('#timeline').innerHTML=C.updates.map(u=>`<article class="update-entry"><time datetime="${u.date.replaceAll('.','-')}">${esc(u.date)}</time><h2>${esc(u.title)}</h2><ul>${u.points.map(p=>`<li>${esc(p)}</li>`).join('')}</ul></article>`).join('');
  const menu=$('#menu-toggle'), nav=$('#navigation');
  function setMenu(open){menu.setAttribute('aria-expanded',String(open));menu.setAttribute('aria-label',open?T("메뉴 닫기","Close menu"):T("메뉴 열기","Open menu"));nav.classList.toggle('open',open);}
  menu.addEventListener('click',()=>setMenu(!nav.classList.contains('open')));
  nav.addEventListener('click',e=>{if(e.target.closest('a'))setMenu(false);});
  const routeNames={home:T("홈","Home"),guide:T("게임 가이드","Game Guide"),dex:T("도감","Encyclopedia"),types:T("타입 상성표","Type Chart"),updates:T("패치노트","Patch Notes"),coupons:T("쿠폰","Coupons"),download:T("다운로드","Download")};
  let route='home';
  function renderRoute(){
    const [page,sub]=location.hash.slice(1).split('/');
    if(page==='main') { $('#main').focus(); return; }
    route=Object.hasOwn(routeNames,page)?page:'home';
    $$('[data-view]').forEach(s=>s.hidden=s.dataset.view!==route);
    $$('[data-nav]').forEach(a=>{const active=a.dataset.nav===route;a.classList.toggle('active',active);if(active)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');});
    document.title=(route==='home'?'Hidden Epic':routeNames[route]+' | Hidden Epic')+T(" · 탐사대 기록보관소"," · Expedition Archive");
    const status=$('#site-status');
    status.hidden=true;status.textContent='';
    try{
      if(route==='guide')renderGuide(sub||'start');
      if(route==='dex')setTab(['species','passives',...localeTabs].includes(sub)?sub:'species',false);
      if(route==='types')renderTypeChart();
    }catch(error){
      console.error(T("[Hidden Epic] 페이지 표시 오류:","[Hidden Epic] Page rendering error:"),error);
      status.textContent=T("페이지를 표시하는 중 오류가 발생했습니다. F12 콘솔의 오류를 확인하거나 홈페이지 통합판을 다시 압축 해제해 주세요.","Could not render this page. Check the browser console or reinstall the complete website package.");
      status.hidden=false;
      if(route==='dex')$('#dex-results').textContent=T("도감 데이터 표시 실패","Could not display encyclopedia data.");
    }
    setMenu(false);if($('#dex-dialog').open)$('#dex-dialog').close();
    window.scrollTo(0,0);
  }
  // Guide: article IDs are stable linkable hash routes.
  const groups=[...new Set(C.guides.map(g=>g.group))];
  $('#guide-nav').innerHTML=groups.map(g=>`<div class="guide-group">${esc(g)}</div>${C.guides.filter(x=>x.group===g).map(x=>`<a class="guide-link" data-guide="${x.id}" href="#guide/${x.id}">${esc(x.title)}</a>`).join('')}`).join('')+T("<div class=\"guide-group\">비교 및 참고</div><a class=\"guide-link\" data-guide=\"compare\" href=\"#guide/compare\">본가·원본·히든에픽</a>","<div class=\"guide-group\">Comparison & references</div><a class=\"guide-link\" data-guide=\"compare\" href=\"#guide/compare\">Main series · PokéRogue · Hidden Epic</a>");
  function renderGuide(id){
    if(id==='compare'){
      $('#guide-content').innerHTML=`${T("<h2>본가·원본 포켓로그·히든에픽 비교</h2><p class=\"lead\">본가는 전통적인 육성형 RPG 작품을 기준으로 요약했습니다. 작품별로 세부 규칙이 다릅니다.</p><div class=\"table-scroll\" tabindex=\"0\" aria-label=\"가로로 스크롤 가능한 비교표\"><table class=\"comparison\"><thead><tr><th>항목</th><th>포켓몬 본가</th><th>원본 포켓로그</th><th>히든에픽</th></tr></thead><tbody>","<h2>Main series vs. PokéRogue vs. Hidden Epic</h2><p class=\"lead\">The main-series column summarizes traditional training RPGs. Details vary by title.</p><div class=\"table-scroll\" tabindex=\"0\" aria-label=\"Horizontally scrollable comparison\"><table class=\"comparison\"><thead><tr><th>Feature</th><th>Pokémon main series</th><th>Original PokéRogue</th><th>Hidden Epic</th></tr></thead><tbody>")}${C.comparisons.map(row=>`<tr><th scope="row">${esc(row[0])}</th>${row.slice(1).map(x=>`<td>${esc(x)}</td>`).join('')}</tr>`).join('')}${T("</tbody></table></div><p class=\"sources\">참고: <a href=\"","</tbody></table></div><p class=\"sources\">References: <a href=\"")}${C.links.mainline}${T("\" target=\"_blank\" rel=\"noopener\">본가 스칼렛 공식 소개</a> · <a href=\"","\" target=\"_blank\" rel=\"noopener\">Official Pokémon Scarlet overview</a> · <a href=\"")}${C.links.original}${T("\" target=\"_blank\" rel=\"noopener\">원본 포켓로그 가이드</a> · <a href=\"","\" target=\"_blank\" rel=\"noopener\">Original PokéRogue guide</a> · <a href=\"")}${C.links.originalDiff}${T("\" target=\"_blank\" rel=\"noopener\">원본 차이점 위키</a></p>","\" target=\"_blank\" rel=\"noopener\">Original differences wiki</a></p>")}`;
    } else {
      const g=C.guides.find(x=>x.id===id)||C.guides[0];id=g.id;
      $('#guide-content').innerHTML=`<p class="kicker">${esc(g.group)}</p><h2>${esc(g.title)}</h2><p class="lead">${esc(g.lead)}${T("</p><h3>이용 안내</h3><ul>","</p><h3>How it works</h3><ul>")}${g.points.map(p=>`<li>${esc(p)}</li>`).join('')}${T("</ul><div class=\"notice\"><p>세부 확률·보정 수치와 예외 규칙은 최신 게임 내 설명을 우선해 주세요.</p></div><a class=\"button secondary\" href=\"#dex/species\">도감에서 데이터 찾아보기 →</a>","</ul><div class=\"notice\"><p>For exact probabilities, modifiers and exceptions, consult the latest in-game descriptions.</p></div><a class=\"button secondary\" href=\"#dex/species\">Browse the encyclopedia →</a>")}`;
    }
    if(id==='growth')$('#guide-content').insertAdjacentHTML('beforeend',candyTable());
    $$('[data-guide]').forEach(a=>a.classList.toggle('active',a.dataset.guide===id));
  }
  const state={tab:'species',query:'',type:'',category:'',sort:'default',page:1};
  const PAGE=24;
  const bySpecies=new Map(D.species.map(s=>[s.id,s]));
  const abilityUsers=new Map(),moveUsers=new Map(),passiveUsers=new Map(),familyPassiveUsers=new Map(),hatchUsers=new Map();
  for(const [id,rows] of Object.entries(R.passives))for(const ab of new Set(Object.values(rows).flat())){if(!passiveUsers.has(ab))passiveUsers.set(ab,[]);passiveUsers.get(ab).push(id);}
  for(const s of D.species){
    for(const ab of new Set([...s.abilities,...s.forms.flatMap(f=>f.abilities)])){if(ab==='NONE')continue;if(!abilityUsers.has(ab))abilityUsers.set(ab,[]);abilityUsers.get(ab).push(s.id);}
  }
  for(const s of D.species){
    for(const ab of new Set(Object.values(R.passives[G.roots[s.id]]||{}).flat())){if(!familyPassiveUsers.has(ab))familyPassiveUsers.set(ab,[]);familyPassiveUsers.get(ab).push(s.id);}
    const e=eggSlots(s.id);
    for(const m of new Set(e.secret)){if(!moveUsers.has(m))moveUsers.set(m,[]);moveUsers.get(m).push(s.id);}
    const allHatch=new Set([...e.hatch,...(s.id==='INDEEDEE'?eggSlots(s.id,1).hatch:[])]);
    for(const m of allHatch){if(!hatchUsers.has(m))hatchUsers.set(m,[]);hatchUsers.get(m).push(s.id);}
  }
  const typeOpts=[...new Set([...D.species.flatMap(s=>s.types),...B.moves.map(m=>m.type)])].sort((a,b)=>name('types',a).localeCompare(name('types',b),(EN?'en':'ko')));
  $('#type-filter').insertAdjacentHTML('beforeend',typeOpts.map(t=>`<option value="${esc(t)}">${esc(name('types',t))}</option>`).join(''));
  const tabs={species:[T("포켓몬","Pokémon"),D.species.length],mysteries:[T("미스터리몬스터","Mystery Monsters"),L.mysteries.length],passives:[T("패시브","Passives"),D.species.filter(s=>R.passives[s.id]||R.passives[G.roots[s.id]]).length],abilities:[T("특성","Abilities"),L.abilities.length],moves:[T("기술","Moves"),L.moves.length],items:[T("도구","Items"),L.items.length],berries:[T("열매","Berries"),L.berries.length],balls:[T("몬스터볼","Poké Balls"),L.balls.length],cards:[T("트레이너 카드","Trainer Cards"),L.cards.length],strategies:[T("트레이너 전략","Trainer Strategies"),L.strategies.length]};
  $('#catalog-tabs').innerHTML=Object.entries(tabs).map(([id,[label,n]])=>`<button class="catalog-tab" type="button" data-tab="${id}" aria-pressed="false">${label}<span>${fmt(n)}</span></button>`).join('');
  const contexts={
    species:T("종족값, 특성, 진화 연결, 스타팅 코스트, 비전 및 일반 알기술 후보를 조회합니다. 개인 해금·편집 상태는 게임에서 확인하세요.","Browse base stats, abilities, evolution lines, starter costs, and secret and regular egg moves. Check personal unlocks and edits in the game."),
    mysteries:T("등록된 미스터리몬스터의 타입, 종족값, 특성 및 습득 기술을 확인합니다.","Browse types, base stats, abilities and learnsets of publicly listed Mystery Monsters."),
    passives:T("종족별 직접 정의와 스타팅 화면의 진화 계열 패시브 후보를 구분해 표시합니다. 스타팅 코스트 및 슬롯당 사탕 가격을 함께 확인할 수 있습니다.","View species-specific passives separately from evolution-family starter choices, along with starter costs and candy prices."),
    abilities:T("한글 효과와 실제 정의의 특성 무시·복사·교체·억제 등 기본 규칙을 표시합니다. 배정 및 실제 발동은 전투 조건에 따라 달라집니다.","View ability descriptions where available and base rules for ignoring, copying, replacing and suppressing abilities. Actual activation depends on battle conditions."),
    moves:T("기술 정의에 등록된 기본 타입·분류·위력·명중률·PP·우선도와 한글 효과입니다. 실제 수치는 전투 중 변할 수 있습니다.","View base types, categories, power, accuracy, PP, priority and available move descriptions. Battle values may vary."),
    items:T("한글 효과와 확인 가능한 기본 중첩 상한 및 일부 상세 수치를 표시합니다. 도구에 따라 예외·동적 수치가 존재합니다.","View available descriptions, base stack limits and selected numeric effects. Exceptions and dynamic values may apply."),
    berries:T("열매 이름과 효과입니다.","Berry names and effects."),
    balls:T("몬스터볼별 포획 효과입니다. 조건에 따라 실제 포획 성공 여부가 달라집니다.","Poké Ball capture effects. Actual captures depend on conditions."),
    cards:T("트레이너 카드별 효과를 확인할 수 있습니다.","Browse trainer card effects."),
    strategies:T("트레이너 전략의 슬롯 구성과 효과를 확인할 수 있습니다.","Browse trainer strategy slots and effects.")
  };
  $('#catalog-tabs').addEventListener('click',e=>{const b=e.target.closest('[data-tab]');if(b){if(location.hash==='#dex/'+b.dataset.tab)setTab(b.dataset.tab,false);else location.hash='dex/'+b.dataset.tab;}});
  function setTab(tab,reset=true){
    if(state.tab!==tab){state.tab=tab;state.page=1;state.type='';state.category='';state.sort='default';state.query='';$('#dex-search').value='';$('#type-filter').value='';$('#category-filter').value='';$('#dex-sort').value='default';}
    if(reset){state.query='';$('#dex-search').value='';}
    renderDex();
  }
  function norm(s){return String(s??'').toLocaleLowerCase().replace(/[_\s-]+/g,'');}
  function searchMatch(fields){ const q=norm(state.query);return !q||fields.some(v=>norm(v).includes(q));}
  const moveCategories={PHYSICAL:T("물리","Physical"),SPECIAL:T("특수","Special"),STATUS:T("변화","Status")};
  const targetNames={USER:T("자신","Self"),NEAR_OTHER:T("인접한 다른 포켓몬","Adjacent Pokémon"),ALL_NEAR_ENEMIES:T("인접한 모든 적","All adjacent foes"),RANDOM_NEAR_ENEMY:T("인접한 무작위 적","Random adjacent foe"),USER_SIDE:T("아군 진영","User side"),ATTACKER:T("공격한 상대","Attacker"),ALL_NEAR_OTHERS:T("인접한 모든 다른 포켓몬","All adjacent other Pokémon"),CURSE:T("저주 전용 규칙","Curse-specific rule"),ENEMY_SIDE:T("적 진영","Enemy side"),ALL:T("모든 포켓몬","All Pokémon"),BOTH_SIDES:T("양쪽 진영","Both sides"),NEAR_ENEMY:T("인접한 적","Adjacent foe"),PARTY:T("파티","Party"),NEAR_ALLY:T("인접한 아군","Adjacent ally"),USER_AND_ALLIES:T("자신과 아군","User and allies"),USER_OR_NEAR_ALLY:T("자신 또는 인접한 아군","User or adjacent ally"),ALL_ENEMIES:T("모든 적","All foes"),ALL_OTHERS:T("자신을 제외한 모든 포켓몬","All other Pokémon"),ALLY:T("아군","Ally")};
  const flagNames={punchingMove:T("펀치","Punch"),kickMove:T("킥","Kick"),bitingMove:T("물기","Bite"),slicingMove:T("베기","Slicing"),soundBased:T("소리","Sound"),windMove:T("바람","Wind"),pulseMove:T("파동","Pulse"),ballBombMove:T("탄·폭탄","Ball / bomb"),danceMove:T("춤","Dance"),powderMove:T("가루","Powder"),recklessMove:T("반동 계열","Recoil"),risingMove:T("공중 상승","Rising"),lightMove:T("빛","Light"),beamMove:T("광선","Beam"),wingMove:T("날개","Wing"),triageMove:T("회복 관련","Healing"),ignoresProtect:T("방어 무시","Ignores Protect"),ignoresSubstitute:T("대타 무시","Ignores Substitute"),ignoresAbilities:T("특성 무시","Ignores abilities"),reflectable:T("반사 가능","Reflectable")};
  const signed=n=>n>0?'+'+n:String(n);
  const powerText=m=>m.category==='STATUS'?'—':m.power<0?T("가변·특수","Variable / special"):String(m.power);
  const accuracyText=m=>m.accuracy<0?T("기본 판정 생략","No base accuracy check"):m.accuracy+'%';
  const genText=n=>n>0&&n<100?n+T("세대"," (gen.)"):T("코드 ","Code ")+n;
  const statusText=m=>m.implementation==='partial'?T("부분 구현 표시","Partially implemented"):m.implementation==='unimplemented'?T("미구현 표시","Unimplemented"):'';
  const yesno=v=>v===true?T("예","Yes"):v===false?T("아니요","No"):T("확인 필요","Unverified");
  function rowsForTab(){
    let rows;
    switch(state.tab){
      case 'species':
      case 'passives':
        rows=D.species.filter(s=>(state.tab!=='passives'||R.passives[s.id]||R.passives[G.roots[s.id]])&&(!state.type||s.types.includes(state.type))&&searchMatch([s.id,name('species',s.id),...s.types.flatMap(t=>[t,name('types',t)]),...s.abilities.flatMap(a=>[a,name('abilities',a)]),...Object.values(R.passives[s.id]||{}).flat().flatMap(a=>[a,name('abilities',a)]),...Object.values(R.passives[G.roots[s.id]]||{}).flat().flatMap(a=>[a,name('abilities',a)]),...eggSearch(s.id).flatMap(m=>[m,name('moves',m)])]));
        break;
      case 'moves':
        rows=L.moves.filter(x=>(!state.type||x.combat?.type===state.type)&&(!state.category||x.combat?.category===state.category)&&searchMatch([x.id,x.key,x.name,x.koName,x.desc,x.combat?.type,name('types',x.combat?.type),moveCategories[x.combat?.category],...(x.combat?.flags||[]).map(f=>flagNames[f])]));
        break;
      default:
        rows=L[state.tab].filter(x=>searchMatch([x.id,x.key,x.name,x.koName,x.desc,x.group,x.originalName,...(x.itemTargets||[]),...(state.tab==='mysteries'?[...(x.types||[]).map(t=>name('types',t)),...(x.abilities||[]).filter(a=>a!=='NONE').map(a=>name('abilities',a)),...(x.moves||[]).map(m=>name('moves',m.move))]:[]),name(state.tab,x.id),...(state.tab==='items'?C.items.filter(o=>norm(o.id)===norm(x.id)).map(o=>o.name):[])]));
        break;
    }
    if(state.sort==='bst'&&['species','passives'].includes(state.tab))rows.sort((a,b)=>b.bst-a.bst);
    if(state.tab==='moves'&&['power','accuracy','pp','priority'].includes(state.sort)){
      const field=state.sort;
      const score=x=>{const n=x.combat?.[field];return n===undefined||((field==='power'||field==='accuracy')&&n<0)?-Infinity:n;};
      rows=rows.slice().sort((a,b)=>{const va=score(a),vb=score(b);return va===vb?0:vb>va?1:-1;});
    }
    if(state.sort==='name')rows.sort((a,b)=>(a.name||name(state.tab==='passives'?'species':state.tab,a.id)).localeCompare(b.name||name(state.tab==='passives'?'species':state.tab,b.id),(EN?'en':'ko')));
    return rows;
  }
  function mediaImage(group,id,label,large=false,override){
    const src=override===undefined?M[group]?.[id]:override;
    if(typeof src!=='string'||!/^assets\/dex-media\/[a-z0-9_.-]+\.png$/.test(src))return '';
    return `<span class="dex-art ${large?'dex-art-large':''} ${['species','mysteries'].includes(group)?'species-art':'item-art'}"><img src="${esc(src)}" alt="${large?esc(label):''}" loading="${large?'eager':'lazy'}" decoding="async"></span>`;
  }
  function mediaStatus(){
    const el=$('#media-status');if(!el)return;
    const count=Object.values(M.counts||{}).reduce((n,v)=>n+Number(v||0),0);
    if(!M.ready||count===0){el.hidden=false;el.textContent=T("도감 이미지가 아직 생성되지 않았습니다. 이미지 패치의 README에 있는 로컬 추출 명령을 실행해 주세요.","Encyclopedia images have not been generated. Run the local extraction command described in the image patch README.");}else{el.hidden=true;el.textContent='';}
  }
  document.addEventListener('error',e=>{
    if(!e.target.matches?.('.dex-art img'))return;
    e.target.closest('.dex-art').hidden=true;
    const el=$('#media-status');if(el){el.hidden=false;el.textContent=T("일부 도감 이미지 파일을 읽을 수 없습니다. 이미지 추출 명령을 다시 실행하고 새로고침해 주세요.","Some encyclopedia images could not be loaded. Run the image extraction command again and refresh.");}
  },true);
  function renderDex(){
    mediaStatus();
    $$('[data-tab]').forEach(b=>{const active=b.dataset.tab===state.tab;b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active));});
    $('#dex-context').textContent=contexts[state.tab];
    $('#type-wrap').hidden=!['species','passives','moves'].includes(state.tab);
    $('#category-wrap').hidden=state.tab!=='moves';$('#sort-wrap').hidden=false;
    for(const o of $('#dex-sort').options){
      const applicable=['default','name'].includes(o.value)||(o.value==='bst'&&['species','passives'].includes(state.tab))||(['power','accuracy','pp','priority'].includes(o.value)&&state.tab==='moves');
      o.hidden=!applicable;o.disabled=!applicable;
    }
    $('#dex-search').placeholder=['species','passives'].includes(state.tab)?T("포켓몬·타입·특성·패시브·기술 검색","Search Pokémon, types, abilities, passives or moves"):state.tab==='moves'?T("기술 이름·효과·타입·분류 검색","Search moves, effects, types or categories"):T("한글 이름·효과·영문 ID 검색","Search names, effects or IDs");
    const rows=rowsForTab(),pages=Math.max(1,Math.ceil(rows.length/PAGE));
    state.page=Math.min(Math.max(state.page,1),pages);
    $('#dex-count').textContent=`${fmt(rows.length)}${T("개 결과 · "," results · ")}${state.page}/${pages}${T(" 페이지"," page")}`;
    $('#dex-results').innerHTML=rows.length?rows.slice((state.page-1)*PAGE,state.page*PAGE).map(r=>{
      if(state.tab==='mysteries'&&r.hidden)return '<div class="dex-card mystery-hidden"><h3>???</h3></div>';
      const label=r.name||name(state.tab==='passives'?'species':state.tab,r.id);
      const desc=r.desc?`<p class="dex-description">${esc(r.desc)}</p>`:'';
      const m=r.combat;
      const moveLine=state.tab==='moves'&&m?`<div class="combat-tags"><div class="types">${typeTags([m.type])}</div><span class="chip">${esc(moveCategories[m.category])}${T("</span></div><div class=\"combat-mini\"><span>위력 <strong>","</span></div><div class=\"combat-mini\"><span>Power <strong>")}${esc(powerText(m))}${T("</strong></span><span>명중 <strong>","</strong></span><span>Accuracy <strong>")}${esc(accuracyText(m))}</strong></span><span>PP <strong>${m.pp}</strong></span></div>`:T("<div class=\"muted small\" style=\"margin-top:8px\">정의 데이터 미확인</div>","<div class=\"muted small\" style=\"margin-top:8px\">Definition unavailable</div>");
      const abilityLine=state.tab==='abilities'&&m?`<div class="combat-tags"><span class="chip">${esc(genText(m.generation))}</span>${m.ignorable?T("<span class=\"chip\">특성 무시 가능</span>","<span class=\"chip\">Can be ignored</span>"):''}${!m.suppressable?T("<span class=\"chip\">억제 불가</span>","<span class=\"chip\">Cannot be suppressed</span>"):''}${statusText(m)?`<span class="chip">${esc(statusText(m))}</span>`:''}</div>`:T("<div class=\"muted small\" style=\"margin-top:8px\">정의 데이터 미확인</div>","<div class=\"muted small\" style=\"margin-top:8px\">Definition unavailable</div>");
      const meta=state.tab==='mysteries'?`<div class="dex-meta"><div class="types">${typeTags(r.types||[])}${T("</div><span class=\"dex-bst\">종족값 ","</div><span class=\"dex-bst\">BST ")}${fmt(r.bst)}</span></div>`:state.tab==='passives'?`<div class="types">${typeTags(r.types)}</div><div class="chips passive-mini">${chips(passivePreview(r.id),'abilities')}</div><span class="muted small">${R.passives[r.id]?T("종족 직접 정의","Species definition"):T("스타팅 계열 후보","Starter family choice")}</span>`:state.tab==='species'?`<div class="dex-meta"><div class="types">${typeTags(r.types)}${T("</div><span class=\"dex-bst\">종족값 ","</div><span class=\"dex-bst\">BST ")}${fmt(r.bst)}</span></div>`:state.tab==='abilities'?`${abilityLine}${desc}<div class="dex-meta"><span class="muted small">${r.name?T("종족·폼 배정 참조 ","Species/form references: ")+fmt(abilityUsers.get(r.id)?.length||0)+T("종 · 패시브 "," species · passives: ")+fmt(passiveUsers.get(r.id)?.length||0)+T("종"," species"):T("한글 번역 미등록","Translation unavailable")}</span></div>`:state.tab==='moves'?`${moveLine}${desc}`:`${state.tab==='items'&&R.items[r.id]?.cap!==undefined?T("<div class=\"combat-tags\"><span class=\"chip\">중첩 상한 ","<div class=\"combat-tags\"><span class=\"chip\">Stack limit ")+R.items[r.id].cap+'</span></div>':''}${r.group?`<span class="dex-group">${esc(r.group)}</span>`:''}${desc||T("<p class=\"muted small\" style=\"margin-top:9px\">별도 효과 설명 없음</p>","<p class=\"muted small\" style=\"margin-top:9px\">No description available</p>")}`;
      const art=mediaImage(state.tab==='passives'?'species':state.tab,r.id,label);
      return `<button type="button" class="dex-card" data-dex-id="${esc(r.id)}"><div class="dex-card-heading">${art}<div class="dex-card-title"><h3>${esc(label)}</h3><div class="detail-id">${esc(r.id)}</div></div></div>${meta}</button>`;
    }).join(''):T("<div class=\"empty\">검색 조건에 맞는 항목이 없습니다. 다른 이름이나 영문 ID를 입력해 보세요.</div>","<div class=\"empty\">No matching entries. Try a different name or ID.</div>");
    $('#dex-pagination').innerHTML=`<button class="button secondary" type="button" data-page="${state.page-1}" ${state.page<=1?'disabled':''}${T(">← 이전</button><span>",">← Previous</button><span>")}${state.page} / ${pages}</span><button class="button secondary" type="button" data-page="${state.page+1}" ${state.page>=pages?'disabled':''}${T(">다음 →</button>",">Next →</button>")}`;
  }
  $('#dex-search').addEventListener('input',e=>{state.query=e.target.value;state.page=1;renderDex();});
  $('#type-filter').addEventListener('change',e=>{state.type=e.target.value;state.page=1;renderDex();});
  $('#category-filter').addEventListener('change',e=>{state.category=e.target.value;state.page=1;renderDex();});
  $('#dex-sort').addEventListener('change',e=>{state.sort=e.target.value;state.page=1;renderDex();});
  $('#clear-filters').addEventListener('click',()=>{state.query='';state.type='';state.category='';state.sort='default';state.page=1;$('#dex-search').value='';$('#type-filter').value='';$('#category-filter').value='';$('#dex-sort').value='default';renderDex();});
  $('#dex-pagination').addEventListener('click',e=>{const b=e.target.closest('[data-page]');if(b&&!b.disabled){state.page=+b.dataset.page;renderDex();$('#dex-count').scrollIntoView({block:'start',behavior:'smooth'});}});
  const statNames=['HP',T("공격","Attack"),T("방어","Defense"),T("특수공격","Sp. Atk"),T("특수방어","Sp. Def"),T("스피드","Speed")];
  const formNames={'Normal':T("기본","Base"),'Normal Form':T("기본 폼","Normal Form"),'Normal Forme':T("기본 폼","Normal Form"),'Mega':T("메가진화","Mega"),'Mega X':T("메가 X","Mega X"),'Mega Y':T("메가 Y","Mega Y"),'Mega Z':T("메가 Z","Mega Z"),'G-Max':T("거다이맥스","Gigantamax"),'E-Max':T("무한다이맥스","Eternamax"),'Primal':T("원시회귀","Primal"),'Partner':T("파트너","Partner"),'Cosplay':T("옷갈아입기","Cosplay"),'Sunny Form':T("태양의 모습","Sunny Form"),'Rainy Form':T("빗방울의 모습","Rainy Form"),'Snowy Form':T("설운의 모습","Snowy Form"),'Attack Forme':T("어택폼","Attack Forme"),'Defense Forme':T("디펜스폼","Defense Forme"),'Speed Forme':T("스피드폼","Speed Forme"),'Origin Forme':T("오리진폼","Origin Forme"),'Altered Forme':T("어나더폼","Altered Forme"),'Land Forme':T("랜드폼","Land Forme"),'Sky Forme':T("스카이폼","Sky Forme"),'East Sea':T("동쪽바다","East Sea"),'West Sea':T("서쪽바다","West Sea"),'Heat':T("히트","Heat"),'Wash':T("워시","Wash"),'Frost':T("프로스트","Frost"),'Fan':T("스핀","Fan"),'Mow':T("커트","Mow"),'Male':T("수컷","Male"),'Female':T("암컷","Female"),'Shield Forme':T("실드폼","Shield Forme"),'Blade Forme':T("블레이드폼","Blade Forme"),'Standard Mode':T("노말모드","Standard Mode"),'Zen Mode':T("달마모드","Zen Mode"),'Spring Form':T("봄의 모습","Spring Form"),'Summer Form':T("여름의 모습","Summer Form"),'Autumn Form':T("가을의 모습","Autumn Form"),'Winter Form':T("겨울의 모습","Winter Form"),'Black':T("블랙","Black"),'White':T("화이트","White"),'Incarnate Forme':T("화신폼","Incarnate Forme"),'Therian Forme':T("영물폼","Therian Forme"),'Aria Forme':T("보이스폼","Aria Forme"),'Pirouette Forme':T("스텝폼","Pirouette Forme"),'50% Forme':T("50%폼","50% Forme"),'10% Forme':T("10%폼","10% Forme"),'Midday Form':T("한낮의 모습","Midday Form"),'Midnight Form':T("한밤중의 모습","Midnight Form"),'Dusk Form':T("황혼의 모습","Dusk Form"),'Solo Form':T("단독의 모습","Solo Form"),'School':T("군집의 모습","School Form"),'Dusk Mane':T("황혼의 갈기","Dusk Mane"),'Dawn Wings':T("새벽의 날개","Dawn Wings"),'Ultra':T("울트라","Ultra"),'Original':T("오리진","Original"),'Ice Face':T("아이스페이스","Ice Face"),'No Ice':T("나이스페이스","No Ice"),'Full Belly Mode':T("만복모양","Full Belly Mode"),'Hangry Mode':T("공복모양","Hangry Mode"),'Single Strike Style':T("일격의 태세","Single Strike Style"),'Rapid Strike Style':T("연격의 태세","Rapid Strike Style"),'G-Max Single Strike Style':T("거다이맥스 일격","G-Max Single Strike"),'G-Max Rapid Strike Style':T("거다이맥스 연격","G-Max Rapid Strike"),'Family of Four':T("네 식구","Family of Four"),'Family of Three':T("세 식구","Family of Three"),'Zero Form':T("제로폼","Zero Form"),'Hero Form':T("마이티폼","Hero Form"),'Chest Form':T("상자폼","Chest Form"),'Roaming Form':T("도보폼","Roaming Form"),'Teal Mask':T("벽록의 가면","Teal Mask"),'Wellspring Mask':T("우물의 가면","Wellspring Mask"),'Hearthflame Mask':T("화덕의 가면","Hearthflame Mask"),'Cornerstone Mask':T("주춧돌의 가면","Cornerstone Mask"),'Terastal Form':T("테라스탈폼","Terastal Form"),'Stellar Form':T("스텔라폼","Stellar Form"),'Battle Bond':T("유대변화","Battle Bond")};
  function formName(f){if(formNames[f])return formNames[f];if(f.startsWith('Type: '))return name('types',f.slice(6).toUpperCase())+T(" 타입"," type");if(Object.hasOwn(N.types,f.toUpperCase()))return name('types',f.toUpperCase());return f;}
  const dialog=$('#dex-dialog');
  let currentSpecies=null,currentForm=-1,currentLook='normal';
  const lookLabels={normal:T("일반","Normal"),common:T("일반 이로치","Common Shiny"),rare:T("레어 이로치","Rare Shiny"),epic:T("에픽 이로치","Epic Shiny")};
  function speciesArt(s,form){
    const rows=M.looks?.[s.id]?.[Math.max(0,form)],look=rows?.[currentLook];
    const oldBase=currentLook==='normal'&&form<=0&&!M.looks?M.species?.[s.id]:null;
    const src=look?.src||oldBase||(currentLook==='normal'&&form<0?M.species?.[s.id]:null);
    const note=look?.kind==='fallback'?T("전용 스킨 자료 없음 · 일반 이로치 표시","Specific skin unavailable · showing Common Shiny"):look?.kind==='icon'?T("전신 이미지 대신 아이콘 표시","Showing icon instead of full sprite"):look?.kind==='baseFallback'||(!look&&src&&!oldBase)?T("폼 전용 이미지 미확인 · 기본 이미지 표시","Form-specific art unavailable · showing base sprite"):!src?T("이 이미지의 일치하는 자료가 없습니다.","No matching image is available."):'';
    return {image:mediaImage('species',s.id,name('species',s.id),true,src||null),note};
  }
  function passivePreview(id){const rows=R.passives[id]||R.passives[G.roots[id]]||{};return rows[0]||Object.values(rows)[0]||[];}
  function passiveFor(id,index){const rows=R.passives[id];return rows?.[index]??rows?.[0]??[];}
  function eggSlots(id,form=0){
    const owner=G.eggOwners[id]??id,base=D.eggMap[owner]||[],extra=G.additionalEggs[owner]||[];
    const pool=[...base,...extra].map((move,slot)=>({move,slot})).filter(x=>x.move);
    const valid=pool.filter(({move,slot})=>slot<base.length||id!=='INDEEDEE'||!((form===1&&move==='EXTRASENSORY')||(form===0&&['HEAL_PULSE','PSYCHO_SHIFT'].includes(move))));
    const secret=valid.filter(x=>x.slot<4).map(x=>x.move),hatch=valid.filter(x=>x.slot>=4&&!secret.includes(x.move)).map(x=>x.move);
    return {owner,secret,hatch};
  }
  function eggSearch(id){const e=eggSlots(id);return [...new Set([...e.secret,...e.hatch,...(id==='INDEEDEE'?eggSlots(id,1).hatch:[])])];}
  function candyTable(){
    return `${T("<h3>스타팅 코스트별 기본 사탕 비용</h3><div class=\"table-scroll\"><table class=\"comparison candy-table\"><thead><tr><th>기본 코스트</th><th>패시브 1슬롯</th><th>코스트 감소 1·2차</th><th>동일종 알 가격 (부화 횟수별)</th></tr></thead><tbody>","<h3>Base candy prices by starter cost</h3><div class=\"table-scroll\"><table class=\"comparison candy-table\"><thead><tr><th>Base cost</th><th>Passive slot</th><th>Cost reductions 1 & 2</th><th>Same-species eggs (by hatch count)</th></tr></thead><tbody>")}${G.priceTable.map((r,i)=>`<tr><th>${i+1}</th><td>${r.passive}${T("개</td><td>"," candies</td><td>")}${r.costReduction.join(' / ')}${T("개</td><td>"," candies</td><td>")}${r.eggCosts.map((c,j)=>j===0?c+T("개 (기본)"," candies (base)"):c+T("개 ("," candies (")+r.eggCostReductionThresholds[j-1]+T("회↑)"," hatches↑)")).join(' · ')}</td></tr>`).join('')}${T("</tbody></table></div><p class=\"detail-warning\">개인별 보정이나 무료 업그레이드 설정은 반영하지 않은 코드상 기본 비용입니다.</p>","</tbody></table></div><p class=\"detail-warning\">Base code prices; personal modifiers or free upgrade settings are not included.</p>")}`;
  }
  function renderStarter(s){
    const id=s.id,root=G.roots[id]??id,eOwner=G.eggOwners[id]??id,own=G.starterCosts[id],base=G.starterCosts[root],price=G.priceTable[(base??0)-1],eggPrice=G.priceTable[(G.starterCosts[eOwner]??0)-1];
    const previous=G.prev[id],next=G.next[id]||[];
    return `${T("<p class=\"label\">진화 계열 · 스타팅 비용</p><div class=\"combat-metrics growth-metrics\">","<p class=\"label\">Evolution family · Starter costs</p><div class=\"combat-metrics growth-metrics\">")}${metric(T("계열 시작종","Family base species"),name('species',root))}${metric(T("해당 종족 스타팅 코스트","Direct starter cost"),own??T("직접 등록 없음","Not directly listed"))}${metric(T("계열 시작종 기본 코스트","Family base starter cost"),base??T("확인 필요","Unverified"))}${metric(T("패시브 슬롯당 기본 사탕","Base candy per passive slot"),price?price.passive+T("개"," candies"):T("확인 필요","Unverified"))}${price?metric(T("코스트 감소 1·2차","Cost reductions 1 & 2"),price.costReduction.join(' / ')+T("개"," candies")):''}${T("</div><div class=\"evolution-links\"><span>이전 진화형: </span>","</div><div class=\"evolution-links\"><span>Previous evolution: </span>")}${previous?chips([previous],'species'):T("없음","None")}${T("<span>다음 진화형: </span>","<span>Next evolution: </span>")}${next.length?chips(next,'species'):T("없음","None")}</div>${eggPrice?`${T("<p class=\"label\">동일종 알 구매 · ","<p class=\"label\">Same-species egg purchase · ")}${esc(name('species',eOwner))}${T(" 기준</p><div class=\"combat-metrics\">"," basis</p><div class=\"combat-metrics\">")}${[metric(T("비전 알기술 1슬롯 해금","Unlock one secret egg move"),eggPrice.passive+T("개"," candies")),...eggPrice.eggCosts.map((c,i)=>metric(i===0?T("기본 알 가격","Base egg price"):eggPrice.eggCostReductionThresholds[i-1]+T("회 부화 이상"," or more hatches"),c+T("개"," candies")))].join('')}</div>`:''}${T("<p class=\"detail-warning\">계열 시작종과 직접 스타팅 비용을 구분했습니다. 실제 해금 여부와 보유 사탕, 코스트 감소 상태는 계정에 따라 다릅니다.</p>","<p class=\"detail-warning\">Family starter and direct starter costs are distinct. Actual unlocks, candy inventory and cost reductions depend on your account.</p>")}`;
  }
  function renderPassive(s,form){
    const id=s.id,index=Math.max(form,0),root=G.roots[id]??id,direct=passiveFor(id,index),family=passiveFor(root,index);
    const slots=(list,kind)=>`<div class="chips passive-slots ${kind}">${list.map((ab,i)=>`<span class="chip" title="${esc(ab)}">${i+1}. ${esc(name('abilities',ab))}</span>`).join('')}</div>`;
    let html=T("<p class=\"label\">기본 패시브 후보</p>","<p class=\"label\">Base passive choices</p>");
    if(direct.length){html+=`${T("<p class=\"muted small\">종족 직접 정의 · ","<p class=\"muted small\">Species definition · ")}${R.passives[id][index]?T("해당 폼","Selected form"):T("0번 폼 기본값","Form 0 default")}</p>${slots(direct,'direct-passive')}`;}
    if(root!==id&&family.length)html+=`${T("<p class=\"muted small\">스타팅 화면의 계열 선택 후보 · ","<p class=\"muted small\">Starter family choices · ")}${esc(name('species',root))}</p>${slots(family,'family-passive')}`;
    if(!direct.length&&!family.length)html+=T("<p class=\"muted small\">확인 가능한 후보 없음</p>","<p class=\"muted small\">No confirmed choices</p>");
    return html+T("<p class=\"detail-warning\">스타팅 화면은 진화 계열 시작종 데이터를 참조합니다. 직접 정의와 계열 후보가 다른 경우 전투 중 최종 발동 후보는 추가 런타임 로직에 따릅니다.</p>","<p class=\"detail-warning\">The starter screen uses the base species of the evolution line. If direct and family definitions differ, actual activation depends on runtime rules.</p>");
  }
  function renderEggs(s,form){
    const {owner,secret,hatch}=eggSlots(s.id,Math.max(0,form));
    return `${T("<p class=\"label\">비전 알기술 · ","<p class=\"label\">Secret egg moves · ")}${secret.length}${T("개</p><p class=\"muted small\">계열 공용 슬롯 · "," moves</p><p class=\"muted small\">Shared family slots · ")}${esc(name('species',owner))}</p><div class="chips secret-eggs">${secret.length?chips(secret,'moves'):T("<span class=\"muted small\">등록값 없음</span>","<span class=\"muted small\">None listed</span>")}${T("</div><p class=\"label\">일반 부화 알기술 후보 · ","</div><p class=\"label\">Regular hatch egg moves · ")}${hatch.length}${T("개</p><div class=\"chips hatch-eggs\">"," moves</p><div class=\"chips hatch-eggs\">")}${hatch.length?chips(hatch,'moves'):T("<span class=\"muted small\">등록값 없음</span>","<span class=\"muted small\">None listed</span>")}${T("</div><p class=\"detail-warning\">기본 목록 기준. 비전 알기술은 사탕 해금 대상이며 일반 부화 대상에서 제외됩니다. 폼별 성별 규칙 및 비전 중복 제외를 적용했습니다. 개인 편집값·실제 해금 상태는 포함하지 않습니다.</p>","</div><p class=\"detail-warning\">Based on default lists. Secret egg moves require candy unlocks and are excluded from regular hatching. Form-specific gender rules and duplicate exclusions apply. Personal edits and unlocks are not included.</p>")}`;
  }
  function renderItem(r){
    const m=R.items[r.id]||{},targets=Array.isArray(r.itemTargets)?r.itemTargets:[];
    const list=targets.length?`${T("<p class=\"label\">적용 대상 · ","<p class=\"label\">Applies to · ")}${fmt(targets.length)}${T("개 조건</p><div class=\"chips item-targets\">"," conditions</p><div class=\"chips item-targets\">")}${targets.map(t=>`<span class="chip">${esc(t)}</span>`).join('')}${T("</div><p class=\"detail-warning\">표시한 대상은 원본 정의에 등록된 관계입니다. 폼·특성·성별·시간 등 추가 조건은 실제 플레이에서 확인하세요.</p>","</div><p class=\"detail-warning\">These targets are listed in the original definitions. Check form, ability, gender, timing and other conditions in-game.</p>")}`:'';
    if(!m.cap&&!m.effect)return list||(!r.desc?T("<p class=\"detail-warning\">정적 데이터에서 추가 수치를 확인하지 못했습니다. 게임 내 설명을 확인하세요.</p>","<p class=\"detail-warning\">No additional numeric values were confirmed in static data. Check the in-game description.</p>"):'');
    return `${m.cap!==undefined?T("<p class=\"label\">코드상 기본 중첩 상한</p><div class=\"combat-metrics\">","<p class=\"label\">Base stack limit in code</p><div class=\"combat-metrics\">")+metric(m.scope==='held'?T("포켓몬 1마리당","Per Pokémon"):T("기본 스택 상한","Default stack limit"),m.cap+T("개"," items"))+'</div>':''}${m.effect?T("<p class=\"label\">확인된 수치 효과</p><p class=\"locale-effect item-numeric-effect\">","<p class=\"label\">Confirmed numeric effects</p><p class=\"locale-effect item-numeric-effect\">")+esc(EN?'Korean source (not yet translated): '+m.effect:m.effect)+'</p>':''}${m.cap!==undefined?T("<p class=\"detail-warning\">기본 상한은 제공된 정의의 기본 반환값입니다. 적용 조건·기타 상한·예외 규칙에 따라 실제 보유 한도는 달라질 수 있습니다.</p>","<p class=\"detail-warning\">The base limit is the default returned by the supplied definition. Actual limits may differ due to conditions and exceptions.</p>"):''}${list}`;
  }
  let chartMode='hidden';
  const chartDifferenceCount=R.types.reduce((n,d)=>n+R.types.filter(a=>R.hidden[d][a]!==R.original[d][a]).length,0);
  const multiplierClass=n=>n===0?'mult-zero':n<1?'mult-resist':n>1?'mult-weak':'mult-neutral';
  const multiplierText=n=>n===0.5?'½×':n===0.25?'¼×':n+'×';
  function defensiveGroups(types,mode='hidden'){
    const groups={};
    for(const a of R.types){const n=types.reduce((product,d)=>product*(R[mode][d]?.[a]??1),1);(groups[n]??=[]).push(a);}
    return groups;
  }
  function typeGroups(groups){
    return Object.entries(groups).sort((a,b)=>Number(b[0])-Number(a[0])).map(([n,types])=>`<div class="matchup-group"><span class="chart-cell ${multiplierClass(+n)}">${multiplierText(+n)}</span><div class="types">${typeTags(types)}</div></div>`).join('');
  }
  function speciesWeakness(types){
    if(types.some(t=>!R.types.includes(t)))return '';
    return `${T("<p class=\"label\">히든에픽 기본 타입 방어 상성</p><div class=\"matchup-groups\">","<p class=\"label\">Hidden Epic base defensive matchups</p><div class=\"matchup-groups\">")}${typeGroups(defensiveGroups(types))}${T("</div><p class=\"detail-warning\">기본 타입 배율만 표시합니다. 특성·도구·기술 예외는 별도입니다.</p>","</div><p class=\"detail-warning\">Only base type multipliers are shown. Ability, item and move exceptions are separate.</p>")}`;
  }
  function renderTypeChart(){
    const diff=$('#chart-differences').checked;
    for(const b of $$('[data-chart-mode]')){const active=b.dataset.chartMode===chartMode;b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active));}
    $('#chart-change-count').textContent=T("일반 18타입 및 특수 2타입 · ","18 standard and 2 special types · ")+chartDifferenceCount+T("개 상성 변경"," changed matchups");
    $('#type-chart').innerHTML=`<caption class="sr-only">${chartMode==='hidden'?T("히든에픽","Hidden Epic"):T("원본","Original")}${T(" 공격 타입별 방어 상성</caption><thead><tr><th scope=\"col\" class=\"chart-corner\">공격 ↓<br>방어 →</th>"," defensive matchups by attacking type</caption><thead><tr><th scope=\"col\" class=\"chart-corner\">Attack ↓<br>Defense →</th>")}${R.types.map(d=>`<th scope="col">${typeTags([d])}</th>`).join('')}</tr></thead><tbody>${R.types.map(a=>`<tr><th scope="row">${typeTags([a])}</th>${R.types.map(d=>{const n=R[chartMode][d][a],changed=R.hidden[d][a]!==R.original[d][a];return `<td data-atk="${a}" data-def="${d}" data-multiplier="${n}" class="chart-cell ${multiplierClass(n)} ${diff&&changed?'chart-changed':''}" title="${esc(name('types',a))} → ${esc(name('types',d))}: ${n}${T("배","×")}${changed?T(" (히든에픽 "," (Hidden Epic ")+R.hidden[d][a]+T("배 / 원본 ","× / Original ")+R.original[d][a]+T("배)","×)"):''}">${multiplierText(n)}</td>`;}).join('')}</tr>`).join('')}</tbody>`;
    renderCalculator();
  }
  function renderCalculator(){
    const first=$('#def-type1').value,select=$('#def-type2');
    if(select.value===first)select.value='';
    for(const o of select.options)o.disabled=!!o.value&&o.value===first;
    const types=[first,select.value].filter(Boolean);
    $('#type-calculator-results').innerHTML=`<div class="calc-heading">${typeTags(types)}</div><div class="matchup-groups">${typeGroups(defensiveGroups(types,chartMode))}</div>`;
  }
  const defOptions=R.types.map(t=>`<option value="${t}">${esc(name('types',t))}</option>`).join('');
  $('#def-type1').innerHTML=defOptions;$('#def-type2').insertAdjacentHTML('beforeend',defOptions);
  $('#chart-modes').addEventListener('click',e=>{const b=e.target.closest('[data-chart-mode]');if(b){chartMode=b.dataset.chartMode;renderTypeChart();}});
  $('#chart-differences').addEventListener('change',renderTypeChart);
  $('#def-type1').addEventListener('change',renderCalculator);$('#def-type2').addEventListener('change',renderCalculator);
  function renderSpecies(s,form=-1){
    currentSpecies=s;currentForm=form;
    const actual=form<0?s:s.forms[form];if(!actual)return;
    const computed=actual.stats.reduce((a,b)=>a+b,0);
    const statNote=computed!==actual.bst?`${T("<p class=\"detail-warning\">등록 종족값 ","<p class=\"detail-warning\">Listed BST ")}${fmt(actual.bst)}${T(" · 능력치 합계 "," · Stat total ")}${fmt(computed)}${T(" (원본 데이터 그대로 표시)</p>"," (source data shown as-is)</p>")}`:'';
    const formButtons=s.forms.length?`${T("<p class=\"label\">폼 선택</p><div class=\"form-list\"><button class=\"form-button ","<p class=\"label\">Select form</p><div class=\"form-list\"><button class=\"form-button ")}${form<0?'selected':''}${T("\" data-form=\"-1\" type=\"button\">기본</button>","\" data-form=\"-1\" type=\"button\">Base</button>")}${s.forms.map((f,i)=>`<button class="form-button ${i===form?'selected':''}" data-form="${i}" type="button">${esc(formName(f.name))}</button>`).join('')}</div>`:'';
    const art=speciesArt(s,form);
    const lookButtons=M.ready?`${T("<p class=\"label\">이미지 선택</p><div class=\"form-list look-buttons\">","<p class=\"label\">Select appearance</p><div class=\"form-list look-buttons\">")}${Object.entries(lookLabels).map(([k,label])=>`<button class="form-button look-${k} ${k===currentLook?'selected':''}" aria-pressed="${k===currentLook}" data-look="${k}" type="button">${label}</button>`).join('')}</div>${art.note?`<p class="muted small">${esc(art.note)}</p>`:''}`:'';
    $('#detail-content').innerHTML=`<div class="detail-top">${art.image}<div><h2 id="detail-title">${esc(name('species',s.id))}${form>=0?' · '+esc(formName(actual.name)):''}</h2><p class="detail-id">${esc(s.id)}${s.gen?' · '+s.gen+T("세대"," (gen.)"):''}</p><div class="types" style="margin-top:10px">${typeTags(actual.types)}${T("</div></div><span class=\"dex-bst\">종족값 ","</div></div><span class=\"dex-bst\">BST ")}${fmt(actual.bst)}</span></div>${formButtons}${lookButtons}${T("<p class=\"label\">기본 능력치</p>","<p class=\"label\">Base stats</p>")}${actual.stats.map((n,i)=>`<div class="stat-row"><span>${statNames[i]}</span><span class="stat-bar"><span class="stat-fill" style="display:block;width:${Math.min(100,Math.max(0,n/255*100))}%"></span></span><strong>${fmt(n)}</strong></div>`).join('')}${statNote}${T("<p class=\"label\">일반·숨겨진 특성 슬롯</p><div class=\"chips\">","<p class=\"label\">Regular / hidden ability slots</p><div class=\"chips\">")}${actual.abilities.map((ab,i)=>`<span class="chip" title="${esc(ab)}">${[T("일반 1","Regular 1"),T("일반 2","Regular 2"),T("숨겨진","Hidden")][i]}: ${esc(name('abilities',ab))}</span>`).join('')}</div>${renderStarter(s)}${renderPassive(s,form)}${speciesWeakness(actual.types)}${renderEggs(s,form)}`;
  }
  function metric(label,value){return `<div><span>${esc(label)}</span><strong>${esc(value)}</strong></div>`;}
  function renderCombat(r){
    const m=r.combat;if(!m)return T("<p class=\"detail-warning\">현재 제공된 실제 정의 파일에서 일치하는 항목을 찾지 못했습니다. 번역 또는 참조 데이터만 표시합니다.</p>","<p class=\"detail-warning\">No matching definition in the supplied code. Only translation or reference data is shown.</p>");
    if(state.tab==='moves'){
      const fields=[[T("위력","Power"),powerText(m)],[T("명중률","Accuracy"),accuracyText(m)],['PP',m.pp],[T("우선도","Priority"),signed(m.priority)],[T("추가 효과 확률","Additional effect chance"),m.chance<0?T("미지정","Not specified"):m.chance+'%'],[T("등록 세대","Generation"),genText(m.generation)],[T("대상","Target"),targetNames[m.target]||m.target||T("확인 필요","Unverified")],[T("기본 접촉 여부","Makes contact by default"),yesno(m.contact)]];
      return `<div class="combat-tags"><div class="types">${typeTags([m.type])}</div><span class="chip">${esc(moveCategories[m.category])}</span>${m.charging?T("<span class=\"chip\">모으는 기술</span>","<span class=\"chip\">Charging move</span>"):''}${statusText(m)?`<span class="chip">${esc(statusText(m))}</span>`:''}${T("</div><p class=\"label\">기술 기본 수치</p><div class=\"combat-metrics\">","</div><p class=\"label\">Base move values</p><div class=\"combat-metrics\">")}${fields.map(([k,v])=>metric(k,v)).join('')}</div>${m.flags.length?`${T("<p class=\"label\">정의에 명시된 분류·플래그</p><div class=\"chips\">","<p class=\"label\">Categories and flags in definition</p><div class=\"chips\">")}${m.flags.map(f=>`<span class="chip">${esc(flagNames[f]||f)}</span>`).join('')}</div>`:''}${T("<p class=\"detail-warning\">수치는 초기화 코드의 기본값입니다. 가변 위력, 명중률 특수 처리, 특성·필드·도구 및 사용 제한에 따라 실제 전투 결과는 달라집니다. 확률 미지정은 코드의 -1 값입니다.</p>","<p class=\"detail-warning\">Values are defaults from initialization code. Variable power, special accuracy rules, abilities, terrain, items and restrictions may change results. An unspecified chance is represented by -1 in code.</p>")}`;
    }
    const fields=[[T("등록 세대","Generation"),genText(m.generation)],[T("등장 처리 우선순위","Post-summon priority"),signed(m.postSummonPriority)],[T("특성 무시 효과 대상","Can be ignored by ability-bypassing effects"),yesno(m.ignorable)],[T("억제 가능","Suppressible"),yesno(m.suppressable)],[T("복사 가능","Copyable"),yesno(m.copiable)],[T("다른 특성으로 변경 가능","Replaceable"),yesno(m.replaceable)],[T("기절 후 발동 플래그","Activates after fainting flag"),yesno(m.bypassFaint)]];
    return `${T("<p class=\"label\">특성 기본 규칙</p><div class=\"combat-metrics\">","<p class=\"label\">Base ability rules</p><div class=\"combat-metrics\">")}${fields.map(([k,v])=>metric(k,v)).join('')}</div>${statusText(m)?`<p class="detail-warning">${esc(statusText(m))}</p>`:''}${T("<p class=\"detail-warning\">기본 플래그이며 개별 기술·전투 조건 및 특수 예외에 따라 적용 결과는 달라질 수 있습니다.</p>","<p class=\"detail-warning\">These are base flags; individual moves, battle conditions and exceptions affect actual behavior.</p>")}`;
  }
  function renderMystery(r){
    if(!r||r.hidden)return;
    const known=[...new Set((r.abilities||[]).filter(a=>a&&a!=='NONE'))];
    const moves=r.moves||[];
    $('#detail-content').innerHTML=`<div class="detail-top">${mediaImage('mysteries',r.id,r.name,true)}<div><h2 id="detail-title">${esc(r.name)}</h2><p class="detail-id">${esc(r.originalName||r.id)}</p><div class="types">${typeTags(r.types||[])}${T("</div></div><span class=\"dex-bst\">종족값 ","</div></div><span class=\"dex-bst\">BST ")}${fmt(r.bst)}${T("</span></div>\n    <p class=\"label\">기본 능력치</p>","</span></div>\n    <p class=\"label\">Base stats</p>")}${r.stats.map((n,i)=>`<div class="stat-row"><span>${statNames[i]}</span><span class="stat-bar"><span class="stat-fill" style="display:block;width:${Math.min(100,n/255*100)}%"></span></span><strong>${fmt(n)}</strong></div>`).join('')}${T("\n    <p class=\"label\">특성</p><div class=\"chips\">","\n    <p class=\"label\">Abilities</p><div class=\"chips\">")}${known.length?chips(known,'abilities'):T("<span class=\"muted small\">등록 없음</span>","<span class=\"muted small\">None listed</span>")}${T("</div>\n    <p class=\"label\">레벨별 습득 기술</p><div class=\"chips\">","</div>\n    <p class=\"label\">Level-up moves</p><div class=\"chips\">")}${moves.length?moves.map(m=>`<span class="chip">Lv. ${fmt(m.level)} · ${esc(name('moves',m.move))}</span>`).join(''):T("<span class=\"muted small\">등록된 기술 없음</span>","<span class=\"muted small\">No moves listed</span>")}${T("</div>\n    <p class=\"detail-warning\">게임의 정적 종족 및 기술 정의 기준입니다. 전투 중 강화·레벨 보정 등은 포함하지 않습니다.</p>","</div>\n    <p class=\"detail-warning\">Based on static species and move definitions. Battle buffs and level adjustments are not included.</p>")}`;
  }
  function openDetail(id){
    if(state.tab==='mysteries'){currentSpecies=null;const r=collection.mysteries.get(id);if(!r||r.hidden)return;renderMystery(r);}
    else if(['species','passives'].includes(state.tab)){const s=bySpecies.get(id);if(!s)return;currentLook='normal';renderSpecies(s);}
    else {
      currentSpecies=null;
      const r=collection[state.tab]?.get(id);if(!r)return;
      const label=r.name||name(state.tab,id);
      const isRefTab=state.tab==='abilities'||state.tab==='moves';
      const users=state.tab==='abilities'?abilityUsers.get(id)||[]:state.tab==='moves'?moveUsers.get(id)||[]:[];
      const section=state.tab==='abilities'?T("배정된 종족 (폼 포함)","Assigned species (including forms)"): T("기본 비전 알기술 후보에 등록된 종족","Species with this secret egg move");
      const missingText=!r.name?T("이 식별자는 종족 데이터에 있지만 제공된 한글 번역에 일치하는 항목이 없습니다.","No matching name in the available translation data."):T("이 항목의 정적 설명은 번역 파일에 등록되어 있지 않습니다. 런타임 효과는 게임에서 확인하세요.","No verified English description is available. Check the in-game effect.");
      $('#detail-content').innerHTML=`<div class="detail-top detail-ref">${mediaImage(state.tab,id,label,true)}<div><h2 id="detail-title">${esc(label)}</h2><div class="detail-id">${esc(id)}${r.key&&r.key!==id?' · '+esc(r.key):''}</div></div></div>${r.group?`<span class="dex-group">${esc(r.group)}</span>`:''}${isRefTab?renderCombat(r):''}${state.tab==='items'?renderItem(r):''}<p class="label">${state.tab==='balls'?T("포획 효과","Capture effect"):T("효과 및 설명","Effects & description")}</p><p class="locale-effect">${esc(r.desc||missingText)}</p>${EN&&!r.desc&&r.koDesc?`<p class="muted small">Korean source (English translation pending)</p><p lang="ko" class="locale-effect">${esc(r.koDesc)}</p>`: ''}${isRefTab?`<p class="label">${section} · ${fmt(users.length)}${T("종</p><div class=\"chips\">"," species</p><div class=\"chips\">")}${users.length?chips(users,'species'):T("<span class=\"muted small\">기본 목록에 직접 등록된 종족 없음</span>","<span class=\"muted small\">No species directly listed</span>")}</div><p class="detail-warning">${r.referenced?T("종족·폼 또는 기본 비전 알기술 목록에 직접 참조되어 있습니다.","Directly referenced by species, forms or default secret egg moves."):T("기본 비전 알기술 또는 배정 특성 목록에 직접 참조되지 않은 항목입니다. 실제 구현·해금 여부는 게임 내에서 확인하세요.","Not directly referenced by default secret egg moves or assigned abilities. Check implementation and unlock status in-game.")}</p>`:''}`;
    }
    if(state.tab==='abilities'){
      const refs=passiveUsers.get(id)||[];
      $('#detail-content').insertAdjacentHTML('beforeend',`${T("<p class=\"label\">기본 패시브 후보로 직접 등록 · ","<p class=\"label\">Direct passive choices · ")}${fmt(refs.length)}${T("종</p><div class=\"chips\">"," species</p><div class=\"chips\">")}${refs.length?chips(refs,'species'):T("<span class=\"muted small\">직접 등록된 종족 없음</span>","<span class=\"muted small\">No directly listed species</span>")}</div>`);
    }
    if(state.tab==='abilities'){
      const refs=familyPassiveUsers.get(id)||[];
      $('#detail-content').insertAdjacentHTML('beforeend',`${T("<p class=\"label\">스타팅 계열 선택 후보 · ","<p class=\"label\">Starter family choices · ")}${fmt(refs.length)}${T("종</p><div class=\"chips\">"," species</p><div class=\"chips\">")}${refs.length?chips(refs,'species'):T("<span class=\"muted small\">계열 등록값 없음</span>","<span class=\"muted small\">No family entries</span>")}</div>`);
    }
    if(state.tab==='moves'){
      const refs=hatchUsers.get(id)||[];
      $('#detail-content').insertAdjacentHTML('beforeend',`${T("<p class=\"label\">일반 부화 알기술 후보 · ","<p class=\"label\">Regular hatch egg moves · ")}${fmt(refs.length)}${T("종 (폼 합산)</p><div class=\"chips\">"," species (all forms)</p><div class=\"chips\">")}${refs.length?chips(refs,'species'):T("<span class=\"muted small\">등록값 없음</span>","<span class=\"muted small\">None listed</span>")}</div>`);
    }
    if(!dialog.open)dialog.showModal();
  }
  $('#dex-results').addEventListener('click',e=>{const b=e.target.closest('[data-dex-id]');if(b)openDetail(b.dataset.dexId);});
  $('#detail-content').addEventListener('click',e=>{const b=e.target.closest('[data-form]'),l=e.target.closest('[data-look]');if(!currentSpecies)return;if(b)renderSpecies(currentSpecies,+b.dataset.form);else if(l&&Object.hasOwn(lookLabels,l.dataset.look)){currentLook=l.dataset.look;renderSpecies(currentSpecies,currentForm);}});
  // Coupon time status uses browser's actual clock; always display KST dates.
  const kst=d=>new Intl.DateTimeFormat((EN?'en-US':'ko-KR'),{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(d));
  function renderCoupons(){
    const now=Date.now();
    $('#coupon-grid').innerHTML=coupons.map(c=>{
      const active=now>=Date.parse(c.start)&&now<=Date.parse(c.end);
      const label=active?T("기간 내","Active"):now<Date.parse(c.start)?T("예정","Upcoming"):T("기간 종료","Expired");
      return `<article class="coupon-card"><div class="status ${active?'':'inactive'}">${label}</div><h2>${esc(c.name)}</h2><code>${esc(c.code)}</code><p class="date">${kst(c.start)} ~ ${kst(c.end)} (KST)</p><ul class="rewards">${c.rewards.map(r=>`<li>${esc(r.name)} × ${fmt(r.amount)}</li>`).join('')}</ul><button class="button secondary" type="button" data-copy="${esc(c.code)}${T("\">코드 복사</button></article>","\">Copy code</button></article>")}`;
    }).join('');
  }
  async function copyCode(code){
    if(navigator.clipboard&&window.isSecureContext){try{await navigator.clipboard.writeText(code);return true;}catch{}}
    const el=document.createElement('textarea');el.value=code;el.style.cssText='position:fixed;left:-10000px;top:0';document.body.append(el);el.select();
    let ok=false;try{ok=document.execCommand('copy');}catch{}el.remove();return ok;
  }
  $('#coupon-grid').addEventListener('click',async e=>{
    const b=e.target.closest('[data-copy]');if(!b)return;const ok=await copyCode(b.dataset.copy);
    b.textContent=ok?T("복사 완료","Copied"):T("직접 선택해 복사하세요","Select and copy manually");$('#copy-status').textContent=ok?T("쿠폰 코드가 복사되었습니다.","Coupon code copied."):T("복사하지 못했습니다. 코드를 직접 선택하세요.","Could not copy. Select the code manually.");
    setTimeout(()=>{b.textContent=T("코드 복사","Copy code");},2200);
  });
  // Set up navigation before rendering data. Links work even when the hash is already selected.
  window.addEventListener('hashchange',renderRoute);
  document.addEventListener('click',e=>{
    const a=e.target.closest('a[href^="#"]');
    if(!a||e.defaultPrevented||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey||e.button!==0)return;
    const hash=a.getAttribute('href');
    const page=hash.slice(1).split('/')[0];
    if(!Object.hasOwn(routeNames,page))return;
    e.preventDefault();
    if(location.hash!==hash){location.hash=hash;}else{renderRoute();}
  });
  try{renderCoupons();}catch(e){console.error(T("[Hidden Epic] 쿠폰 표시 오류:","[Hidden Epic] Coupon rendering error:"),e);}
  window.HE_SITE_READY=true;
  renderRoute();
})();

(() => {
  'use strict';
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
  for(const row of L.items)if(R.items[row.id]?.description)row.desc=R.items[row.id].description;
  Object.assign(N.species,L.species);
  for(const group of ['abilities','moves'])for(const r of L[group])if(r.name)N[group][r.id]=r.name;
  for(const m of C.modes){const key={CLASSIC:'classic',ANOTHER:'another'}[m.en];if(key&&L.modes[key])m.name=L.modes[key];}
  L.mysteries=window.HE_MYSTERY?.entries||[];
  const localeTabs=['abilities','moves','items','berries','balls','cards','strategies','mysteries'];
  const collection=Object.fromEntries(localeTabs.map(k=>[k,new Map(L[k].map(x=>[x.id,x]))]));
  const couponItemNames={GOLDEN_EXP_CHARM:'황금경험치부적',GOLDEN_EGG:'황금알',LUCKY_EGG:'행복의알',SHINY_CHARM:'빛나는부적',MARK_CHARM:'증표부적'};
  for(const c of coupons)for(const r of c.rewards)for(const [key,old] of Object.entries(couponItemNames))if(r.name===old&&collection.items.get(key)?.name)r.name=collection.items.get(key).name;
  const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const clean=id=>String(id||'').replace(/_/g,' ').toLowerCase().replace(/\b\w/g,c=>c.toUpperCase());
  const name=(type,id)=>N[type]?.[id] || clean(id);
  const fmt=n=>new Intl.NumberFormat('ko-KR').format(n);
  const chips=(ids,group)=>ids.map(x=>`<span class="chip" title="${esc(x)}">${esc(name(group,x))}</span>`).join('');
  const typeTags=types=>types.map(t=>`<span class="type" data-type="${esc(t)}">${esc(name('types',t))}</span>`).join('');
  $$('[data-link]').forEach(a=>{ const url=C.links[a.dataset.link]; if(url) a.href=url; });
  $('#modes').innerHTML=C.modes.map(m=>`<article class="mode-card"><span class="en">${esc(m.en)}</span><h3>${esc(m.name)}</h3><div class="floor">${fmt(m.floor)}<small>층</small></div><p>${esc(m.desc)}</p></article>`).join('');
  $('#timeline').innerHTML=C.updates.map(u=>`<article class="update-entry"><time datetime="${u.date.replaceAll('.','-')}">${esc(u.date)}</time><h2>${esc(u.title)}</h2><ul>${u.points.map(p=>`<li>${esc(p)}</li>`).join('')}</ul></article>`).join('');
  const menu=$('#menu-toggle'), nav=$('#navigation');
  function setMenu(open){menu.setAttribute('aria-expanded',String(open));menu.setAttribute('aria-label',open?'메뉴 닫기':'메뉴 열기');nav.classList.toggle('open',open);}
  menu.addEventListener('click',()=>setMenu(!nav.classList.contains('open')));
  nav.addEventListener('click',e=>{if(e.target.closest('a'))setMenu(false);});
  const routeNames={home:'홈',guide:'게임 가이드',dex:'도감',types:'타입 상성표',updates:'패치노트',coupons:'쿠폰',download:'다운로드'};
  let route='home';
  function renderRoute(){
    const [page,sub]=location.hash.slice(1).split('/');
    if(page==='main') { $('#main').focus(); return; }
    route=Object.hasOwn(routeNames,page)?page:'home';
    $$('[data-view]').forEach(s=>s.hidden=s.dataset.view!==route);
    $$('[data-nav]').forEach(a=>{const active=a.dataset.nav===route;a.classList.toggle('active',active);if(active)a.setAttribute('aria-current','page');else a.removeAttribute('aria-current');});
    document.title=(route==='home'?'Hidden Epic':routeNames[route]+' | Hidden Epic')+' · 탐사대 기록보관소';
    const status=$('#site-status');
    status.hidden=true;status.textContent='';
    try{
      if(route==='guide')renderGuide(sub||'start');
      if(route==='dex')setTab(['species','passives',...localeTabs].includes(sub)?sub:'species',false);
      if(route==='types')renderTypeChart();
    }catch(error){
      console.error('[Hidden Epic] 페이지 표시 오류:',error);
      status.textContent='페이지를 표시하는 중 오류가 발생했습니다. F12 콘솔의 오류를 확인하거나 홈페이지 통합판을 다시 압축 해제해 주세요.';
      status.hidden=false;
      if(route==='dex')$('#dex-results').textContent='도감 데이터 표시 실패';
    }
    setMenu(false);if($('#dex-dialog').open)$('#dex-dialog').close();
    window.scrollTo(0,0);
  }
  // Guide: article IDs are stable linkable hash routes.
  const groups=[...new Set(C.guides.map(g=>g.group))];
  $('#guide-nav').innerHTML=groups.map(g=>`<div class="guide-group">${esc(g)}</div>${C.guides.filter(x=>x.group===g).map(x=>`<a class="guide-link" data-guide="${x.id}" href="#guide/${x.id}">${esc(x.title)}</a>`).join('')}`).join('')+'<div class="guide-group">비교 및 참고</div><a class="guide-link" data-guide="compare" href="#guide/compare">본가·원본·히든에픽</a>';
  function renderGuide(id){
    if(id==='compare'){
      $('#guide-content').innerHTML=`<h2>본가·원본 포켓로그·히든에픽 비교</h2><p class="lead">본가는 전통적인 육성형 RPG 작품을 기준으로 요약했습니다. 작품별로 세부 규칙이 다릅니다.</p><div class="table-scroll" tabindex="0" aria-label="가로로 스크롤 가능한 비교표"><table class="comparison"><thead><tr><th>항목</th><th>포켓몬 본가</th><th>원본 포켓로그</th><th>히든에픽</th></tr></thead><tbody>${C.comparisons.map(row=>`<tr><th scope="row">${esc(row[0])}</th>${row.slice(1).map(x=>`<td>${esc(x)}</td>`).join('')}</tr>`).join('')}</tbody></table></div><p class="sources">참고: <a href="${C.links.mainline}" target="_blank" rel="noopener">본가 스칼렛 공식 소개</a> · <a href="${C.links.original}" target="_blank" rel="noopener">원본 포켓로그 가이드</a> · <a href="${C.links.originalDiff}" target="_blank" rel="noopener">원본 차이점 위키</a></p>`;
    } else {
      const g=C.guides.find(x=>x.id===id)||C.guides[0];id=g.id;
      $('#guide-content').innerHTML=`<p class="kicker">${esc(g.group)}</p><h2>${esc(g.title)}</h2><p class="lead">${esc(g.lead)}</p><h3>이용 안내</h3><ul>${g.points.map(p=>`<li>${esc(p)}</li>`).join('')}</ul><div class="notice"><p>세부 확률·보정 수치와 예외 규칙은 최신 게임 내 설명을 우선해 주세요.</p></div><a class="button secondary" href="#dex/species">도감에서 데이터 찾아보기 →</a>`;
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
  const typeOpts=[...new Set([...D.species.flatMap(s=>s.types),...B.moves.map(m=>m.type)])].sort((a,b)=>name('types',a).localeCompare(name('types',b),'ko'));
  $('#type-filter').insertAdjacentHTML('beforeend',typeOpts.map(t=>`<option value="${esc(t)}">${esc(name('types',t))}</option>`).join(''));
  const tabs={species:['포켓몬',D.species.length],mysteries:['미스터리몬스터',L.mysteries.length],passives:['패시브',D.species.filter(s=>R.passives[s.id]||R.passives[G.roots[s.id]]).length],abilities:['특성',L.abilities.length],moves:['기술',L.moves.length],items:['도구',L.items.length],berries:['열매',L.berries.length],balls:['몬스터볼',L.balls.length],cards:['트레이너 카드',L.cards.length],strategies:['트레이너 전략',L.strategies.length]};
  $('#catalog-tabs').innerHTML=Object.entries(tabs).map(([id,[label,n]])=>`<button class="catalog-tab" type="button" data-tab="${id}" aria-pressed="false">${label}<span>${fmt(n)}</span></button>`).join('');
  const contexts={
    species:'종족값, 특성, 진화 연결, 스타팅 코스트, 비전 및 일반 알기술 후보를 조회합니다. 개인 해금·편집 상태는 게임에서 확인하세요.',
    mysteries:'등록된 미스터리몬스터의 타입, 종족값, 특성 및 습득 기술을 확인합니다.',
    passives:'종족별 직접 정의와 스타팅 화면의 진화 계열 패시브 후보를 구분해 표시합니다. 스타팅 코스트 및 슬롯당 사탕 가격을 함께 확인할 수 있습니다.',
    abilities:'한글 효과와 실제 정의의 특성 무시·복사·교체·억제 등 기본 규칙을 표시합니다. 배정 및 실제 발동은 전투 조건에 따라 달라집니다.',
    moves:'기술 정의에 등록된 기본 타입·분류·위력·명중률·PP·우선도와 한글 효과입니다. 실제 수치는 전투 중 변할 수 있습니다.',
    items:'한글 효과와 확인 가능한 기본 중첩 상한 및 일부 상세 수치를 표시합니다. 도구에 따라 예외·동적 수치가 존재합니다.',
    berries:'열매 이름과 효과입니다.',
    balls:'몬스터볼별 포획 효과입니다. 조건에 따라 실제 포획 성공 여부가 달라집니다.',
    cards:'트레이너 카드별 효과를 확인할 수 있습니다.',
    strategies:'트레이너 전략의 슬롯 구성과 효과를 확인할 수 있습니다.'
  };
  $('#catalog-tabs').addEventListener('click',e=>{const b=e.target.closest('[data-tab]');if(b){if(location.hash==='#dex/'+b.dataset.tab)setTab(b.dataset.tab,false);else location.hash='dex/'+b.dataset.tab;}});
  function setTab(tab,reset=true){
    if(state.tab!==tab){state.tab=tab;state.page=1;state.type='';state.category='';state.sort='default';state.query='';$('#dex-search').value='';$('#type-filter').value='';$('#category-filter').value='';$('#dex-sort').value='default';}
    if(reset){state.query='';$('#dex-search').value='';}
    renderDex();
  }
  function norm(s){return String(s??'').toLocaleLowerCase().replace(/[_\s-]+/g,'');}
  function searchMatch(fields){ const q=norm(state.query);return !q||fields.some(v=>norm(v).includes(q));}
  const moveCategories={PHYSICAL:'물리',SPECIAL:'특수',STATUS:'변화'};
  const targetNames={USER:'자신',NEAR_OTHER:'인접한 다른 포켓몬',ALL_NEAR_ENEMIES:'인접한 모든 적',RANDOM_NEAR_ENEMY:'인접한 무작위 적',USER_SIDE:'아군 진영',ATTACKER:'공격한 상대',ALL_NEAR_OTHERS:'인접한 모든 다른 포켓몬',CURSE:'저주 전용 규칙',ENEMY_SIDE:'적 진영',ALL:'모든 포켓몬',BOTH_SIDES:'양쪽 진영',NEAR_ENEMY:'인접한 적',PARTY:'파티',NEAR_ALLY:'인접한 아군',USER_AND_ALLIES:'자신과 아군',USER_OR_NEAR_ALLY:'자신 또는 인접한 아군',ALL_ENEMIES:'모든 적',ALL_OTHERS:'자신을 제외한 모든 포켓몬',ALLY:'아군'};
  const flagNames={punchingMove:'펀치',kickMove:'킥',bitingMove:'물기',slicingMove:'베기',soundBased:'소리',windMove:'바람',pulseMove:'파동',ballBombMove:'탄·폭탄',danceMove:'춤',powderMove:'가루',recklessMove:'반동 계열',risingMove:'공중 상승',lightMove:'빛',beamMove:'광선',wingMove:'날개',triageMove:'회복 관련',ignoresProtect:'방어 무시',ignoresSubstitute:'대타 무시',ignoresAbilities:'특성 무시',reflectable:'반사 가능'};
  const signed=n=>n>0?'+'+n:String(n);
  const powerText=m=>m.category==='STATUS'?'—':m.power<0?'가변·특수':String(m.power);
  const accuracyText=m=>m.accuracy<0?'기본 판정 생략':m.accuracy+'%';
  const genText=n=>n>0&&n<100?n+'세대':'코드 '+n;
  const statusText=m=>m.implementation==='partial'?'부분 구현 표시':m.implementation==='unimplemented'?'미구현 표시':'';
  const yesno=v=>v===true?'예':v===false?'아니요':'확인 필요';
  function rowsForTab(){
    let rows;
    switch(state.tab){
      case 'species':
      case 'passives':
        rows=D.species.filter(s=>(state.tab!=='passives'||R.passives[s.id]||R.passives[G.roots[s.id]])&&(!state.type||s.types.includes(state.type))&&searchMatch([s.id,name('species',s.id),...s.types.flatMap(t=>[t,name('types',t)]),...s.abilities.flatMap(a=>[a,name('abilities',a)]),...Object.values(R.passives[s.id]||{}).flat().flatMap(a=>[a,name('abilities',a)]),...Object.values(R.passives[G.roots[s.id]]||{}).flat().flatMap(a=>[a,name('abilities',a)]),...eggSearch(s.id).flatMap(m=>[m,name('moves',m)])]));
        break;
      case 'moves':
        rows=L.moves.filter(x=>(!state.type||x.combat?.type===state.type)&&(!state.category||x.combat?.category===state.category)&&searchMatch([x.id,x.key,x.name,x.desc,x.combat?.type,name('types',x.combat?.type),moveCategories[x.combat?.category],...(x.combat?.flags||[]).map(f=>flagNames[f])]));
        break;
      default:
        rows=L[state.tab].filter(x=>searchMatch([x.id,x.key,x.name,x.desc,x.group,x.originalName,...(x.itemTargets||[]),...(state.tab==='mysteries'?[...(x.types||[]).map(t=>name('types',t)),...(x.abilities||[]).filter(a=>a!=='NONE').map(a=>name('abilities',a)),...(x.moves||[]).map(m=>name('moves',m.move))]:[]),name(state.tab,x.id),...(state.tab==='items'?C.items.filter(o=>norm(o.id)===norm(x.id)).map(o=>o.name):[])]));
        break;
    }
    if(state.sort==='bst'&&['species','passives'].includes(state.tab))rows.sort((a,b)=>b.bst-a.bst);
    if(state.tab==='moves'&&['power','accuracy','pp','priority'].includes(state.sort)){
      const field=state.sort;
      const score=x=>{const n=x.combat?.[field];return n===undefined||((field==='power'||field==='accuracy')&&n<0)?-Infinity:n;};
      rows=rows.slice().sort((a,b)=>{const va=score(a),vb=score(b);return va===vb?0:vb>va?1:-1;});
    }
    if(state.sort==='name')rows.sort((a,b)=>(a.name||name(state.tab==='passives'?'species':state.tab,a.id)).localeCompare(b.name||name(state.tab==='passives'?'species':state.tab,b.id),'ko'));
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
    if(!M.ready||count===0){el.hidden=false;el.textContent='도감 이미지가 아직 생성되지 않았습니다. 이미지 패치의 README에 있는 로컬 추출 명령을 실행해 주세요.';}else{el.hidden=true;el.textContent='';}
  }
  document.addEventListener('error',e=>{
    if(!e.target.matches?.('.dex-art img'))return;
    e.target.closest('.dex-art').hidden=true;
    const el=$('#media-status');if(el){el.hidden=false;el.textContent='일부 도감 이미지 파일을 읽을 수 없습니다. 이미지 추출 명령을 다시 실행하고 새로고침해 주세요.';}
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
    $('#dex-search').placeholder=['species','passives'].includes(state.tab)?'포켓몬·타입·특성·패시브·기술 검색':state.tab==='moves'?'기술 이름·효과·타입·분류 검색':'한글 이름·효과·영문 ID 검색';
    const rows=rowsForTab(),pages=Math.max(1,Math.ceil(rows.length/PAGE));
    state.page=Math.min(Math.max(state.page,1),pages);
    $('#dex-count').textContent=`${fmt(rows.length)}개 결과 · ${state.page}/${pages} 페이지`;
    $('#dex-results').innerHTML=rows.length?rows.slice((state.page-1)*PAGE,state.page*PAGE).map(r=>{
      if(state.tab==='mysteries'&&r.hidden)return '<div class="dex-card mystery-hidden"><h3>???</h3></div>';
      const label=r.name||name(state.tab==='passives'?'species':state.tab,r.id);
      const desc=r.desc?`<p class="dex-description">${esc(r.desc)}</p>`:'';
      const m=r.combat;
      const moveLine=state.tab==='moves'&&m?`<div class="combat-tags"><div class="types">${typeTags([m.type])}</div><span class="chip">${esc(moveCategories[m.category])}</span></div><div class="combat-mini"><span>위력 <strong>${esc(powerText(m))}</strong></span><span>명중 <strong>${esc(accuracyText(m))}</strong></span><span>PP <strong>${m.pp}</strong></span></div>`:'<div class="muted small" style="margin-top:8px">정의 데이터 미확인</div>';
      const abilityLine=state.tab==='abilities'&&m?`<div class="combat-tags"><span class="chip">${esc(genText(m.generation))}</span>${m.ignorable?'<span class="chip">특성 무시 가능</span>':''}${!m.suppressable?'<span class="chip">억제 불가</span>':''}${statusText(m)?`<span class="chip">${esc(statusText(m))}</span>`:''}</div>`:'<div class="muted small" style="margin-top:8px">정의 데이터 미확인</div>';
      const meta=state.tab==='mysteries'?`<div class="dex-meta"><div class="types">${typeTags(r.types||[])}</div><span class="dex-bst">종족값 ${fmt(r.bst)}</span></div>`:state.tab==='passives'?`<div class="types">${typeTags(r.types)}</div><div class="chips passive-mini">${chips(passivePreview(r.id),'abilities')}</div><span class="muted small">${R.passives[r.id]?'종족 직접 정의':'스타팅 계열 후보'}</span>`:state.tab==='species'?`<div class="dex-meta"><div class="types">${typeTags(r.types)}</div><span class="dex-bst">종족값 ${fmt(r.bst)}</span></div>`:state.tab==='abilities'?`${abilityLine}${desc}<div class="dex-meta"><span class="muted small">${r.name?'종족·폼 배정 참조 '+fmt(abilityUsers.get(r.id)?.length||0)+'종 · 패시브 '+fmt(passiveUsers.get(r.id)?.length||0)+'종':'한글 번역 미등록'}</span></div>`:state.tab==='moves'?`${moveLine}${desc}`:`${state.tab==='items'&&R.items[r.id]?.cap!==undefined?'<div class="combat-tags"><span class="chip">중첩 상한 '+R.items[r.id].cap+'</span></div>':''}${r.group?`<span class="dex-group">${esc(r.group)}</span>`:''}${desc||'<p class="muted small" style="margin-top:9px">별도 효과 설명 없음</p>'}`;
      const art=mediaImage(state.tab==='passives'?'species':state.tab,r.id,label);
      return `<button type="button" class="dex-card" data-dex-id="${esc(r.id)}"><div class="dex-card-heading">${art}<div class="dex-card-title"><h3>${esc(label)}</h3><div class="detail-id">${esc(r.id)}</div></div></div>${meta}</button>`;
    }).join(''):'<div class="empty">검색 조건에 맞는 항목이 없습니다. 다른 이름이나 영문 ID를 입력해 보세요.</div>';
    $('#dex-pagination').innerHTML=`<button class="button secondary" type="button" data-page="${state.page-1}" ${state.page<=1?'disabled':''}>← 이전</button><span>${state.page} / ${pages}</span><button class="button secondary" type="button" data-page="${state.page+1}" ${state.page>=pages?'disabled':''}>다음 →</button>`;
  }
  $('#dex-search').addEventListener('input',e=>{state.query=e.target.value;state.page=1;renderDex();});
  $('#type-filter').addEventListener('change',e=>{state.type=e.target.value;state.page=1;renderDex();});
  $('#category-filter').addEventListener('change',e=>{state.category=e.target.value;state.page=1;renderDex();});
  $('#dex-sort').addEventListener('change',e=>{state.sort=e.target.value;state.page=1;renderDex();});
  $('#clear-filters').addEventListener('click',()=>{state.query='';state.type='';state.category='';state.sort='default';state.page=1;$('#dex-search').value='';$('#type-filter').value='';$('#category-filter').value='';$('#dex-sort').value='default';renderDex();});
  $('#dex-pagination').addEventListener('click',e=>{const b=e.target.closest('[data-page]');if(b&&!b.disabled){state.page=+b.dataset.page;renderDex();$('#dex-count').scrollIntoView({block:'start',behavior:'smooth'});}});
  const statNames=['HP','공격','방어','특수공격','특수방어','스피드'];
  const formNames={'Normal':'기본','Normal Form':'기본 폼','Normal Forme':'기본 폼','Mega':'메가진화','Mega X':'메가 X','Mega Y':'메가 Y','Mega Z':'메가 Z','G-Max':'거다이맥스','E-Max':'무한다이맥스','Primal':'원시회귀','Partner':'파트너','Cosplay':'옷갈아입기','Sunny Form':'태양의 모습','Rainy Form':'빗방울의 모습','Snowy Form':'설운의 모습','Attack Forme':'어택폼','Defense Forme':'디펜스폼','Speed Forme':'스피드폼','Origin Forme':'오리진폼','Altered Forme':'어나더폼','Land Forme':'랜드폼','Sky Forme':'스카이폼','East Sea':'동쪽바다','West Sea':'서쪽바다','Heat':'히트','Wash':'워시','Frost':'프로스트','Fan':'스핀','Mow':'커트','Male':'수컷','Female':'암컷','Shield Forme':'실드폼','Blade Forme':'블레이드폼','Standard Mode':'노말모드','Zen Mode':'달마모드','Spring Form':'봄의 모습','Summer Form':'여름의 모습','Autumn Form':'가을의 모습','Winter Form':'겨울의 모습','Black':'블랙','White':'화이트','Incarnate Forme':'화신폼','Therian Forme':'영물폼','Aria Forme':'보이스폼','Pirouette Forme':'스텝폼','50% Forme':'50%폼','10% Forme':'10%폼','Midday Form':'한낮의 모습','Midnight Form':'한밤중의 모습','Dusk Form':'황혼의 모습','Solo Form':'단독의 모습','School':'군집의 모습','Dusk Mane':'황혼의 갈기','Dawn Wings':'새벽의 날개','Ultra':'울트라','Original':'오리진','Ice Face':'아이스페이스','No Ice':'나이스페이스','Full Belly Mode':'만복모양','Hangry Mode':'공복모양','Single Strike Style':'일격의 태세','Rapid Strike Style':'연격의 태세','G-Max Single Strike Style':'거다이맥스 일격','G-Max Rapid Strike Style':'거다이맥스 연격','Family of Four':'네 식구','Family of Three':'세 식구','Zero Form':'제로폼','Hero Form':'마이티폼','Chest Form':'상자폼','Roaming Form':'도보폼','Teal Mask':'벽록의 가면','Wellspring Mask':'우물의 가면','Hearthflame Mask':'화덕의 가면','Cornerstone Mask':'주춧돌의 가면','Terastal Form':'테라스탈폼','Stellar Form':'스텔라폼','Battle Bond':'유대변화'};
  function formName(f){if(formNames[f])return formNames[f];if(f.startsWith('Type: '))return name('types',f.slice(6).toUpperCase())+' 타입';if(Object.hasOwn(N.types,f.toUpperCase()))return name('types',f.toUpperCase());return f;}
  const dialog=$('#dex-dialog');
  let currentSpecies=null,currentForm=-1,currentLook='normal';
  const lookLabels={normal:'일반',common:'일반 이로치',rare:'레어 이로치',epic:'에픽 이로치'};
  function speciesArt(s,form){
    const rows=M.looks?.[s.id]?.[Math.max(0,form)],look=rows?.[currentLook];
    const oldBase=currentLook==='normal'&&form<=0&&!M.looks?M.species?.[s.id]:null;
    const src=look?.src||oldBase||(currentLook==='normal'&&form<0?M.species?.[s.id]:null);
    const note=look?.kind==='fallback'?'전용 스킨 자료 없음 · 일반 이로치 표시':look?.kind==='icon'?'전신 이미지 대신 아이콘 표시':look?.kind==='baseFallback'||(!look&&src&&!oldBase)?'폼 전용 이미지 미확인 · 기본 이미지 표시':!src?'이 이미지의 일치하는 자료가 없습니다.':'';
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
    return `<h3>스타팅 코스트별 기본 사탕 비용</h3><div class="table-scroll"><table class="comparison candy-table"><thead><tr><th>기본 코스트</th><th>패시브 1슬롯</th><th>코스트 감소 1·2차</th><th>동일종 알 가격 (부화 횟수별)</th></tr></thead><tbody>${G.priceTable.map((r,i)=>`<tr><th>${i+1}</th><td>${r.passive}개</td><td>${r.costReduction.join(' / ')}개</td><td>${r.eggCosts.map((c,j)=>j===0?c+'개 (기본)':c+'개 ('+r.eggCostReductionThresholds[j-1]+'회↑)').join(' · ')}</td></tr>`).join('')}</tbody></table></div><p class="detail-warning">개인별 보정이나 무료 업그레이드 설정은 반영하지 않은 코드상 기본 비용입니다.</p>`;
  }
  function renderStarter(s){
    const id=s.id,root=G.roots[id]??id,eOwner=G.eggOwners[id]??id,own=G.starterCosts[id],base=G.starterCosts[root],price=G.priceTable[(base??0)-1],eggPrice=G.priceTable[(G.starterCosts[eOwner]??0)-1];
    const previous=G.prev[id],next=G.next[id]||[];
    return `<p class="label">진화 계열 · 스타팅 비용</p><div class="combat-metrics growth-metrics">${metric('계열 시작종',name('species',root))}${metric('해당 종족 스타팅 코스트',own??'직접 등록 없음')}${metric('계열 시작종 기본 코스트',base??'확인 필요')}${metric('패시브 슬롯당 기본 사탕',price?price.passive+'개':'확인 필요')}${price?metric('코스트 감소 1·2차',price.costReduction.join(' / ')+'개'):''}</div><div class="evolution-links"><span>이전 진화형: </span>${previous?chips([previous],'species'):'없음'}<span>다음 진화형: </span>${next.length?chips(next,'species'):'없음'}</div>${eggPrice?`<p class="label">동일종 알 구매 · ${esc(name('species',eOwner))} 기준</p><div class="combat-metrics">${[metric('비전 알기술 1슬롯 해금',eggPrice.passive+'개'),...eggPrice.eggCosts.map((c,i)=>metric(i===0?'기본 알 가격':eggPrice.eggCostReductionThresholds[i-1]+'회 부화 이상',c+'개'))].join('')}</div>`:''}<p class="detail-warning">계열 시작종과 직접 스타팅 비용을 구분했습니다. 실제 해금 여부와 보유 사탕, 코스트 감소 상태는 계정에 따라 다릅니다.</p>`;
  }
  function renderPassive(s,form){
    const id=s.id,index=Math.max(form,0),root=G.roots[id]??id,direct=passiveFor(id,index),family=passiveFor(root,index);
    const slots=(list,kind)=>`<div class="chips passive-slots ${kind}">${list.map((ab,i)=>`<span class="chip" title="${esc(ab)}">${i+1}. ${esc(name('abilities',ab))}</span>`).join('')}</div>`;
    let html='<p class="label">기본 패시브 후보</p>';
    if(direct.length){html+=`<p class="muted small">종족 직접 정의 · ${R.passives[id][index]?'해당 폼':'0번 폼 기본값'}</p>${slots(direct,'direct-passive')}`;}
    if(root!==id&&family.length)html+=`<p class="muted small">스타팅 화면의 계열 선택 후보 · ${esc(name('species',root))}</p>${slots(family,'family-passive')}`;
    if(!direct.length&&!family.length)html+='<p class="muted small">확인 가능한 후보 없음</p>';
    return html+'<p class="detail-warning">스타팅 화면은 진화 계열 시작종 데이터를 참조합니다. 직접 정의와 계열 후보가 다른 경우 전투 중 최종 발동 후보는 추가 런타임 로직에 따릅니다.</p>';
  }
  function renderEggs(s,form){
    const {owner,secret,hatch}=eggSlots(s.id,Math.max(0,form));
    return `<p class="label">비전 알기술 · ${secret.length}개</p><p class="muted small">계열 공용 슬롯 · ${esc(name('species',owner))}</p><div class="chips secret-eggs">${secret.length?chips(secret,'moves'):'<span class="muted small">등록값 없음</span>'}</div><p class="label">일반 부화 알기술 후보 · ${hatch.length}개</p><div class="chips hatch-eggs">${hatch.length?chips(hatch,'moves'):'<span class="muted small">등록값 없음</span>'}</div><p class="detail-warning">기본 목록 기준. 비전 알기술은 사탕 해금 대상이며 일반 부화 대상에서 제외됩니다. 폼별 성별 규칙 및 비전 중복 제외를 적용했습니다. 개인 편집값·실제 해금 상태는 포함하지 않습니다.</p>`;
  }
  function renderItem(r){
    const m=R.items[r.id]||{},targets=Array.isArray(r.itemTargets)?r.itemTargets:[];
    const list=targets.length?`<p class="label">적용 대상 · ${fmt(targets.length)}개 조건</p><div class="chips item-targets">${targets.map(t=>`<span class="chip">${esc(t)}</span>`).join('')}</div><p class="detail-warning">표시한 대상은 원본 정의에 등록된 관계입니다. 폼·특성·성별·시간 등 추가 조건은 실제 플레이에서 확인하세요.</p>`:'';
    if(!m.cap&&!m.effect)return list||(!r.desc?'<p class="detail-warning">정적 데이터에서 추가 수치를 확인하지 못했습니다. 게임 내 설명을 확인하세요.</p>':'');
    return `${m.cap!==undefined?'<p class="label">코드상 기본 중첩 상한</p><div class="combat-metrics">'+metric(m.scope==='held'?'포켓몬 1마리당':'기본 스택 상한',m.cap+'개')+'</div>':''}${m.effect?'<p class="label">확인된 수치 효과</p><p class="locale-effect item-numeric-effect">'+esc(m.effect)+'</p>':''}${m.cap!==undefined?'<p class="detail-warning">기본 상한은 제공된 정의의 기본 반환값입니다. 적용 조건·기타 상한·예외 규칙에 따라 실제 보유 한도는 달라질 수 있습니다.</p>':''}${list}`;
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
    return `<p class="label">히든에픽 기본 타입 방어 상성</p><div class="matchup-groups">${typeGroups(defensiveGroups(types))}</div><p class="detail-warning">기본 타입 배율만 표시합니다. 특성·도구·기술 예외는 별도입니다.</p>`;
  }
  function renderTypeChart(){
    const diff=$('#chart-differences').checked;
    for(const b of $$('[data-chart-mode]')){const active=b.dataset.chartMode===chartMode;b.classList.toggle('active',active);b.setAttribute('aria-pressed',String(active));}
    $('#chart-change-count').textContent='일반 18타입 및 특수 2타입 · '+chartDifferenceCount+'개 상성 변경';
    $('#type-chart').innerHTML=`<caption class="sr-only">${chartMode==='hidden'?'히든에픽':'원본'} 공격 타입별 방어 상성</caption><thead><tr><th scope="col" class="chart-corner">공격 ↓<br>방어 →</th>${R.types.map(d=>`<th scope="col">${typeTags([d])}</th>`).join('')}</tr></thead><tbody>${R.types.map(a=>`<tr><th scope="row">${typeTags([a])}</th>${R.types.map(d=>{const n=R[chartMode][d][a],changed=R.hidden[d][a]!==R.original[d][a];return `<td data-atk="${a}" data-def="${d}" data-multiplier="${n}" class="chart-cell ${multiplierClass(n)} ${diff&&changed?'chart-changed':''}" title="${esc(name('types',a))} → ${esc(name('types',d))}: ${n}배${changed?' (히든에픽 '+R.hidden[d][a]+'배 / 원본 '+R.original[d][a]+'배)':''}">${multiplierText(n)}</td>`;}).join('')}</tr>`).join('')}</tbody>`;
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
    const statNote=computed!==actual.bst?`<p class="detail-warning">등록 종족값 ${fmt(actual.bst)} · 능력치 합계 ${fmt(computed)} (원본 데이터 그대로 표시)</p>`:'';
    const formButtons=s.forms.length?`<p class="label">폼 선택</p><div class="form-list"><button class="form-button ${form<0?'selected':''}" data-form="-1" type="button">기본</button>${s.forms.map((f,i)=>`<button class="form-button ${i===form?'selected':''}" data-form="${i}" type="button">${esc(formName(f.name))}</button>`).join('')}</div>`:'';
    const art=speciesArt(s,form);
    const lookButtons=M.ready?`<p class="label">이미지 선택</p><div class="form-list look-buttons">${Object.entries(lookLabels).map(([k,label])=>`<button class="form-button look-${k} ${k===currentLook?'selected':''}" aria-pressed="${k===currentLook}" data-look="${k}" type="button">${label}</button>`).join('')}</div>${art.note?`<p class="muted small">${esc(art.note)}</p>`:''}`:'';
    $('#detail-content').innerHTML=`<div class="detail-top">${art.image}<div><h2 id="detail-title">${esc(name('species',s.id))}${form>=0?' · '+esc(formName(actual.name)):''}</h2><p class="detail-id">${esc(s.id)}${s.gen?' · '+s.gen+'세대':''}</p><div class="types" style="margin-top:10px">${typeTags(actual.types)}</div></div><span class="dex-bst">종족값 ${fmt(actual.bst)}</span></div>${formButtons}${lookButtons}<p class="label">기본 능력치</p>${actual.stats.map((n,i)=>`<div class="stat-row"><span>${statNames[i]}</span><span class="stat-bar"><span class="stat-fill" style="display:block;width:${Math.min(100,Math.max(0,n/255*100))}%"></span></span><strong>${fmt(n)}</strong></div>`).join('')}${statNote}<p class="label">일반·숨겨진 특성 슬롯</p><div class="chips">${actual.abilities.map((ab,i)=>`<span class="chip" title="${esc(ab)}">${['일반 1','일반 2','숨겨진'][i]}: ${esc(name('abilities',ab))}</span>`).join('')}</div>${renderStarter(s)}${renderPassive(s,form)}${speciesWeakness(actual.types)}${renderEggs(s,form)}`;
  }
  function metric(label,value){return `<div><span>${esc(label)}</span><strong>${esc(value)}</strong></div>`;}
  function renderCombat(r){
    const m=r.combat;if(!m)return '<p class="detail-warning">현재 제공된 실제 정의 파일에서 일치하는 항목을 찾지 못했습니다. 번역 또는 참조 데이터만 표시합니다.</p>';
    if(state.tab==='moves'){
      const fields=[['위력',powerText(m)],['명중률',accuracyText(m)],['PP',m.pp],['우선도',signed(m.priority)],['추가 효과 확률',m.chance<0?'미지정':m.chance+'%'],['등록 세대',genText(m.generation)],['대상',targetNames[m.target]||m.target||'확인 필요'],['기본 접촉 여부',yesno(m.contact)]];
      return `<div class="combat-tags"><div class="types">${typeTags([m.type])}</div><span class="chip">${esc(moveCategories[m.category])}</span>${m.charging?'<span class="chip">모으는 기술</span>':''}${statusText(m)?`<span class="chip">${esc(statusText(m))}</span>`:''}</div><p class="label">기술 기본 수치</p><div class="combat-metrics">${fields.map(([k,v])=>metric(k,v)).join('')}</div>${m.flags.length?`<p class="label">정의에 명시된 분류·플래그</p><div class="chips">${m.flags.map(f=>`<span class="chip">${esc(flagNames[f]||f)}</span>`).join('')}</div>`:''}<p class="detail-warning">수치는 초기화 코드의 기본값입니다. 가변 위력, 명중률 특수 처리, 특성·필드·도구 및 사용 제한에 따라 실제 전투 결과는 달라집니다. 확률 미지정은 코드의 -1 값입니다.</p>`;
    }
    const fields=[['등록 세대',genText(m.generation)],['등장 처리 우선순위',signed(m.postSummonPriority)],['특성 무시 효과 대상',yesno(m.ignorable)],['억제 가능',yesno(m.suppressable)],['복사 가능',yesno(m.copiable)],['다른 특성으로 변경 가능',yesno(m.replaceable)],['기절 후 발동 플래그',yesno(m.bypassFaint)]];
    return `<p class="label">특성 기본 규칙</p><div class="combat-metrics">${fields.map(([k,v])=>metric(k,v)).join('')}</div>${statusText(m)?`<p class="detail-warning">${esc(statusText(m))}</p>`:''}<p class="detail-warning">기본 플래그이며 개별 기술·전투 조건 및 특수 예외에 따라 적용 결과는 달라질 수 있습니다.</p>`;
  }
  function renderMystery(r){
    if(!r||r.hidden)return;
    const known=[...new Set((r.abilities||[]).filter(a=>a&&a!=='NONE'))];
    const moves=r.moves||[];
    $('#detail-content').innerHTML=`<div class="detail-top">${mediaImage('mysteries',r.id,r.name,true)}<div><h2 id="detail-title">${esc(r.name)}</h2><p class="detail-id">${esc(r.originalName||r.id)}</p><div class="types">${typeTags(r.types||[])}</div></div><span class="dex-bst">종족값 ${fmt(r.bst)}</span></div>
    <p class="label">기본 능력치</p>${r.stats.map((n,i)=>`<div class="stat-row"><span>${statNames[i]}</span><span class="stat-bar"><span class="stat-fill" style="display:block;width:${Math.min(100,n/255*100)}%"></span></span><strong>${fmt(n)}</strong></div>`).join('')}
    <p class="label">특성</p><div class="chips">${known.length?chips(known,'abilities'):'<span class="muted small">등록 없음</span>'}</div>
    <p class="label">레벨별 습득 기술</p><div class="chips">${moves.length?moves.map(m=>`<span class="chip">Lv. ${fmt(m.level)} · ${esc(name('moves',m.move))}</span>`).join(''):'<span class="muted small">등록된 기술 없음</span>'}</div>
    <p class="detail-warning">게임의 정적 종족 및 기술 정의 기준입니다. 전투 중 강화·레벨 보정 등은 포함하지 않습니다.</p>`;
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
      const section=state.tab==='abilities'?'배정된 종족 (폼 포함)': '기본 비전 알기술 후보에 등록된 종족';
      const missingText=!r.name?'이 식별자는 종족 데이터에 있지만 제공된 한글 번역에 일치하는 항목이 없습니다.':'이 항목의 정적 설명은 번역 파일에 등록되어 있지 않습니다. 런타임 효과는 게임에서 확인하세요.';
      $('#detail-content').innerHTML=`<div class="detail-top detail-ref">${mediaImage(state.tab,id,label,true)}<div><h2 id="detail-title">${esc(label)}</h2><div class="detail-id">${esc(id)}${r.key&&r.key!==id?' · '+esc(r.key):''}</div></div></div>${r.group?`<span class="dex-group">${esc(r.group)}</span>`:''}${isRefTab?renderCombat(r):''}${state.tab==='items'?renderItem(r):''}<p class="label">${state.tab==='balls'?'포획 효과':'효과 및 설명'}</p><p class="locale-effect">${esc(r.desc||missingText)}</p>${isRefTab?`<p class="label">${section} · ${fmt(users.length)}종</p><div class="chips">${users.length?chips(users,'species'):'<span class="muted small">기본 목록에 직접 등록된 종족 없음</span>'}</div><p class="detail-warning">${r.referenced?'종족·폼 또는 기본 비전 알기술 목록에 직접 참조되어 있습니다.':'기본 비전 알기술 또는 배정 특성 목록에 직접 참조되지 않은 항목입니다. 실제 구현·해금 여부는 게임 내에서 확인하세요.'}</p>`:''}`;
    }
    if(state.tab==='abilities'){
      const refs=passiveUsers.get(id)||[];
      $('#detail-content').insertAdjacentHTML('beforeend',`<p class="label">기본 패시브 후보로 직접 등록 · ${fmt(refs.length)}종</p><div class="chips">${refs.length?chips(refs,'species'):'<span class="muted small">직접 등록된 종족 없음</span>'}</div>`);
    }
    if(state.tab==='abilities'){
      const refs=familyPassiveUsers.get(id)||[];
      $('#detail-content').insertAdjacentHTML('beforeend',`<p class="label">스타팅 계열 선택 후보 · ${fmt(refs.length)}종</p><div class="chips">${refs.length?chips(refs,'species'):'<span class="muted small">계열 등록값 없음</span>'}</div>`);
    }
    if(state.tab==='moves'){
      const refs=hatchUsers.get(id)||[];
      $('#detail-content').insertAdjacentHTML('beforeend',`<p class="label">일반 부화 알기술 후보 · ${fmt(refs.length)}종 (폼 합산)</p><div class="chips">${refs.length?chips(refs,'species'):'<span class="muted small">등록값 없음</span>'}</div>`);
    }
    if(!dialog.open)dialog.showModal();
  }
  $('#dex-results').addEventListener('click',e=>{const b=e.target.closest('[data-dex-id]');if(b)openDetail(b.dataset.dexId);});
  $('#detail-content').addEventListener('click',e=>{const b=e.target.closest('[data-form]'),l=e.target.closest('[data-look]');if(!currentSpecies)return;if(b)renderSpecies(currentSpecies,+b.dataset.form);else if(l&&Object.hasOwn(lookLabels,l.dataset.look)){currentLook=l.dataset.look;renderSpecies(currentSpecies,currentForm);}});
  // Coupon time status uses browser's actual clock; always display KST dates.
  const kst=d=>new Intl.DateTimeFormat('ko-KR',{timeZone:'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(d));
  function renderCoupons(){
    const now=Date.now();
    $('#coupon-grid').innerHTML=coupons.map(c=>{
      const active=now>=Date.parse(c.start)&&now<=Date.parse(c.end);
      const label=active?'기간 내':now<Date.parse(c.start)?'예정':'기간 종료';
      return `<article class="coupon-card"><div class="status ${active?'':'inactive'}">${label}</div><h2>${esc(c.name)}</h2><code>${esc(c.code)}</code><p class="date">${kst(c.start)} ~ ${kst(c.end)} (KST)</p><ul class="rewards">${c.rewards.map(r=>`<li>${esc(r.name)} × ${fmt(r.amount)}</li>`).join('')}</ul><button class="button secondary" type="button" data-copy="${esc(c.code)}">코드 복사</button></article>`;
    }).join('');
  }
  async function copyCode(code){
    if(navigator.clipboard&&window.isSecureContext){try{await navigator.clipboard.writeText(code);return true;}catch{}}
    const el=document.createElement('textarea');el.value=code;el.style.cssText='position:fixed;left:-10000px;top:0';document.body.append(el);el.select();
    let ok=false;try{ok=document.execCommand('copy');}catch{}el.remove();return ok;
  }
  $('#coupon-grid').addEventListener('click',async e=>{
    const b=e.target.closest('[data-copy]');if(!b)return;const ok=await copyCode(b.dataset.copy);
    b.textContent=ok?'복사 완료':'직접 선택해 복사하세요';$('#copy-status').textContent=ok?'쿠폰 코드가 복사되었습니다.':'복사하지 못했습니다. 코드를 직접 선택하세요.';
    setTimeout(()=>{b.textContent='코드 복사';},2200);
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
  try{renderCoupons();}catch(e){console.error('[Hidden Epic] 쿠폰 표시 오류:',e);}
  window.HE_SITE_READY=true;
  renderRoute();
})();

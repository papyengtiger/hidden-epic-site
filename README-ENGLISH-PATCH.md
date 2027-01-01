# Hidden Epic 홈페이지 한영 전환 패치 (2027-01-02)

## 적용

- 대상: 기존 `C:\Game\hidden-epic-site` 저장소 (2027 신년 / SiteFullDataSync 적용판).
- 기존 게임 프로젝트가 아니라 **홈페이지 폴더**입니다.
- ZIP을 해당 폴더에 압축 해제하고 같은 이름의 파일만 덮어씁니다.
- 이미지/도감 원본/게임 세이브 파일은 포함하거나 변경하지 않습니다.
- 기존 홈페이지의 데이터를 유지하며, 페이지 오른쪽 위 한국어/English 선택을 추가합니다.
- 첫 방문에는 브라우저 언어를 사용합니다(한국어 브라우저는 한국어, 그 외 영어).
- 선택은 로컬 저장소에 저장됩니다. 언어 전환 시 현재 해시 페이지를 유지하며 검색·필터 상태와 열린 상세창은 초기화됩니다.
- 영어 직접 링크: https://papyengtiger.github.io/hidden-epic-site/?lang=en
- 한국어 직접 링크: https://papyengtiger.github.io/hidden-epic-site/?lang=ko
- 특정 페이지 예시: `?lang=en#dex/species`, `?lang=en#types`

## 번역 범위

홈, 게임 가이드, 본가/원본/히든에픽 비교, 도감 UI와 상세 수치, 상성표/타입 고유 효과,
패치노트, 쿠폰, 다운로드 화면을 영어로 볼 수 있습니다. 
게임 자체의 언어 설정을 변경하는 패치는 아닙니다.

이미 제공된 영문 게임 locale에서 공개 도감 ID와 일치하는 이름 및 설명을 추출했습니다.
포켓몬 이름 1,082개, 특성 이름 310개, 기술 이름 958개, 도구 이름 353개를 비롯해
열매, 트레이너 카드, 전략 이름과 효과의 일부를 연결했습니다. 몬스터볼은 공개된 40개 효과를 직접 번역했습니다.
영문 설명은 한국어 원본과 비교해 현재 공개 설명과 일치하는 항목만 추출했으며,
EN locale 자체의 내용이 최신 밸런스와 완전히 일치하는지는 별도 검증이 필요합니다.
미번역 이름은 식별자를 보기 좋게 표시하고, 미번역 효과는 상세창에서 명시적으로 한국어 원문을 제공합니다.
일부 도구의 상세 수치와 진화 조건은 한국어 원문으로 남습니다.
기존에 공개된 데이터만 활용하며 숨겨진 미스터리몬스터는 기존과 똑같이 가려집니다.

## 향후 데이터 자동 갱신

기존 자동 갱신 도구에 영어 추출 단계를 뒤에 추가했습니다.
게임의 `locales/en` 및 `locales/ko` 데이터와 기존 공개 도감에 있는 ID만 사용합니다.
비공개 제외 목록 파일은 기존대로 사이트 저장소 외부에 유지하세요. 
수동 단독 영문 추출이 필요한 경우 CMD에서 (기존 비공개 목록 경로에 맞게 수정):

```cmd
cd /d C:\Game\hidden-epic-site
set "HE_PRIVATE_EXCLUDES=C:\Game\hidden-epic-private-excludes.txt"
node tools\export-english-locales.cjs C:\Game\pokerogue-hidden-epic\locales\en C:\Game\pokerogue-hidden-epic\locales\ko
```

수동 가이드/패치노트의 새 한국어 문장은 `assets/ui-en.js` 내
`HE_CONTENT_TEXT_EN`의 대응 문장을 추가해야 영어로 표시됩니다.
번역을 추가하지 않은 문장은 한국어 원문임을 명시합니다.

## 확인 및 배포

1. 기존 홈페이지의 index.html을 열거나 로컬 HTTP 서버에서 접속합니다.
2. 한국어/English를 각각 선택하여 홈, 가이드, 도감, 상성표, 다운로드를 확인합니다.
3. 파일 상태 확인 후 아래 명령으로 홈페이지 저장소에 반영할 수 있습니다.

```cmd
cd /d C:\Game\hidden-epic-site
git status
git add index.html assets/app.js assets/styles.css assets/ui-en.js assets/language.js assets/locale-en-data.js tools/export-english-locales.cjs tools/update-hidden-epic-site.cjs README-ENGLISH-PATCH.md
git commit -m "Add Korean and English website localization"
git push origin main
```

실제 GitHub 업로드는 자동으로 진행하지 않았습니다.
JavaScript 구문 검사와 모의 DOM 환경에서 양쪽 언어의 페이지, 10개 도감 탭과 상세 표시,
검색, 400칸 상성표, 51개 차이 및 데이터 수 유지, 공개 ID 제한을 검사했습니다.
이 환경의 Chromium 실행 파일이 없어 실제 브라우저의 레이아웃, 언어 전환 후 탐색,
모바일 표시 등은 사용자 브라우저에서 최종 확인이 필요합니다.

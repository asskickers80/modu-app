# 모두(Modu) — 개발 현황 STATUS.md

## 2026-12-08 공통 백엔드 적용 기록 수신

PC에서 관리형 DB migration과 공통 Edge 배포·선택 QA 4계정/3신규행 실제 API 검증을 마쳤다. 대표 승인 범위에서 Codex가 SQL 작성/영향 검토/적용을 통합 담당했다. 갱신 계약·단계 오더·[검증 기록](verification-managed-core-2026-12-08.md)을 이 저장소에 문서로 배치했다. 앱 제품 코드는 변경하지 않았고 이번 모바일 build/Playwright는 실행하지 않았다. 실제 앱 화면의 서버 전환과 PC↔앱 화면 왕복은 미완료다. 아래 최종 앱 코드/검증 수는 과거 결과다.


> 최종 업데이트: 2026-11-10 (PC 공유 데이터 마무리·실제 적재/로고 연결)
> 빌드: ✅ `npm run build` 성공 · lint 4종(pricing·copy·brand·seller-first) 통과  
> 테스트: Playwright **839 passed, 1 skipped** · 운영 공개49검사 통과, 테스트 외부 API 실호출0
> 마지막 앱 코드 커밋: `93a9ce7` (이후 이력은 문서 마감)
> 현재 스냅샷·다음 할 일은 루트 `PROGRESS.md` 가 단일 현황판. 이 문서는 세션별 이력이다.

## 완료 (2026-11-09~10 — PC 공유 데이터 마무리)

- 앱 `93a9ce7`: 업체 상세의 분류·서비스·소재지/서비스 지역·전국/비대면·소개글 공개 설정 표시. 업체 한마디를 실제 업체 UUID와 listings.user_id 소유자로 검증. 기존 NULL 업체 초대를 임의 연결하지 않음.
- 실제 FK 조회200, 전체 Playwright **839 passed, 1 skipped**(기존 조건부 로고 검사), 집중17 passed, lint/build 성공. 양도인 E1 로직 무변경·E1 스냅샷 통과. AI 호출·정책 임계값·스키마/RLS 변경 없음.
- `93a9ce7` 운영 배포 READY와 실제 정식 URL 확인. PC와 같은 실제3UUID를 6상세에서 대조, 업체 목록/프랜차이즈 포함8페이지49검사 통과. 모든 테스트 쓰기·외부 API 차단, 실제 발송/쓰기0.
- 신규 예시949건(양도240/상가240/업체469)을 두 기존 소유 계정475/474건으로 적재. 기존21건 유지. 대표의 기존 DyingBreed 로그인 확인을 받아 같은 기기 연결만 예외로 유지. 계정 생성/통합/기존행 귀속 변경 없음.
- 로고1505개 SHA 일치·DB1543동명 행 연결, 다른브랜드6행 보존, 원검증일2026-09-26 유지. 데이터 내용·소유배분·업체 서비스/지역·로고URL 전수 읽기 대조 완료.
- 상세 증거는 PC 저장소의 `docs/verification-shared-parity-2026-11-10.md`. 이번 세션은 실제 로그인 편집/DM 발송·정식 서비스 보안 전환을 완료했다고 주장하지 않는다.

---

## 완료 (2026-09-14~22 — 브랜드·판매자 우선·탐색 완화·기업회원)

| 날짜 | 오더 | 내용 | SQL |
|---|---|---|---|
| 09-14 | 새 로고 적용 | 확정 원본 1장에서 자산 10종 파생·화면 배치(가로형/심볼/실루에트 자리 구분) | — |
| 09-15 | 판매자 우선 원칙 | 타 사용자 화면에서 등록일·가격 변동 이력 제거, 가격 알림 판매자 선택제, 최근 확인일 [아직 있어요] | ✅ 실행됨 |
| 09-16 | 심볼 벡터화 | 확정 로고 기하를 벡터로 고정·앱 전체 통일(작은 크기 뭉개짐 해결) | — |
| 09-21 | 탐색 조건 풀기·저장 조건 | 0건·소수건 완화 사다리(모델 호출 0)·저장 조건 새 매물 알림·수요 집계 | ✅ 실행됨 |
| 09-22 | 기업회원(E1b) 실저장 | 5단계 완료가 저장하도록 배선(`listing_type='business'`) + 업종·개업연도 입력 신설 + 더미 기본값 사망 | ⚠ 3칸 대기 |

### 이번 기간 교훈
- **"저장을 붙이기 전에 무엇이 저장되는지 본다"** — E1b는 insert 한 줄이면 될 줄 알았지만, Context 기본값이 더미였고 그걸 고칠 입력이 화면에 없었다. 그대로 붙였으면 모든 업체가 '서교동 인테리어·2019년'으로 저장돈다.
- **"소비처가 이미 구조를 정해 놓았다"** — 기업회원을 별도 표로 만들 뾻했으나, 배정·상세·한마디 3곳이 이미 `listings` + `listing_type='business'` 를 읽고 있었다. 쓰는 쪽을 만들기 전에 읽는 쪽을 먼저 읽는다.
- **"카피도 사실이어야 한다"** — '수정 불가 — 검증된 사실 기반'은 사용자 입력을 받는 순간 거짓말이 된다. 국세청에서 온 것과 직접 받는 것을 문안에서 나눔다.
- **"순수 룰은 supabase 를 끌어오면 안 된다"** — 저장 함수와 같은 파일에 둔 payload 조립 룰은 `import.meta.env` 때문에 유닛 테스트가 아예 안 돌았다. `*Rules.js` 분리가 기존 패턴인 이유.
- **"타이핑 최소화와 가짜 데이터는 다르다"** — 쓰기 어려운 칸은 기본값을 박을 게 아니라 placeholder 로 예시를 보여준다. 예시는 저장되지 않는다.
- **"SQL 은 채팅에 전문으로"** — 파일 경로로 넘기면 그 자리에서 작업이 멈췘다(대표 세 번째 지적).

### 다음 후보
- **기업회원 SQL 3칸 실행** (`biz_founded`·`biz_solutions`·`biz_settings`) + `listings.listing_type` CHECK 제약에 `'business'` 허용 여부 확인
- 실제 입점 1건으로 시세 문의 배정·`/e2b/:id` 상세·[전화하기] 실동작 확인 (저장이 생겼으니 이제 가능)
- Vercel `ASK_PSEUDONYM_SALT` 등록 (없으면 빈 솔트로 동작)
- 한국부동산원 `REB_API_KEY` 발급 → `api/_rebConnector.js` PLACEHOLDER 교체
- 실기기 테스트 완주(`docs/실기기테스트_따라하기.md`)
- PLACEHOLDER 확정: 후기 블라인드 30일 / quiet 30일·계정당 2개 / 한마디 72시간·5명

---

## 완료 (2026-09-09~13 — 9월 세션군)

| 날짜 | 오더 | 내용 | SQL |
|---|---|---|---|
| 09-09 | 서비스 카드·문의 채널·온보딩 규칙 | 매출 상황 카드 1장(룰만)·기업회원 [문의하기]/[전화하기] 이원화·문의 원장 | ✅ 실행됨 |
| 09-10 | 찜·다음 행동·완성도·정부 연결 | 찜 3종과 알림 6종·소유자 카드·내 관심 화면·다음 행동 카드·완성도 '다음 1개'·정부 지원 링크 | ✅ 실행됨 |
| 09-11 | 부동산원·상호로 시작하는 등록·시세 물어보기 | 부동산원 비교선(키 대기·모의 배치)·상호 한 칸 등록 자동 채움·'모두에 시세 물어보기' 파이프라인 | ✅ 실행됨 |
| 09-12 | 후기 2종·조용히 올리기·한마디 | 별점 없는 후기(양도인 삭제권·업체 이의신청)·quiet 서버 마스킹 뷰·기업회원 한마디 승인 3개 | ✅ 실행됨 |
| 09-13 | 모두에 질문하기·갱신 리포트·질문 로그 | 3갈래 라우팅 질문 창구·② 전달 4박자·원문 90일/집계 영구·기업회원 갱신 D-7 | ✅ 실행됨 |

### 이번 기간 교훈
- **"답변이 아니라 분류가 목적"** — 질문 창구의 값은 답을 만드는 데 있지 않다. 우리가 못 답하는 축이 무엇인지 드러나고, 그게 문의와 등록 항목으로 이어지는 구조가 자산이다.
- **"말한 것은 반드시 실행한다"** — "전달하고 안내할게요"라고 띄웠으면 전달 카드와 대화 열기가 실제로 붙어야 한다. 안내 문구만 있고 행동이 없는 구현은 정직 원칙 위반이다.
- **"무료 등급 모델에는 사용자 문장을 보내지 않는다"** — 약관상 무료 등급 입력은 사람이 읽을 수 있다. 기능은 룰로 돌리고, 유료 전환 한 줄로 생성 경로를 연다(config/ai.ts tier).
- **"원문은 90일, 구조는 영구"** — 지우기 전에 축·전환으로 굳혀 두면 파기 후에도 분석이 남는다. 임베딩·벡터·user_id 직접 저장은 하지 않는다.
- **"서버 마스킹은 클라이언트 숨김이 아니다"** — quiet 매물은 DB 뷰가 값을 빼고 응답한다(9/12). 화면에서 가리는 방식이었다면 네트워크 탭에서 그대로 보였다.
- **"lint 정규식의 \\s 는 줄을 먹는다"** — 문안 lint의 줄 번호가 어긋나 오탐을 냈다. 주석 제거는 줄 수를 보존해야 한다(9/13 수정).

### 다음 후보
- Vercel `ASK_PSEUDONYM_SALT` 등록 (질문 로그 pseudonym 회전 해시 — 없으면 빈 솔트로 동작)
- 기업회원 축(E1b) 실저장 — 찜·전화·시세 문의 배정·업체 상세·한마디가 전부 이 저장 하나에 걸려 있다
- 한국부동산원 `REB_API_KEY` 발급 → `api/_rebConnector.js` PLACEHOLDER 교체
- 실기기 테스트 58단계 완주(`docs/실기기테스트_따라하기.md`)
- PLACEHOLDER 확정: 후기 블라인드 30일·삭제 흔적 표시 / quiet 30일·계정당 2개 / 한마디 72시간·5명·링크 로그인 여부 / 질문 하루 10회·만료 7일 / 갱신 D-7·D-14·3개월·성사 3건

---

## 완료 (2026-07-09~17 — 102커밋, 주제별 요약)

| 주제 | 대표 커밋 | 내용 |
|------|------|------|
| **하늘·구름 디자인 시스템** | (7/9~) | A1 스플래시(2초, 하늘 배경+화이트 심볼)·A2 구름 카드 톤 전면 적용, 역할별 페이지 배경 미세 틴트 4%, 태양 색 "모두" 강조, 아이폰/아이패드 풀블리드 |
| **A3 양도자 온보딩 개편** | b670801, b05b196, f3c88a0, 8245ef9 | 단일 카드 3문항 + 섹션 접힘/펼침. 업종 2단계 드릴다운(`categories.ts` — 8대분류+소분류+KSIC 대조+동의어 검색), 지역 2단계 드릴다운(`regions.ts` — 전국 17시도+226기초단체), 목적 문항(transfer_priority). profiles/listings 분류 3컬럼 SQL 적용(대표님 콘솔) |
| **카카오 로그인 실동작** | c2b7c43, 159cc36 | kauth/kapi CORS 미허용 → Vercel 서버 함수(`api/kakao-auth.js`) 경유 토큰 교환. redirect_uri 정식 주소 고정(`lib/appOrigin.js`)으로 배포별 KOE006 해소. 카카오 신콘솔 리다이렉트 등록(대표님). **실기기 로그인 성공 확인** |
| **네이버 로그인 실동작** | dec5653, 786fcdd | 정상 설정 앱 신규 생성(PC 웹 환경) + 서버 함수(`api/naver-auth.js`) + state CSRF 검증. 키 미설정 환경(로컬·테스트)은 더미 통과 유지 |
| **"진짜 로그인" — 계정 데이터 연속성** | a506a2d | 계정 기준 기기 ID(auth user_metadata.device_id) 동기화 — 어느 브라우저에서 로그인해도 매물·메시지 동일. 로그인 전 데이터 병합, 로그아웃 시 기기 ID 초기화 |
| **이메일 로그인 마무리 + A4 탭 구조** | a7334ad, c373886~6d245fc | 인증 에러 한국어화, 재설정 메일 정식 주소 고정. A4 로그인/회원가입 밑줄 탭(온보딩 경유=회원가입, 지름길=로그인), 소셜 버튼 슬림화 |
| **A2 다중 선택 B안** | 96fb99e, 1b4e319, 72af6b1 | 대표 역할만 온보딩, 나머지는 pending 멀티프로필 자동 등록 → 전환 시 A3 보완 모드(`?complete=1&pid=`). 목록은 localStorage(카카오 앱 전환 왕복 생존). 방문자는 중복 선택 배제 |
| **프로필 칩 + 전면 스와이프 전환** | 5d0a16c, 0a44197, 964ef83 | 공용 ProfileChips(활성=라벨 칩, 비활성=색 점), 화면 전체 좌우 스와이프로 즉시 전환(`useProfileSwipe`), 목록 끝에선 전환·추가 시트 |
| **칩·화면 불일치 구조적 차단** | a1e8878, 335745f | pending 전환을 질문 완료 시점에 확정 + `useProfileRouteSync`(뒤로가기·복원 시 라우트 기준 자동 복구) — iOS 엣지 스와이프 뒤로가기 불일치 재발 방지 + 회귀 테스트 |
| **역할 용어 통일** | 81bd43f | 온보딩 기준으로 통일: 양도인·소유주·창업자·사장님·기업회원·방문자 (칩·대시보드·폴백 문구 전체) |
| **가입/로그인 의도 명확화** | 05e0bac | 로그아웃 시 로컬 완전 초기화. 온보딩 답변 보관(`modu_onboarding_answers`) → 기존 계정 로그인 시 병합(같은 역할=갱신, 다른 역할=멀티프로필 추가·입장). **회원가입 탭 + 기존 계정 → "이미 모두 회원이에요" 확인 화면**(기존 계정으로 로그인 / 돌아가기) — 조용한 로그인 제거. 회귀 테스트 4건 |
| **A7 양도자 재구성** | 5e5cb3c | 진행 가이드를 CTA 바로 아래로, 지표는 접힌 묶음(매물 보유 시 자동 펼침), 매출 카드 옵트인 |
| **원격 오더 워크플로** | e04dab7 | `docs/REMOTE-WORK.md` — 모바일 원격 지시 체계. 외출 모드 배치(로컬, gitignore) |
| **CLAUDE.md 프로젝트 참고 섹션** | 1a140cc | 헌법 무변경, 아래에 추가: 자주 쓰는 명령어·폴더 구조·아키텍처 핵심(신원 모델/OAuth/멀티프로필/온보딩 데이터 흐름)·테스트 절차·작업 절차 요약 |
| **하네스 보강** | ba8b045 | SessionStart 훅(`git pull` 자동, `.claude/hooks/session-start.ps1`), Stop 완료검증 훅(미검증 코드 변경 시 "완료 보고 금지" 경고, `stop-verify.ps1` — 기존 인라인 훅 흡수), push 전 `git remote -v` 확인 규칙, 완료 검증 규칙(빌드+전체 테스트 통과 전 완료 보고 금지), `PROGRESS.md` 도입(/조각·/마감마다 갱신) |

### 이번 기간 교훈
- **"OAuth 검증은 차등 프로브로"** — 카카오는 아무 redirect_uri에도 로그인 화면을 보여줌. 등록 여부는 정상/비정상 URI 응답 차이로만 판정 가능
- **"앱 전환 왕복에는 sessionStorage가 죽는다"** — 카카오 앱으로 갔다 돌아오면 초기화. 왕복 생존 데이터는 localStorage
- **"불일치는 이벤트 대응이 아니라 구조로 막는다"** — 스와이프·뒤로가기 조합의 칩·화면 불일치는 라우트 기준 자동 동기화(useProfileRouteSync)로 종결
- **"더미 경로 테스트 통과 ≠ 실 OAuth 왕복 검증"** — 다중 선택 유실은 실기기 왕복에서만 재현. 외부 왕복이 끼는 기능은 저장소 생존까지 확인

### 다음 후보
- A3 나머지 역할(소유주·창업자·사장님·기업회원)에 업종/지역 드릴다운 확장
- E1 매물 등록에 분류 연결(listings 3컬럼 기록)
- 온보딩 답변 개인화(A7 인사말·시세 유도)
- 카드 컴포넌트 React "key prop spread" 경고 정리 (기능 영향 없음)
- 출시 전: OAuth 키 환경변수 이전, 네이버 검수 신청

---

## 이전 완료 (2026-07-08 — 통합 로그인 체계)

| 항목 | 파일/커밋 | 내용 |
|------|------|------|
| **통합 로그인 후처리 유틸** | `lib/auth.js` 신설 (e88137c) | `finishLogin`: profiles 체크·생성·navigate 공통화. `migrateDeviceId`: 로그인 후 device_id 기반 listings·conversations를 auth user_id로 귀속 |
| **A4 로그인 화면 재설계** | `A4SignUp.jsx` (e88137c) | 카카오(주 버튼) / 네이버(곧 지원, 임시 더미) / 이메일(가입·로그인·비밀번호재설정 인라인 전환) / Google·Apple 구조 주석 준비 |
| **이메일 가입·로그인·재설정** | `A4SignUp.jsx` (e88137c) | signUp+signInWithPassword, "이미 계정" 자동 감지, 재설정 메일 발송 |
| **비밀번호 재설정 완료 화면** | `AuthResetPasswordPage.jsx` 신설 (e88137c) | PASSWORD_RECOVERY 이벤트 수신 → 새 비밀번호 입력 → updateUser → /a4 |
| **카카오 provider 기록** | `AuthKakaoCallbackPage.jsx` (e88137c) | finishLogin 위임 + profiles에 `provider: 'kakao', kakao_id` 저장 |
| **AuthCallbackPage 일반화** | `AuthCallbackPage.jsx` (e88137c) | finishLogin 위임, 로딩 문구 "로그인 처리 중..." 일반화 |
| **라우트 추가** | `App.jsx` (e88137c) | `/auth/reset-password` + 네이버 콜백 자리 주석 |
| **conversations FK 설계 수정** | `lib/auth.js` (fe3c3ad) | user_id 단일 → sender_user_id·receiver_user_id 분리 (단일 컬럼은 두 당사자가 덮어쓰는 구조적 결함) |
| **DB 스키마 적용** | Supabase 콘솔 (대표님 직접) | profiles 테이블 CREATE + RLS 3정책. listings.user_id, conversations.sender/receiver_user_id ALTER 완료 |
| **STATUS.md 카카오 섹션 최신화** | `docs/STATUS.md` (9a30bf4) | 구 KOE205 막힌 지점 → 현재 구조(커스텀 OAuth, scope 제거) 반영 |

### 오늘 적용된 교훈
- **"Supabase Kakao 프로바이더는 account_email을 서버에서 강제 추가"** — 클라이언트 scopes 옵션으로 제거 불가. 우회책: 직접 OAuth 구현
- **"React Strict Mode는 useEffect를 두 번 실행"** — OAuth 코드를 두 번 소비해 "code not found" 에러. sessionStorage 가드로 방어
- **"profiles 테이블이 없어도 앱이 작동처럼 보인다"** — maybeSingle() 실패 시 data: null → 항상 신규 분기. insert 실패 무시 → localStorage 카테고리로 navigate. 프로필 저장 안 됐는데 작동처럼 보이는 구조. CREATE TABLE이 우선
- **"conversations.user_id 단일 컬럼은 설계 결함"** — 두 당사자가 서로 덮어씀. sender_user_id·receiver_user_id 분리가 맞는 구조
- **"SQL 에디터 프로젝트 착오"** — Supabase 대시보드에 프로젝트가 여럿이면 URL 확인 필수 (`edcqvmgqskeoegpqxlzy`)

---

## 이전 완료 (2026-07-08 — 카카오 로그인 KOE205 해결 + 홈 버튼)

| 항목 | 파일/커밋 | 내용 |
|------|------|------|
| **카카오 로그인 KOE205 해결** | `AuthKakaoCallbackPage.jsx`, `A4SignUp.jsx`, `App.jsx` (0b03cf6) | Supabase Kakao 프로바이더 완전 우회. `window.location.href` 직접 리다이렉트 + `/auth/kakao-callback` 커스텀 핸들러. scope `profile_nickname+profile_image`만 요청 → KOE205 해소. React Strict Mode 이중 실행은 sessionStorage 가드로 방어 |
| **헤더 심볼 홈 버튼** | `ModuMark.jsx` + 7개 화면 (0b03cf6) | `ModuMarkHomeButton` named export 추가. 누르면 카테고리별 A7 대시보드로 이동 |
| **bizLabel 버그 수정** | `A7SellerDashboard.jsx` (0b03cf6) | `const bizLabel` 선언 위치 오류(temporal dead zone) → `primary` 선언 이후로 이동. 업종이 프로필값 대신 실제 매물 `biz_type` 표시 |
| **AuthCallbackPage 프로필 복원** | `AuthCallbackPage.jsx` (0b03cf6) | 기존 유저 재로그인 시 `nickname + profile_data` DB에서 복원 → localStorage 동기화 |
| **E1Step1 층수 드롭다운** | `E1Step1.jsx` (0b03cf6) | B3~20층 드롭다운 + 직접입력 옵션. 기존 칩 7개 → 세로 공간 절약, 고층 매물 대응 |
| **vite.config.js** | `vite.config.js` (0b03cf6) | `allowedHosts: true` — cloudflared 터널 host 허용 |

---

## 이전 완료 (2026-07-07~08 — E1 재설계 + item_visibility + ✏️수정버튼)

| 항목 | 파일/커밋 | 내용 |
|------|------|------|
| **A7 헤더 로고 확대** | `A7*Dashboard.jsx` (e8bf4fa, 74780c5) | 워드마크 "모두" 텍스트 제거, 심볼 크기 26→34 — 어르신 가독성 |
| **Gemini 폴백 모델 체인** | `src/lib/gemini.js` (9bd1471) | 1차 `gemini-2.5-flash-preview` 실패 시 `gemini-2.0-flash` 자동 재시도 |
| **E1 AI 초안 흐름 단순화** | `E1Step2.jsx` (2ee1d24) | 생성 완료 즉시 편집 가능 — 단계 선택(그대로/수정/공개안함) 없이 바로 수정 |
| **E1Step3 완전 제거** | `App.jsx` 외 (a48477e) | 선택 관문 화면 삭제 + 라우트·진입경로·테스트 전부 재배선 |
| **상호 공개/비공개 옵션** | `E1Step5.jsx`, `ExplorePage.jsx` (d190954) | E1 최종화면 상호 공개 토글 + 탐색 카드 마스킹 |
| **E1 흐름 4단계 재번호** | `App.jsx`, `E1Step*.jsx` 외 (fbae2b6) | `/e1/1~4` 재번호, 프로그레스바 5칸→4칸, 시설·집기 관문 제거 |
| **E1 Step2 항목별 카드 UI + item_visibility** | `E1Step2.jsx`, `E1Context.jsx`, `buildListingBlocks.js` 외 (3888829) | BlockCard: AI배지(AI작성✦), 공개/비공개 항목 토글, `item_visibility JSONB` 저장·복원·E2 비공개 체크 |
| **E1 Step2 ✏️수정 버튼 배치** | `E1Step2.jsx` (b8801e7) | 항목 헤더에 ✏️수정 버튼 명시. 클릭→textarea+저장 버튼. Playwright 144 통과 |
| **SQL 반영** | Supabase 콘솔 (대표님 직접 실행) | `ALTER TABLE listings ADD COLUMN item_visibility JSONB DEFAULT '{}'` 완료 |

### 오늘 적용된 교훈
- **"커밋 해시로 완료 허위 검증"** — 이전 세션 완료 주장한 Gemini 폴백이 실제론 미구현. `git show <hash>` 실증이 유일한 증거
- **"관문 제거 = 컴포넌트 삭제 + 라우트 제거 + 모든 진입경로 재배선"** — E1Step3 제거에서 재확인. 뒤로가기·딥링크까지 전부
- **"Playwright 통과 ≠ 실 브라우저 동작"** — ✏️수정 버튼 Playwright 통과, 실 브라우저 미표시. 원인 미파악 — 다음 세션 첫 조각

---

## 이전 완료 (2026-07-06 — DB 격리 전역 차단 + 탐색·E1 버그 + daily_contents 폴백 테스트)

| 항목 | 파일/커밋 | 내용 |
|------|------|------|
| **E1 시설·집기 직접입력 칩 미표시 수정** | `E1Step4.jsx` (68f63d9) | 직접 입력 항목이 `facilities[]`에는 추가되지만 화면에 안 보이던 버그. categoryMap 기반 렌더만 있어서 커스텀 항목 누락 → 프리셋+커스텀 통합 칩 영역 신설(탭하면 취소). 테스트 4건(직접입력 표시·프리셋+커스텀 동시·취소·draft 저장) |
| **탐색탭 시장조사 칩 비활성화 수정** | `ExplorePage.jsx` (037c138, 593b73d) | `disabled` 속성 + 인라인 opacity/pointerEvents로 시각·기능 양면 비활성화. myListing 판정을 `published`/`hidden`만으로 제한(`example`·`completed` 제외). 신규 사용자 + example만 보유 사용자 → 3칩 전부 비활성 케이스 테스트 추가 |
| **myListing 쿼리 네트워크 검증** | `tests/bug-explore-filter.spec.js` (9c4603c) | `device_id=eq.` + `status=in.` 필터가 실제 쿼리 URL에 포함되는지 인터셉트로 실증 |
| **DB 잔재 삭제 — 31 example** | `scripts/smoke/deleted-examples-20260707.json` (34960ab) | `status=example` AND `shop_name='서교동 고양이 카페'` 31건 — 백업 후 id 지정 삭제 |
| **DB 잔재 삭제 — 2 published** | `scripts/smoke/deleted-published-20260707.json` (6247c1f) | Playwright 07-04 숨김 이후 신규 생성된 published 2건 — 백업 후 삭제 |
| **테스트 DB 격리 — 개별 스펙 mock 추가** | `tests/seller/listing.spec.js` (5e88625) | "더미 본인인증 통과" 테스트가 Supabase mock 없이 실 INSERT하던 문제 수정. `page.route(SUPABASE_LISTINGS)` POST 인터셉터 추가 |
| **테스트 DB 격리 — 전역 가드 전환** | `tests/fixtures.js` + 30개 스펙 (1fa20f8) | `{ auto: true }` auto-use 픽스처로 모든 테스트에서 Supabase POST/PATCH/DELETE 기본 차단(400). Playwright LIFO로 스펙 레벨 route가 가드 오버라이드 — 기존 mock 코드 변경 無. 30개 스펙 import `@playwright/test` → `./fixtures.js` 일괄 교체 |
| **DB 기준 복원** | `scripts/smoke/deleted-residue-20260706.json` | 격리 전 잔재 2건(example 91efa66d·hidden 0ed6f03f) id 지정 삭제. 기준: example 3 / hidden 62 / published 9 |
| **daily_contents 폴백 테스트** | `tests/seller/a7dashboard.spec.js` | 오늘 날짜 없음 → 최신 날짜 콘텐츠 표시 검증. 폴백 코드는 `fd43ff9`에서 이미 구현. 테스트만 추가 |

### 오늘 적용된 교훈
- **"지워도 다시 생기면 생성 경로를 막아라"** — example 31건 삭제 후 3건이 재생성됨. 삭제가 아니라 테스트 mock이 해법
- **"완료 주장은 SQL 카운트 실증으로"** — 전후 SELECT로 테스트 격리 실증
- **"신규 사용자 검증은 Playwright 신규 컨텍스트로"** — 브라우저 localStorage 없는 환경에서만 신규 기기 버그 재현 가능

## 이전 완료 (2026-07-05 밤 — 폰 테스트 환경 + 연극 버그 2건)

| 항목 | 파일/커밋 | 내용 |
|------|------|------|
| 폰 테스트 환경 구축 | `모두서버시작.bat`·`모두프리뷰.bat`(로컬, gitignore — 6931fe7·5b907ec) | 더블클릭 서버 시작 배치 2종(dev 5173 / 빌드 프리뷰 4173). 한글 깨짐 → 순수 ASCII 재작성으로 해결(바이트 실측). 방화벽 5173 인바운드 허용(관리자 netsh). 폰 접속 주소 `http://192.168.219.109:5173` 실측 200 |
| **crypto.randomUUID 폴백** | `src/lib/supabase.js` (9a77ca3) | **치명 버그**: 폰(http+IP = 비보안 컨텍스트)에서 `crypto.randomUUID` 미지원 → getDeviceId throw → ErrorBoundary 전무라 A7 양도자·E1 등 **백지 크래시** (조사 에이전트 실증). getRandomValues 기반 UUID v4 폴백 추가. 회귀 2건(신규 기기 0건+device_id 필터 URL 실증 / randomUUID 제거 조건 렌더). 실 Supabase 스모크: 신규 기기 조건에서 0건·남의 매물 0·콘솔 에러 0 |
| A7 진행가이드 연극 버그 | `A7SellerDashboard.jsx` (908ee14) | E1/5 체크리스트(761f130)와 동일 패턴: GUIDE_STEPS `done:true` 하드코딩 → 매물 0건이어도 "매물 등록 ✓". buildGuideSteps(listing) 실판정으로 교체(등록=내 매물 존재·example 제외, 사진=image_urls≥3, 이후 단계는 추적 데이터 없어 미시작 고정). 미완료 사진 단계 탭 → `/e1/4?edit=<id>` 편집 진입. 테스트 4건 |
| AI 장애 완주 경로 | `E1Step2.jsx`, `E1Step5.jsx` (56713d9) | Gemini 502 1시간 장애 계기(curl 판정: 키·모델·엔드포인트 유효, 구글 측 일시 장애 — 현재 회복). E1/5 가드 `!aiDraft`(AI 죽으면 완주 불가) → `상호명·주소 없음`(빈 매물 방지 목적 유지)으로 교체. E1/2 실패 안내 정직화("AI 초안 생성이 지금 안 돼요" + "AI 없이 계속 진행" 버튼). ai_draft null 저장은 E2 `\|\| {}` 안전 확인. 테스트 3건 |
| A7 "남의 매물" 신고 전수 스캔 | (조사만 — 코드 무변경) | `from('listings')` 8곳 전수: A7 내 매물에 남의 매물 나올 코드 경로 **없음**(필터·폴백·캐시·realtime 전부 확인). 아이폰 관찰은 탐색/창업피드(published 전체 = 정상 설계) 혼동 또는 기존 device_id 보유 기기로 추정 — 재현 시 "화면/단계+현상"으로 판정 |
| 권한 정비 | `.claude/settings.local.json`(로컬) | allow 27개로 정비 — 조사용 읽기 전용(curl·cat·ls·head·tail·wc·netstat·ipconfig + PowerShell 네트워크 진단 5종) 추가, 일회성 승인 잔재 8개 흡수. deny(git push·rm) 유지. 한계 고지: 접두사 매칭이라 curl GET/DELETE 구분 불가 — 변조 호출 금지는 헌법으로 지킴 |
| **미완 (솔직 고지)** | — | **Daum 팝업 직접 타이핑·사진 업로드→E2 표시·E1 완주(폰 실기기) 검증 미실시** — 코워크 우회 구간 그대로 남음. 다음 세션(7/6 시뮬레이션) 최우선 |

## 이전 완료 (2026-07-05 — 정직화 마감 + 시뮬 준비)

| 항목 | 파일/커밋 | 내용 |
|------|------|------|
| /business/* 4개 정리 | (6a1be71, −408줄) | competitor·trend 순수 더미 삭제(**라우트 39→37**), performance 준비중 전환+**Gemini 성과해석 마지막 사용처 제거(⏸ 6개째** — 입력 100% 더미 실증), push는 3단계 폼 UX 보존+가짜 인원수·가짜 "발신 완료" 화면 제거(발신 시 준비중 토스트) |
| 창업피드 폴백 정직화 | `A7StartupFeed.jsx` (0446eb0) | Gemini 실패 폴백의 가짜 수치 주장("가맹 문의 32% 증가"·"신규 매물 12건" 등) 제거 → "트렌드 분석을 불러오지 못했어요" 정직 폴백 (카드 프레임 유지) |
| 로컬 설정 언트래킹 | `.gitignore` (e58e145) | `.claude/settings.local.json`(개인 권한 설정) git rm --cached + gitignore — 개인 설정 커밋 유입 차단 |
| **"가짜 숫자" 전선 최종 상태** | — | **핵심 동선(대시보드 6종·E1·E2·D4·탐색·커뮤니티 Q&A·마이) 0건.** 잔존 3건 전부 사유 기록: ①E2L 더미 상세 = 임대인 축 결정 대기(LANDLORD-PLAN) ②추천피드 더미 글 = 유지 합의 영역 ③D4BusinessChat = 매칭성사 UI 보존 지시 |

## 이전 완료 (2026-07-04 — 시연일 정리 + 무인 연속 세션)

| 항목 | 파일/커밋 | 내용 |
|------|------|------|
| E1/5 사진 판정 버그 + 건축물대장 더미 제거 | `E1Step5.jsx`, `E1Step1.jsx` (761f130) | 원인 ③: CHECKLIST가 done 하드코딩 상수(판정 로직 부재) → buildChecklist(data) 실판정(9행 전부). 주소 선택 시 B1/33㎡ 가짜 자동채움·"자동 확인 완료"·'자동' 배지 삭제 → "자동조회 준비중" 안내. 코워크 매물 92% 불변 확인 |
| picture/ gitignore | (3932462) | 코워크 로컬 자산 폴더 커밋 유입 차단 |
| 늦은 잔재 2건 숨김 | (9d7e0f3) | 2d53f1c3·646112c9 — published 5건(우리집×2·대표님 고양이×2·룩스필라테스), 원복 로그 62건 |
| A7 임대인 → ComingSoon | `A7LandlordDashboard.jsx` (84bbb2b, −273줄) | 자산·통계·문의건수·자산별·시장동향·업체·필독 전환 + **가짜 수치 입력 Gemini 2종(임대인 코칭·시세해석) 호출 제거**(고정 문구/준비중). 인박스·탭 배지 실기능 무변경 |
| 죽은 더미 페이지 7개 삭제 | `App.jsx` 외 (5e0acb0, −1,052줄) | /seller/×5·/e3·/community/room 파일+라우트 삭제, catch-all(`*`→홈) 신설, A7운영중 참조 4곳 토스트 전환, DevMenu 죽은 링크 8개 제거 |
| 예시✦ status='example' | `E1Context/Step1/Step5.jsx`, `A7SellerDashboard.jsx` (b8884b3) | 예시 채움 제출은 example로 저장(마켓 미노출 — published 필터 자동 제외). 상호·주소 실입력 시 자동 해제→published. A7 '예시' 배지, 상태 액션 미표시. CHECK 제약 없음 가역 프로브 실증 |
| E2 example 배너 문구 | `E2PropertyDetail.jsx` (b4bdf3d) | 주인 시점 "숨김 상태예요" → "✦ 예시 매물이에요 — 실제 등록하려면 …" 정확화 |
| A7 운영중 → ComingSoon | `A7OperatingDashboard.jsx` (a04c779, −407줄) | 세 번째 동일 패턴: 매출/주간차트·통계·할일·프로필완성도·시장동향·업체·콘텐츠·가이드 8슬롯 전환 + **가짜 수치 입력 Gemini 2종(운영 코칭·진단) 호출 제거**. 매출 입력 버튼(실기능)·인박스·탭 배지 무변경 |
| A7 기업회원 → ComingSoon | `A7BusinessDashboard.jsx` (3b51009, −401줄) | 네 번째: 더미 DM/AI추천(BIZ_DEMANDS)·성과 4칸·놓친수요·노출페이지 완성도·동종비교·업계동향·노출팁·헤더 요약 전환 + **가짜 수치 입력 Gemini 2종(기업 코칭·성과해석) 호출 제거**. 인박스·Push영업·E1b 진입·무료 플랜 카드(사실) 무변경. D4BusinessChat 무접촉 |
| A7 그냥구경 정직화 (판형 유지) | `A7BrowsingFeed.jsx` (2dd37eb) | ⚠️ 다른 접근 — 매거진 콘셉트 보존: 수치성 더미(조회수·공감·통계·인원·매물 수치·LIVE) 전부 제거, 카드 7종의 배지·이미지영역·판형은 유지하고 제목/본문을 "콘텐츠 준비중" 정직 카피로. generateBrowsingCopy(개인화 없는 트렌드)·가입 유도 CTA 유지 |
| **🏁 마일스톤: 6개 대시보드 더미 정리 완료** | 양도자 2f2c779 · 임대인 84bbb2b · 운영중 a04c779 · 기업회원 3b51009 · 그냥구경 2dd37eb (+창업준비 피드는 애초 실데이터) | 전 카테고리 A7에서 가짜 숫자 0 — 실데이터 or "서비스 준비중"만 표시 |

## 이전 완료 (2026-07-04 새벽 — 데모 준비 세션)

| 항목 | 파일/커밋 | 내용 |
|------|------|------|
| MyPage 정직한 빈 상태 + 읽음 1요청 | `MyPage.jsx`, `lib/unread.js`, `D4Chat.jsx` (3cf33fc) | 계정정보 연락처·사업자·소셜 더미 → '미등록/미연동'+준비중 토스트, 헤더 더미 전화 제거. markConversationSeen에 sender_id 전달+캐시 → 열람 GET 제거(PATCH 1회) |
| 투자자 데모 동선 E2E | `tests/demo-flow.spec.js` (85f1921) | 5막 연속 시나리오(온보딩→E2 신뢰신호→DM→양도자 A7 왕복→커뮤니티) + 막마다 콘솔 에러 0건 단언 |
| 양도자 기능 전수 체크리스트 | `docs/SELLER-CHECKLIST.md` (7ef5ba7, 4e03305) | 코드 기준 217항목(수동 3 포함). 실환경 스모크로 ⚠️ 51→34 (Gemini 8·Storage 3·국토부 2·DB UPDATE 4 검증) |
| 더미 수치 → "서비스 준비중" | `components/common/ComingSoon.jsx`, `A7SellerDashboard.jsx`, `MyDetailPage.jsx`, `CommunityPage.jsx` (2f2c779) | A7 매출/통계/새문의/시장동향/거래처/필독, 마이 하위 7섹션, 오픈채팅 탭 — 더미 상수 삭제(MARKET_CARDS·BIZ_CARDS·ARTICLES·ROOMS·SimpleForm), 카드 프레임 유지 |
| 완료 배지 모순 제거 | `MyPage.jsx` (64451b3) | '본인인증 완료'·'인증완료'·'완료' 가짜 배지 3곳 제거 (상세가 준비중인데 본체가 완료 주장하던 모순) |
| 실환경 스모크 | `scripts/smoke/demo-smoke.mjs` (4e03305) | Gemini 3회(초안 JSON OK·코칭·시세해석)·Storage 업/삭제·국토부 resultCode 000 실증. **RLS 미차단 실증**: anon으로 타 device_id 매물 UPDATE 1행 성공(no-op) — 로그인 도입 시 해결 |
| 테스트 잔재 정리 | `scripts/smoke/hide-test-listings.mjs`, `hidden-listings-20260704.json` (4f387a1, 30a8d30) | published 64→**4건** (숨김 60건 로그·원복 가능, 삭제 0). 잔여 = 우리집×2 + 대표님 소유 고양이카페×2. 빈 매물 2건은 7/1 구코드(가드·device_id 도입 전) 생성 확정 — 현재 코드로 재발 불가 |
| updated_at 추적성 | `A7SellerDashboard.jsx:194`, `E1Step5.jsx:208`, 숨김 스크립트 (02c4fd3) | listings update 전 지점에 updated_at 동시 갱신 (이번 조사에서 변경 시각 추적 불가 문제 해소) |
| 매물 상태 이상 조사 종결 | (조사만 — 코드 무변경) | "[검증용]" 매물 실종 = 삭제 아님·status hidden, 활성 주체는 어젯밤 대표님 세션 산출로 확인 — RLS 뚫림 아님. 빈 매물 2건은 7/1 구코드 생성 확정 |
| NOT NULL 제약 SQL | 대표님 콘솔 실행 | device_id NULL 11건 사전 정리 + shop_name/device_id NOT NULL — SQL 제시 완료, **콘솔 실행 완료 여부는 대표님 확인 필요** |

## 내일 (시연일) — 대표님 수동 체크

1. Daum 우편번호 팝업 2곳(E1/1 주소 검색·자동채움 배지) + E1/4 사진 업로드 → E2 표시 확인
2. 대표님 소유 고양이카페 2건(f5da6630·2340da01)을 A7 더보기 → 매물 숨기기로 정리 (숨기기 기능 체크 겸용)
3. 시연 매물 등록: 80%+ ×2 / 사진 없이 65% ×1 / 타지역 1~2건
4. 커뮤니티 질문 2~3개 등록
5. D4 연락처 교환의 "수락"(🧪 더미 버튼)은 시연자가 직접 누름 — 실 상대방 수락 흐름은 미구현

## 이전 완료 (2026-07-04 낮 — 커뮤니티 Q&A 실연결 + 카테고리 가시화 + 잔반)

| 항목 | 파일 | 내용 |
|------|------|------|
| 커뮤니티 Q&A 최소 루프 | `CommunityPage.jsx`, `CommunityPostDetail.jsx` | Q&A 탭 더미 제거 → community_posts 실조회(최신순)·0건 안내, 질문 등록 실동작(제목·내용 → insert: author_device_id/닉네임/category), 상세 실조회+댓글 목록·등록 실동작, 없는 id는 "글을 찾을 수 없어요". **추천 피드·오픈채팅 탭은 더미 유지**(피드 상세 더미 f1~f5도 보존 — 피드 카드 이동 안 깨지게). 실데이터 카드에서 더미의 답변수·조회수·상태배지 제거(가짜 숫자 금지) |
| 커뮤니티 카테고리 가시화 | `CommunityPage.jsx`, `CommunityPostDetail.jsx` | 글·댓글 작성자에 카테고리 색점+라벨(기존 7색 재활용, null인 옛 글/댓글은 닉네임만). Q&A 탭 상단 필터칩 [전체]+5종 — 그냥구경은 커뮤니티 진입 차단(가입 넛지)이라 제외, 기업회원은 진입 가능해 포함. 댓글 insert에 category 저장(comments.category 컬럼 — 콘솔 추가) |
| 계정정보 이름 실명화 | `MyPage.jsx` | ⑥ 계정 정보 > 이름 행 하드코딩 "홍길동" → `getProfile().name ?? '미설정'`. 연락처·사업자·소셜 행은 여전히 더미(다음 후보) |
| 상대시간 유틸 통합 | `src/lib/time.js`(신설), 인박스 5곳, 커뮤니티 2곳 | 7곳에 바이트 동일하게 복제돼 있던 timeAgo(방금·N분 전)를 lib/time.js 하나로 추출, 포맷 무변경(-70줄). D4Chat timeLabel(절대시각)은 별개라 제외 |

## 이전 완료 (2026-07-03 — 브랜드 확정 반영 + 콘솔 후속 4조각 + 울타리 RLS)

| 항목 | 파일 | 내용 |
|------|------|------|
| 브랜드 최종 반영 | `src/components/ModuMark.jsx`, `src/index.css`, 화면 11곳, `public/favicon.svg`, `index.html` | docs/brand/ 최종 패키지 반영. ModuMark 새 지오메트리(돌기 8개, r23) 교체, Primary Blue #0E6589→**#1683B8**(기존 토큰명 유지·값만 교체, tagline 전용색은 Mint로 흡수), 화면 하드코딩 11곳 일괄 치환, 스플래시 색 갱신, 파비콘 새 심볼+16px 하이라이트 생략, theme-color meta. 카테고리 6색은 무변경(충돌 없음 확인) |
| ModuSpinner 도입 | `src/components/ModuSpinner.jsx`, `E1Step2·4·5.jsx`, `D4Chat.jsx` | 패키지 최종 구현(3D 궤도 회전) 그대로 복사. "행동 후 대기" 4곳에만 적용(AI 초안 대기·사진 업로드·본인인증·대화방 진입) — 목록/카드 자리표시·제3자 브랜드 버튼은 제외 |
| 사진 내/외부 분리 저장·복원 | `E1Step5.jsx`, `lib/completeness.js` | 신규 컬럼 interior/exterior_image_urls에 분리 저장 + image_urls 합본 유지(읽는 쪽 호환). 복원은 새 컬럼 우선, null인 옛 매물은 image_urls→내부 폴백. listingToContext TODO 해소 |
| 주소·상세주소 분리 | `E1Step5.jsx`, `lib/completeness.js` | address_detail 분리 저장 + address 합본 유지(카드·E2 표시, 지역필터·areaCode 파싱 호환). 복원 시 합본에서 상세 접미사 제거해 기본/상세 칸 분리 — 재저장 왕복 안정 |
| receiver_name 실명화 | `E1Step5.jsx`, `E2PropertyDetail.jsx` | 매물 저장 시 owner_nickname 스냅샷(getProfile().name, 수정 재저장 시 자동 갱신) → E2 문의 시 receiver_name=닉네임(없으면 '양도자' 폴백). 인박스·채팅은 기존 폴백 구조라 무수정 |
| 읽음 상태 DB 승격 | `lib/unread.js`, 인박스 5곳 | localStorage 'modu_last_seen' 폐기 → conversations.sender/receiver_last_read_at. 내 역할(device_id 비교)에 따라 내 쪽 컬럼만 update, 판정은 last_message_at > 내 쪽 last_read_at(null=안읽음). markConversationSeen 시그니처 유지(D4Chat·MessageTabDot 무수정). **전환기: 기존 localStorage 값 마이그레이션 안 함 — 최초엔 전부 안읽음으로 뜨고 한 번 열면 해소(정상)** |
| 울타리 RLS (콘솔 — 대표님 작업) | Supabase 콘솔 | 전 테이블 DELETE 차단(앱 코드에 DB delete 0곳 실증 후 적용), profiles는 auth 정석 정책, 커뮤니티 테이블은 dev 정책. 적용 후 전체 84개 회귀 통과. **울타리 수준 — device_id 위조 방어는 없음, 정식 RLS는 로그인 도입 시** |

## 이전 완료 (2026-07-03 밤 — D4 메시지 실연결 루프)

| 항목 | 파일 | 내용 |
|------|------|------|
| D4 문의 실연결 | `src/screens/E2PropertyDetail.jsx`, `src/screens/d4startup/D4StartupInbox.jsx` | receiver_id 'demo_seller' 하드코딩 제거 → 매물 주인 `listing.device_id`. conversations에 `listing_id` 저장, 중복 대화 재사용 판정도 listing_id+sender_id 기준으로 교체. device_id 없는 옛 매물은 "이 매물은 문의할 수 없어요" 처리. 양수자 인박스 더미 제거 → sender_id 실조회+Realtime |
| 창업준비 채팅 더미 삭제 | `App.jsx`, ~~`D4StartupChat.jsx`~~ | 더미 채팅 삭제 → 공용 `/d4/chat/:id`로 통일 (기능 동일, 고유 요소 없음) |
| 임대인·운영중·기업회원 인박스 실연결 | `d4landlord/`, `d4operating/`, `d4business/` | 더미 배열 제거 → device_id 기준 양방향(sender/receiver) 실조회+Realtime, 카테고리 색 유지. 더미 채팅 D4LandlordChat·D4OperatingChat 삭제(공용 통일). **D4BusinessChat은 매칭성사 B2B UI가 있어 보존**. 빈 점포 DM 버튼(E2L·창업피드)은 "준비 중" 토스트로 임시 처리 |
| 시나리오8 플레이크 제거 | `tests/helpers.js` + seller-edge·guards·listing | 실거래가 API 고정 XML mock(`mockMarketData`)을 E1 흐름 테스트 전체에 적용 — 테스트에서 외부 공공 API 의존 제거. 52개 3연속 전체 통과 (시나리오8: 65%/77% 3회 동일) |
| E1 수정 모드 | `A7SellerDashboard.jsx`, `e1/E1Context.jsx`, `E1Step1·2·5.jsx`, `lib/completeness.js` | A7 진입 3곳(등록·수정 CTA/완성도 블록/더보기)이 매물 보유 시 `/e1/1?edit=<id>`. `listingToContext(row)` 역매퍼(19컬럼), 수정 진입 시 draft 폐기(DB가 진실)+소유권(device_id) 검사(실패 시 안내 후 신규 모드), saveListing update/insert 분기, E1Step2 aiDraft 보유 시 재생성 스킵, "매물 수정"/"수정 완료하기" 문구 분기. 테스트 56개 전체 통과 |
| 카드 신뢰 신호 | `lib/completeness.js`(trustBadges), `components/TrustBadges.jsx`, `lib/format.js`, `ExplorePage.jsx`, `A7StartupFeed.jsx` | 완성도 80%+ 매물에만 "✓ 충실한 매물", 검수(review_choices) 있으면 "AI 검수 완료" — 실데이터 기반만, 최대 2개, 낮다고 벌주는 표시 없음. 판정 로직 공용화(카드 레이아웃은 리스트형/카드형 각자 유지), 중복 manwon 포맷 `lib/format.js`로 통합, 창업피드 카드에 보증금 추가 |
| D4 안읽음 표시 | `lib/unread.js`, `components/MessageTabDot.jsx`, 인박스 5곳, `D4Chat.jsx`, A7 대시보드 5곳 | DB에 읽음 필드 없음 → localStorage `modu_last_seen`(대화별 마지막 열람 시각, 기기 한정) 방식. 인박스 안읽은 대화에 점+굵은 미리보기, 스레드 열면 해제, 내가 보낸 메시지는 전송 완료 직후 열람 처리로 제외. 하단 탭 점 배지(MessageTabDot, Realtime 반영)를 대시보드 5곳에 부착 |
| 안읽음 탭 배지 잔여 부착 | `ExplorePage.jsx`, `CommunityPage.jsx`, `MyPage.jsx`, `A7BrowsingFeed.jsx` | 메시지 탭이 있는 나머지 화면 4곳에 MessageTabDot 부착 — 이제 전 화면 커버 |
| 매물 상태 관리 | `A7SellerDashboard.jsx`, `E2PropertyDetail.jsx` | 공개중→숨김→거래완료. A7 더보기에 상태별 액션(숨기기/다시 공개/거래완료—확인 다이얼로그), update는 id+device_id 이중 조건(소유권). A7 카드 상태 배지, 거래완료 매물 수정 진입 3곳 차단. E2 직접 URL: 비공개 매물은 남에겐 not-found, 주인에겐 상태 배너. **A7 내 매물 조회의 published 필터 제거**(주인은 전 상태 관리) |
| E2 상세 신뢰 신호 | `E2PropertyDetail.jsx` | TrustBadges 재사용(제목 아래), AI 설명 캡션 실데이터화("AI 작성 · 양도자 검수 완료" — 검수 기록 있을 때만), "📊 주변 실거래 참고" 접이식 카드(국토부 API 실데이터일 때만, 실패·더미·0건이면 카드 미표시) |
| 하네스 구축 | `CLAUDE.md`, `.claude/commands/진단·조각·마감.md`, `.claude/settings.json` | 작업 헌법(증거 규칙·커밋 규율·범위 판단) + /진단·/조각·/마감 커맨드 + Stop 훅(미커밋 변경 경고, 인코딩 안전형). 커맨드·훅은 다음 세션부터 발동 |
| 제품 원칙 복구 | `docs/PRODUCT-PRINCIPLES.md`, `CLAUDE.md` | 헌법 교체로 밀려난 기존 프로젝트 가이드를 git 히스토리에서 무수정 복원 → CLAUDE.md 상단 `@docs/PRODUCT-PRINCIPLES.md` 임포트로 재연결 |
| 닉네임 최소 루프 | `MyDetailPage.jsx`(NameForm), `MyPage.jsx`, `E2PropertyDetail.jsx` | /my/name 실저장(localStorage 프로필 name), 마이 헤더 하드코딩 "홍길동" 제거 → 실명 표시, E2 문의 생성 시 sender_name=닉네임(없으면 '문의자' 폴백). receiver_name은 '양도자' 유지(콘솔 묶음 ⑥ 선행 필요) |

## 이전 완료 (2026-07-03 낮 — 마켓플레이스 루프)

| 항목 | 파일 | 내용 |
|------|------|------|
| A7 코칭 실연결 | `src/screens/A7SellerDashboard.jsx`, `src/lib/gemini.js` | 더미 `SELLER_SITUATION` 제거 — 실 매물 기반 상황(완성도·사진수·양도방식)만 프롬프트에 조건부 포함, 가짜 수치 미전송. 매물 0개면 Gemini 호출 없이 고정 문구. 호출 빈도: 일일 캐시(진입당 1회 아님) |
| E1 임시저장 | `src/screens/e1/E1Context.jsx`, `E1Step5.jsx` | sessionStorage `modu_e1_draft` — data 변경 시 저장, 마운트 시 복원(새로고침 생존), 제출 성공 시 삭제. 전 필드 직렬화 가능 확인 |
| E2 상세 실연결 | `src/screens/E2PropertyDetail.jsx` | t1~t3 더미 제거 → `eq('id', id).single()` 실조회. not-found 안내("매물을 찾을 수 없어요"), 검수 '숨김' 블록 미표시, 수정본 우선, 사진 갤러리/플레이스홀더, 상권분석·조회수 등 무데이터 항목 숨김 |
| ExplorePage 실연결 | `src/screens/ExplorePage.jsx` | ALL_LISTINGS 더미 제거 → published 전체 조회. 기본 정렬 완성도순(calcScore 내림차순+최신순), 지역 필터(address 포함 검색), 업종 필터 제거(컬럼 없음), 카드 → `/e2/{실id}` |
| A7StartupFeed 실연결 | `src/screens/A7StartupFeed.jsx` | 양도 매물 t1~t8 더미 링크 제거 → 완성도순 상위 5개 실조회. 0건 안내. (빈 점포·프랜차이즈 카드는 아직 더미) |
| .env.example 정비 + 키 보안 교정 | `.env.example`, `docs/STATUS.md` | Supabase URL/ANON_KEY 항목 추가, 옛 서비스명 주석 갱신. "하드코딩" 표현 삭제(사실 아님 — 이미 env 사용 중) |
| 서브에이전트 2개 | `.claude/agents/테스트.md`, `조사.md` | 테스트 실행 전담 + 코드 조사 전담 (실행 강제·추측 금지 규칙 포함) |
| 테스트 45개 | `tests/` | 시나리오2 강화(새로고침 후 입력값 유지 단언), 시나리오2b(제출 후 draft 삭제), e2detail 2, explore 2, startup-feed 2 추가 — 45 passed |

## 이전 완료 (2026-07-02 밤 — A7 실데이터)

| 항목 | 파일 | 내용 |
|------|------|------|
| 실거래가 API 500 해결 | `src/lib/marketData.js` | 서비스명 `RTMSDataSvcNrgTrade` + 오퍼레이션명 교체, `_type=json` 제거, XML DOMParser 파싱, resultCode `'000'`, 필드명 교체 → 실데이터 수신 확인 |
| /e1/5 직접 URL 진입 가드 | `src/screens/e1/E1Step5.jsx` | `!data.aiDraft` 조건 추가 — "아직 매물 작성이 완료되지 않았어요" + "처음부터 시작" 버튼(→/e1/1) |
| calcScore 사진 조건 버그 수정 | `src/screens/e1/E1Step5.jsx` | `data.photosAdded \|\| true` → 배열 길이 합계 비교 — 사진 없는 매물 완성도 77→65점, 사진 유무 12점 차이 정상화 |
| 테스트 인프라 커밋 (33개) | `tests/`, `playwright.config.js` | 온보딩5 / 매물등록13 / 가드8 / 엣지7 — 시나리오8(사진 완성도 검증) 포함 전체 33 passed |
| calcScore 공용 모듈 분리 | `src/lib/completeness.js` | `calcScore(data)` + `listingToScoreInput(row)` 분리 — E1Step5·A7 양쪽에서 import |
| listings device_id 컬럼 추가 | Supabase SQL + `src/screens/e1/E1Step5.jsx` | `ALTER TABLE listings ADD COLUMN device_id TEXT` 실행 후 저장 시 `getDeviceId()` 값 기록 |
| A7 내 매물 실조회 | `src/screens/A7SellerDashboard.jsx` | `supabase.from('listings').select('*').eq('device_id', myId)` — `myListings` 상태 연결, 브라우저 콘솔 `Array(1)` 확인 |
| A7 완성도 숫자 실연결 | `src/screens/A7SellerDashboard.jsx` | 하드코딩 72% 제거 → `calcScore(listingToScoreInput(myListings[0]))` 실값 표시. 로딩 중 `"..."`, 매물 없음 안내 문구 처리 |
| A7 매물 카드 실연결 + 사진 배지 | `src/screens/A7SellerDashboard.jsx` | 더미 카드 → `myListings[0]` 실데이터, "📷 사진 없음" 배지 + 완성도 힌트 |
| E1Step5 중복 제출 방어 | `src/screens/e1/E1Step5.jsx` | `useRef` in-flight 플래그 + 버튼 `disabled` — 동기 이중 클릭 시 insert 2→1회 (시나리오3 검증) |
| 양도자 변형 테스트 | `tests/seller-edge.spec.js` | 빈 입력·새로고침·중복 제출·뒤로가기·사진없이 제출·AI초안 가드·직접 URL 접근 — 크래시 0건 |

---

## 라우트 & 화면 완성도

| 경로 | 화면 | 상태 | 비고 |
|------|------|------|------|
| `/` | A1 스플래시 | ✅ 완성 | 브랜드 색 #1683B8(최종), ModuMark, 2초 후 /a2 |
| `/a2` | A2 카테고리 선택 | ✅ 완성 | 6개 카테고리, 멀티프로필 지원 |
| `/a3/seller` | A3 양도자 질문 | ✅ 완성 | 3문항 칩 선택 → A4 |
| `/a3/landlord` | A3 임대인 질문 | ✅ 완성 | 3문항 칩 선택 → A4 |
| `/a3/startup` | A3 창업준비 질문 | ✅ 완성 | 3문항 칩 선택 → A4 |
| `/a3/operating` | A3 운영중 질문 | ✅ 완성 | 3문항 칩 선택 → A4 |
| `/a3/business` | A3 기업회원 질문 | ✅ 완성 | 3문항 칩 선택 → A4 |
| `/a4` | A4 가입 방식 | ✅ 완성 | 카카오/네이버/Apple/휴대폰, 멀티프로필 분기 |
| `/a7/seller` | 양도자 대시보드 | ✅ 완성 | AI 코칭·완성도·매물카드 실데이터. 매출/통계/시장동향/거래처/필독은 "서비스 준비중" |
| `/a7/landlord` | 임대인 대시보드 | ✅ 완성 | 인박스·탭배지 실기능. 자산·통계·정보 섹션 "서비스 준비중"(E1p 실연결 전), 코칭 고정 문구 |
| `/a7/startup` | 창업준비 피드 | ✅ 완성 | AI 인사이트+창업진단, 일일 캐시 |
| `/a7/operating` | 운영중 대시보드 | ✅ 완성 | 매출입력 진입·인박스 실기능. 8슬롯 "서비스 준비중"(매출 데이터 연동 전), 코칭 고정 문구 |
| `/a7/business` | 기업회원 대시보드 | ✅ 완성 | 인박스·Push영업·E1b 진입 실기능. 수치·리드 슬롯 "서비스 준비중"(집계 연동 전), 코칭 고정 문구 |
| `/a7/browsing` | 그냥구경 피드 | ✅ 완성 | AI 트렌드(Gemini)·가입 유도 실기능. 카드 7종 판형 유지 + "콘텐츠 준비중" 정직 카피(수치 더미 0) |
| `/e2/:id` | 매물 상세 (양수자뷰) | ✅ 완성 | t1/t2/t3 샘플 |
| `/e2l/:id` | 상가 상세 (임차뷰) | ✅ 완성 | v1/v2/v3 샘플 |
| `/e1/1~4` | 양도자 매물 등록 4단계 | ✅ 완성 | AI 초안 Gemini 실연결, item_visibility 저장 |
| `/e1p/1~5` | 임대인 상가 등록 5단계 | ✅ 완성 | AI 초안 Gemini 실연결 |
| `/e1b/1~5` | 기업회원 노출페이지 5단계 | ✅ 완성 | AI 트리거 Gemini 실연결 |
| `/d4/inbox` | 양도자 메시지함 | ✅ 완성 | 실데이터 + Realtime |
| `/d4/chat/:id` | 공용 1:1 대화 (양도자·창업준비·임대인·운영중) | ✅ 완성 | 실데이터 + Realtime, 연락처 교환 양측 동시 공개. 옛 카테고리별 더미 채팅 라우트(startup/landlord/operating)는 삭제·통일됨 |
| `/d4/landlord/inbox` | 임대인 메시지함 | ✅ 완성 | 실데이터 + Realtime |
| `/d4/startup/inbox` | 창업준비 문의함 | ✅ 완성 | 실데이터 + Realtime |
| `/d4/operating/inbox` | 운영중 업체문의함 | ✅ 완성 | 실데이터 + Realtime |
| `/d4/business/inbox` | 기업회원 문의함 | ✅ 완성 | 실데이터 + Realtime |
| `/d4/business/chat/:id` | 기업회원 1:1 대화 | ⚠️ 더미 보존 | 매칭 성사 B2B UI 보존 — 실연결 채팅에 얹기 예정 |
| `/explore` | 탐색 (매물 목록) | ✅ 완성 | 검색+필터+정렬 실동작 |
| `/community` | 커뮤니티 | ✅ 완성 | Q&A 탭 실연결 / 추천 탭 더미 / 오픈채팅 탭 "서비스 준비중" |
| `/community/post/:id` | 커뮤니티 포스트 | ✅ 완성 | Q&A 글 실조회+댓글 실동작 / 피드 더미 글(f1~f5)은 더미 유지 |
| `/my` | 마이 페이지 | ✅ 완성 | ⓪~⑦ 8블록, ProfileSwitchSheet |
| `/my/:section` | 마이 상세 (16섹션) | ✅ 완성 | 이름 실저장·FAQ 등 유지 / 사업자·본인인증·PIN·기기·연락처·사업자정보·소셜 7섹션은 "서비스 준비중" |
| `/my/proposal-settings` | 제안받기 설정 | ✅ 완성 | 12개 분류 토글 |
| `/business/performance` | 기업 노출 성과 | ✅ 완성 | 집계 연동 전 "서비스 준비중" + /e1b CTA 실기능 (Gemini ⏸) |
| `/business/push` | Push 영업 | ✅ 완성 | 3단계 폼·검증 실동작, 발신은 "준비중" 토스트 (실발신 인프라 전 — 가짜 완료 화면 제거) |
| `/operating/sales-input` | 매출 입력 | ✅ 완성 | |
| `/auth-gate` | 인증 게이트 | ✅ 완성 | 3가지 트리거 |
| `/dev` | DevMenu | ✅ 완성 | 전체 화면 링크 |
| `/dev/brand` | 브랜드 미리보기 | ✅ 완성 | |
| `/dev/review-log` | 검수 로그 | ✅ 완성 | |
| `/dev/supabase` | Supabase 연결 테스트 | ✅ 완성 | 3단계 진단, 키 정보 표시 |

**총 라우트: 37개 / 에러: 0개** (죽은 더미 페이지 9개 삭제: /seller/×5·/e3·/community/room — 5e0acb0, /business/competitor·trend — 6a1be71. 미정의 경로는 catch-all이 홈으로 리다이렉트)

---

## AI 기능 현황 (Gemini 실연결)

| 함수 | 용도 | 캐시 | 폴백 | 사용 화면 |
|------|------|------|------|----------|
| `generateSellerCoaching` | 양도자 코칭 | 일일 ✅ | 정적 문구 ✅ | A7SellerDashboard |
| `generateMarketInsight` | E1 시세분석 | 요청시 | - | E1Step2 |
| `generateListingDraft` | E1 매물초안 | 요청시 | - | E1Step2 |
| `generateLandlordCoaching` | 임대인 코칭 | - | - | ⏸ 미사용 (입력이 더미 수치였음 — E1p 실연결 시 재개, 84bbb2b) |
| `generateLandlordListingDraft` | E1p 상가초안 | 요청시 | - | E1pStep2 |
| `generateRentalInsight` | 임대시세 해석 | - | - | ⏸ 미사용 (동일 사유, 84bbb2b) — E1p 흐름(E1pStep2)에선 계속 사용 |
| `generateStartupInsight` | 창업 인사이트 | 일일 ✅ | - | A7StartupFeed |
| `generateStartupDiagnosis` | 창업 진단 | 일일 ✅ | - | A7StartupFeed |
| `generateOperatingCoaching` | 운영 코칭 | - | - | ⏸ 미사용 (입력이 더미 수치였음 — 매출 데이터 연동 시 재개, a04c779) |
| `generateOperatingDiagnosis` | 운영 진단 | - | - | ⏸ 미사용 (동일 사유, a04c779) |
| `generateBusinessCoaching` | 기업회원 코칭 | - | - | ⏸ 미사용 (입력이 더미 수치였음 — 노출 집계 연동 시 재개, 3b51009) |
| `generateBusinessPerformanceInsight` | 성과 해석 | - | - | ⏸ 미사용 (마지막 사용처 성과 페이지도 입력이 더미 수치 — 집계 연동 시 재개, 6a1be71) |
| `generateBusinessTriggers` | E1b 트리거 | 요청시 | - | E1bStep2 |
| `generateBrowsingCopy` | 트렌드 문구 | 일일 ✅ | null 처리 ✅ | A7BrowsingFeed |
| `generateCommunityInsight` | 커뮤니티 인사이트 | 일일 ✅ | 정적 문구 ✅ | CommunityPage |

**AI 함수: 15개 / 사용 중 9개 실연결 · 6개 일시 중지(⏸ 입력이 더미 수치라 실데이터 연동 전까지 호출 제거) / 가짜 수치 프롬프트 0**

---

## 핵심 원칙 준수 현황

| 원칙 | 상태 | 비고 |
|------|------|------|
| DM 우선 (전화번호 비공개) | ✅ | 모든 D4 채팅 헤더에 안내 문구 |
| 연락처 교환 = 요청→수락 (양측 동시) | ✅ | ExchangeConfirmModal 전 D4Chat 구현 |
| B2C 매칭 성사 선언 없음 | ✅ | D4Chat: "연락처 교환 완료" |
| B2B 매칭 성사 표현 | ✅ | D4BusinessChat: "매칭 성사" |
| 타이핑 최소화 (칩/버튼 우선) | ✅ | A2/A3 전부 칩 선택 |
| 멀티프로필 지원 | ✅ | sessionStorage relay 패턴 |
| 브랜드 색 #1683B8 적용 (최종 확정) | ✅ | CSS token + 6개 대시보드 헤더 |
| ModuMark 심볼 노출 (최종 지오메트리) | ✅ | 6개 위치 (대시보드/마이/스플래시 등) |

---

## 백엔드 연결 현황 (Supabase)

| 항목 | 상태 | 비고 |
|------|------|------|
| Supabase 클라이언트 초기화 | ✅ | `src/lib/supabase.js`, supabase-js 2.110.0 |
| 기기 ID (임시 사용자 식별) | ✅ | `getDeviceId()` — localStorage UUID, 로그인 전 사용 |
| **listings 테이블** | ✅ | E1Step5 "매물 공개" → INSERT. 주소·층·면적·보증금·권리금·AI초안·시설·device_id 등 전체 저장 |
| **listings.device_id** | ✅ | 기기 기반 소유권 식별. `ALTER TABLE listings ADD COLUMN device_id TEXT` 적용 완료 |
| **A7 내 매물 조회** | ✅ | `device_id` 기준 SELECT → `myListings` 상태, 완성도 실값 A7 표시 |
| **Supabase Storage (사진)** | ✅ | E1Step4 사진 업로드 → "Modu Apps" 버킷. 공개 URL 반환. 삭제(×) 연동 |
| **주소 검색 (Daum Postcode)** | ✅ | E1Step1 바텀시트 임베드 방식. 상세주소 입력 자동 포커스 |
| **conversations 테이블** | ✅ | E2 "DM 문의하기" → 대화방 생성·중복 재사용. listing_name·emoji 저장 |
| **messages 테이블** | ✅ | D4Chat 메시지 전송 → INSERT. 낙관적 업데이트 + 실패 시 롤백 |
| D4Inbox 실시간 목록 | ✅ | Supabase Realtime 구독. 새 대화 자동 반영 |
| D4Chat 실시간 수신 | ✅ | messages 채널 구독. 상대방 메시지 자동 표시 |
| 연락처 교환 상태 | ✅ | conversations.contact_status 업데이트 (requested → accepted) |
| **profiles 테이블** | ✅ | 신규/기존 유저 분기용. 로그인 후 category 저장 → 재방문 시 바로 대시보드 |
| **AuthContext** | ✅ | `src/contexts/AuthContext.jsx`. `useAuth()` 훅으로 전역 로그인 상태 관리 |
| **AuthCallbackPage** | ✅ | `/auth/callback` 라우트. profiles 체크 → 신규: 프로필 생성 후 대시보드 / 기존: 바로 대시보드 |
| **이메일 Magic Link** | ✅ (개발용) | A4 하단 이메일 입력 → `signInWithOtp` → 링크 클릭 → 자동 세션. 개발 임시 수단 |
| **로그아웃** | ✅ | MyPage → 로그아웃 버튼 → `supabase.auth.signOut()` → A2 이동 |
| **개발용 로그인 배지** | ✅ | MyPage 프로필 아래 `🟡 로그인됨: (이메일)` 표시 (출시 전 제거 예정) |
| RLS 설정 | ⚠️ 울타리 수준 | 전 테이블 DELETE 차단(실증 완료) + profiles auth 정석 + 커뮤니티 dev 정책. SELECT/INSERT/UPDATE는 여전히 개방 — device_id 위조 방어 없음. 정식 RLS는 로그인 도입 시 |

---

## 카카오 로그인 진행 현황

### 완료된 설정
| 항목 | 상태 |
|------|------|
| 카카오 앱 ID | `1501395` |
| REST API 키 | `5e06205586b30fa239b852a5f41c754c` |
| 카카오 로그인 활성화 | ✅ ON |
| OpenID Connect 활성화 | ✅ ON |
| 동의항목: 닉네임 (profile_nickname) | ✅ 필수동의 |
| 동의항목: 프로필 이미지 (profile_image) | ✅ 설정됨 |
| **KOE205 해결** | ✅ 0b03cf6 — Supabase 프로바이더 완전 우회 |
| scope `account_email` 제거 | ✅ `profile_nickname+profile_image`만 요청 |
| Redirect URI `/auth/kakao-callback` | ✅ 카카오 콘솔 등록 완료 |
| 커스텀 콜백 핸들러 | ✅ `AuthKakaoCallbackPage.jsx` |
| 내부 이메일 방식 Supabase 인증 | ✅ `kakao_{id}@kakao.modu.internal` |

### 현재 구조 (0b03cf6 이후)
1. A4 "카카오로 시작하기" → 카카오 OAuth 직접 리다이렉트 (Supabase 프로바이더 우회)
2. 카카오 인증 완료 → `/auth/kakao-callback?code=...` 도착
3. `AuthKakaoCallbackPage`: 코드 교환 → 카카오 프로필 조회 → Supabase signIn/signUp (내부 이메일)
4. profiles 체크 → 신규: 생성 + 대시보드 / 기존: 복원 + 대시보드
5. React Strict Mode 이중 실행: sessionStorage `kakao_code_used` 가드로 방어

### 남은 과제
| 우선순위 | 항목 | 내용 |
|----------|------|------|
| ⚪ | **user_id 데이터 귀속** | 로그인 후 listings·conversations의 임시 device_id → auth.uid() 교체 (정식 RLS 도입 시 함께) |
| ⚪ | **카카오 비즈앱 전환** | 사업자 인증 후 `account_email` 선택동의 설정 가능 — 현재 구조는 이메일 없이도 동작하므로 필수 아님 |
| ⚪ | **Client Secret 환경변수 이전** | `AuthKakaoCallbackPage.jsx` 하드코딩 → `.env` 이전 (출시 전 필수) |

---

### ⚠️ 출시 전 필수 보안 작업

> 울타리 RLS 적용됨(전 테이블 DELETE 차단·profiles auth 정석). 그러나 SELECT/INSERT/UPDATE는  
> 여전히 개방 상태고 device_id는 위조 가능 — 실서비스 전 아래를 반드시 교체해야 합니다.

| 대상 | 현재 | 교체 후 |
|------|------|---------|
| `listings` RLS | 울타리 (DELETE만 차단) | `user_id = auth.uid()` 본인 매물만 수정/삭제 |
| `conversations` RLS | 울타리 (DELETE만 차단) | `sender_id = auth.uid() OR receiver_id = auth.uid()` |
| `messages` RLS | 울타리 (DELETE만 차단) | 해당 conversation 참여자만 읽기/쓰기 |
| Storage "Modu Apps" RLS | allow_all | `auth.uid()` 소유 객체만 삭제 가능 |
| `getDeviceId()` | localStorage UUID | Supabase Auth UID로 교체 |

---

## 기타 세팅 현황

| 항목 | 상태 |
|------|------|
| Remote Control (원격 개발 세팅) | ✅ |
| 브랜드 자산 (ModuMark, 컬러 토큰) | ✅ 최종 확정 반영 완료 (docs/brand/ 패키지 기준) |

---

## 다음 후보 (우선순위)

| 우선순위 | 항목 | 내용 |
|----------|------|------|
| 🔴 **1순위** | **A1~A4 진입 흐름 전면 재검토** | 대표님 지정. 스플래시→카테고리→온보딩→로그인 전체 UX를 처음부터 다시 점검 |
| 🔴 | **로그인 체계 잔여 (서비스 오픈 준비 단계로 보류)** | ①Supabase Auth 콘솔 설정(Confirm email OFF·Redirect URL) ②실연동 검수(카카오·이메일 로그인 스크린샷 확인) ③네이버 구현 — 방안 보고 완료, 대표님 네이버 개발자센터 앱 등록 후 착수 ④conversations.sender/receiver_user_id REFERENCES 콘솔 적용 여부 확인 ⑤device_id→user 마이그레이션 실행 시점 결정 ⑥Magic Link 단일화 vs 이메일+비밀번호 유지 결정(대표님 선택) |
| 🔴 | **개발용 계정 스위처** | 오더 문안 확정. 카테고리별 6인격 빠른 전환 UI — D4 설계 세션 선행 |
| 🔴 | **시설·집기 빨간펜** | E1Step3(구 E1Step4) 시설·집기 항목 리뷰 |
| 🔵 | **Playwright viewport 390px 전역 고정** | playwright.config.js 전역 고정 — 일부 테스트만 390px 적용 중 |
| 🔵 | D4 설계 세션 | 스위처 완료 후 별도 설계 세션 |
| 🔵 | D4 실 상대방 수락 흐름 | 연락처 교환 "수락"이 요청자 화면의 더미 버튼 — 상대방 화면 수락/거절 UI + Realtime |
| ⚪ | 정식 RLS | device_id→auth 전환과 함께 (현재 울타리 수준) |
| ⚪ | API 키 서버사이드 프록시 이전 | 출시 전 Edge Function 이전 + 키 재발급 |
| ⚪ | 커뮤니티 오픈채팅 실연결 | 그룹 채팅 데이터 모델 설계부터 |
| ⚪ | A7 준비중 섹션 실데이터 연동 | 시장동향·거래처·콘텐츠·매출 |
| ⚪ | D4BusinessChat 매칭성사 실연결 | 보존된 B2B UI를 실연결 채팅에 얹기 |
| ⚪ | 빈 점포 DM + 카드 더미 (E2L 포함) | 임대인 E1p 실연결 선행 필요 |
| ⚪ | Storage 고아 파일 정책 | 매물 완전삭제 기능 도입 때 함께 결정 |
| ⚪ | 수정 모드 전용 draft | 새로고침 시 수정 진행 내용 소실 |
| ⚪ | AI 검수 뱃지 기준 상향 | 검수 품질(keep/edit 비율) 기반 상향 여지 |

---

## 준비중 항목 (의도적 미구현)

- **카카오 로그인** — ✅ KOE205 해결 완료 (0b03cf6). 커스텀 OAuth 방식(Supabase 프로바이더 우회). 비즈앱 전환 시 Supabase 기본 프로바이더로 복귀 가능
- **네이버 로그인** — Supabase 기본 provider 없음. 커스텀 구현 필요. 비즈앱 전환도 필요
- **애플 로그인** — Apple Developer 계정 필요 ($99/년). 계정 확보 후 연결 가능
- **휴대폰 번호 로그인** — 한국 SMS 제공사(NHN Cloud SENS 등) 계약 필요
- **user_id 데이터 귀속** — 현재 listings·conversations·messages가 device_id(임시) 기반. 로그인 완료 후 auth.uid() 기반으로 교체 필요
- **다른 카테고리 매물 저장** — E1p(임대인 상가), E1b(기업회원) Supabase 미연결 (E1 양도자만 연결됨)
- **공공데이터 자동채움** — 주소 입력 후 건축물대장 자동채움 미연결
- 로그아웃 / 회원탈퇴 (Auth 연결 전)
- 결제 수단 실등록 (PG 연동 전)
- Push 영업 실발송 (알림 인프라 전)
- 커뮤니티 채팅방 실시간 메시지 (현재 D4Chat만 Realtime 연결)
- 프리미엄 멤버십 구독 결제
- 노출 3층 (무료/프리미엄/광고) 실로직

---

## 브랜드 자산 현황

| 자산 | 상태 |
|------|------|
| Primary Blue: #1683B8 (최종 확정) | ✅ CSS `--color-brand-blue` 토큰 — 기존 토큰명 유지, 값만 교체 |
| 컬러 토큰 | ✅ `src/index.css` @theme 블록 (새 8토큰 매핑, tagline 전용색은 Mint로 흡수) |
| Pretendard 폰트 | ✅ CDN (index.html) |
| 워드마크 서체 Cafe24 Ssurround | ⬜ 미도입 — 색 우선 반영, 필요 시 별도 조각 |
| ModuMark SVG 컴포넌트 (최종 지오메트리 — 돌기 8개) | ✅ `src/components/ModuMark.jsx` |
| ModuSpinner (3D 궤도 로딩) | ✅ `src/components/ModuSpinner.jsx` — 행동 후 대기 4곳 적용 |
| favicon.svg | ✅ 새 심볼 + 16px 하이라이트 생략, theme-color meta |
| 반경/그림자 토큰 4개 | ✅ |
| 브랜드 패키지 원본 | ✅ `docs/brand/` 커밋됨 (스펙·레퍼런스 포함) |


## 2026-11-24 웹 기준 모바일 통합 오더 문서 전달

대표가 별도로 개발 중인 PC·모바일의 일관성을 위해 PC 확정 기준으로 이후 개발하도록 지시했다. `docs/ORDER-web-mobile-unification-v1.md`를 PC 원본과 동일하게 배치하고 CLAUDE 작업 시작 참조·BRAND 공통 원천·PROGRESS 수신 상태를 연결했다. 과거 앱 원천 방향보다 최신 오더가 우선하되 모바일 완성 기능·기기별 조작·더 엄격한 권한/마스킹은 유지한다.

공통 @theme31개 값·6역할·ModuArtwork/로고는 읽기 비교에서 이미 일치한다. 탐색 조회 필드·거래/전국 지역 필터·사진 오류/빈 결과·업체/프랜차이즈 공개 진입 등 현재 소스 차이와 단계별 수용 검사를 오더에 기록했다. 실제 배포/기기에서 재현 검증한 결과로 확대하지 않는다.

전달 파일과 참조 연결 완료이며 실행 중 Claude Code의 읽음·적용·양쪽 구현 검증은 미확인이다. 제품 코드·실 DB·권한·배포 변경과 제품 테스트는 이번 문서 전달에 포함하지 않는다. 기존 untracked .agents/.codex/AGENTS.md는 수정·스테이징하지 않는다.


## 2026-11-24 공통 등록 기반·직원 통제·인트라넷 후속 오더 수신

대표는 공통 등록/조회 기반부터 직원 통제와 사내 인트라넷까지 순서대로 연결하라고 지시했다. `docs/ORDER-shared-core-control-intranet-v1.md`를 PC와 동일하게 배치하고 CLAUDE 시작 참조에 연결했다. 변경 ID는 SHARED-CORE-20261124. PC `src/lib/listingPersistence.js`/`listings.js`의 저장 결과 확인·실패 보존·동일 UUID/제출 snapshot 재시도 계약과 business 입력/수정 보존 조건을 검토해 모바일에 적용한다.

동일 원장을 재사용하며 앱의 더 엄격한 quiet/공개 투영/완성 기능을 보호한다. 직원 권한은 회원 6역할과 분리하고 스키마·RLS는 기존 앱 검토/대표 실행 절차를 따른다. 이번 모바일 변경은 문서 전달만이며 앱 기능·DB·권한·배포·제품 테스트를 수행하지 않았다. 실행 중 Claude 읽음/반영·양쪽 실제 등록 왕복은 미확인이다.


## 2026-11-24 공통 서버 경계 코드·DB 영향 검토 요청

SERVER-CORE-20261124 오더 `docs/shared-listing-server-contract.md`와 단계오더 후속을 PC와 동일하게 배치했다. PC 단일 POST API·JWT 서버 검증 연결·공개 DTO·전송 계약·모의 HTTP 왕복이 준비됐다. 운영 승인 backend는 없으므로 기본503 CUTOVER_REQUIRED이고 기존 개발 UI를 자동전환하지 않는다.

담당자는 문서의 검증 소유권/공개 승인·원자적 요청receipt/revision/감사·현재 권한 재확인·기존 앱 기능 영향/전환 순서를 검토해 단일 DB 전환안을 제시한다. 기존 지침대로 PC가 별도 재잠금 SQL/정책을 임의 작성·적용하지 않는다. 모바일 기능 코드·실제 DB·권한·운영 배포는 이번 전달에서 바꾸지 않았다. 원격main의 기존 P0 e011c3d/07397b1은 보존하며 이번 새 서버 계약의 반영/실제 왕복과 구분한다.

## 2026-12-17 B85 브랜드 모바일 적용 (BRAND-B-20261217)
격리 브랜치에서 B85 SVG 14개·공통 렌더러·아이콘/manifest/메타 적용. 상세와 실제 검사 수치는 `docs/brand-b/MOBILE-REPORT.md`. 운영 미반영.

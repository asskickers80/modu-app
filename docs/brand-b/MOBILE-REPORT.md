# BRAND-B-20261217 모바일 적용 보고 (개발·모의 검수)

기준: PC 구현 `913f40a` / 검수 `1dfc0d5`, 모바일 기준 `9eb9eab`, 브랜치 `codex/brand-b-mobile-20261217`(격리 작업본). 운영·스토어 배포·DB·인증·권한 변경 없음, main 병합 없음.

## 적용
- 자산: 제공 SVG 14개를 `public/brand/b/`에 바이트 그대로(해시 `docs/brand-b/source-manifest.json`로 고정). 플랫폼 파생(`icon-*`, ICO, maskable, 공유 1200×630)은 `node scripts/gen-icons.mjs`로 SVG에서 생성 — 재생성 결과가 PC 산출물과 바이트 동일함을 확인.
- 코드: `ModuArtwork`(단일 `<img>` SVG 렌더러, 필터·재색칠 없음) · `brandAssets.js` · `brand.css`. `ModuMark/ModuLogo/BrandLogo`는 같은 시그니처 유지, 어두운 배경 소비 지점은 `theme="dark"`.
- 로딩: `ModuSpinner`는 기본 **심볼**(모바일 기존 의미 유지), 가로형은 `variant="lockup"` 명시. `ModuLoading/ModuLockup/ModuSymbolImage`는 B85 가로형·심볼로 교체, 실제 pending 동안만 깜빡이고 동작 줄이기에서는 정지. 접근성 이름 `loading`·`불러오는 중` 유지.
- 스플래시 `A1Splash`: 제공 세로형 dark. 홈 버튼 접근성 이름은 PC와 같은 `모두 홈`.
- 메타: favicon.svg/ico, Apple, manifest(any 2 + maskable 1, 앱 이름·색 유지), og/twitter 이미지, 버전 `20261217-b1`.
- 구형 로고/심볼/로딩 PNG·GIF 13개는 `docs/brand-b/archive/brand/`로 이동(Git 이력 보존). 제거: `ModuSymbol`·`moduSymbolGeometry`·`modu-d.css`(소비처 없음).
- 재발 방지: 구형 생성기 `scripts/gen-brand-assets.mjs`는 기본 실행이 막혀 있고 `--legacy-out=<폴더>`로만 별도 폴더에 생성(helper export 유지). `docs/BRAND.md` 로고 절을 B85 기준으로 갱신.
- 보존: 일반 아이콘·파트너 로고·매물/사용자 사진, 역할색·테마·카피·기능·데이터. `BrandPreviewPage`(개발 검토 화면)는 B85 기준으로 정리.

## 글자 형태 조건
독립 원본 워드마크 벡터는 없다. 제공 **임시 복원 벡터 글자**를 그대로 사용했고, **최종 운영 반영 전 글자 형태 승인이 필요**하다(미리보기 화면에도 표시).

## 검증 (모의 격리; 실서버·실기기 아님)
환경: 격리 Vite(5199), `.env` 미사용·비밀 아닌 fixture 값을 프로세스 환경변수로만 주입.
- 변경 전 기준(같은 환경): Playwright 5건 실패(coming-soon:21, demo-flow:146, industry-sub-prompt:130, next-action:142, seller/listing:25) — 동일 모의환경의 변경 전 코드(9eb9eab)에서도 동일 5실패 재현, 원인은 별도 조사(실서버 읽기 의존은 가설일 뿐 입증되지 않음). 변경 후에도 동일 5건, 신규 실패 0.
- 변경 후: `npm run lint` 4종 ok, `vite build` 성공, 단위 70 pass, Playwright 877 passed / 5 failed(위 기준과 동일) / 1 skipped.
- E1 보호: 변경 전 `e1-seller-snapshot` 외 E1 계열 29 passed → 변경 후 29 passed.
- 신규: `tests/brand-assets.unit.mjs`(4), `tests/brand-assets.spec.js`(10: 6역할 홈 헤더×360/390/768 포함, 비율±1%·잘림 없음·light/dark·스플래시·동작 줄이기·manifest/메타 응답). 기존 단언 변경 2건(동일 의미): 홈 버튼 이름 `modu symbol`→`모두 홈`, 로딩 shimmer 숨김→애니메이션 `none`.
- 사진: `mobile-shots/{before,after}-*.png`(스플래시·역할선택·양도인/기업회원 홈·/dev/brand 390/360/768).

## 양도인 영향 diff 요약
바꾼 것: 로고/로딩 렌더러와 헤더의 심볼 자산(공통). 안 바꾼 것: E1 입력·저장·사진·문안 로직 일체(E1 파일 무변경). 스냅샷 스위트 전 29 → 후 29 그린.

## 미검수·후속
실제 Safari/iOS·Android 설치와 OS 마스킹, 소셜 크롤러 결과, 실제 앱↔PC 왕복, 운영 배포 후 캐시 갱신은 미검수. 롤백: 이 브랜치 커밋 `git revert`(구형 원본은 archive에 보존).

## BRAND-REFINE-20261219 (모바일 반영)
- 기준: PC 257d1a8 + 보정 / 앱 cc91415. 원본 14 SVG 불변(해시 검사 유지). `scripts/refine-brand-lockups.mjs`로 `public/brand/b/refined/` 파생 8개 생성(PC 전달본과 바이트 동일). 파생과 원본의 차이는 첫 심볼 transform 하나뿐.
- (b3로 77% 갱신) 가로형 심볼 85→80%·중심 글자 전체높이 −3%(비율), 세로형 같은 80/85·글자높이 3% 상승, 글자·viewBox·컨테이너 동일. brandAssets resolver: lockup/stacked만 refined 경로, symbol은 원래 경로. 캐시 버전 20261219-b2.
- gen-icons: 공유 이미지 입력만 refined. 기존 아이콘 11종+ICO bytes 재생성 후 동일 확인. 모바일 favicon 대상 경로(public/favicon-32.png)는 기존 유지.
- 임시 복원 글자 승인 조건 유지. 운영/스토어/main/DB 미변경.

## BRAND-REFINE-B3-20261219
- 대표 요청으로 심볼만 80→77%(원본 대비 77/85)로 추가 축소. 중심 글자높이 −3%·글자 위치·15% 간격·viewBox·색·단독 아이콘 유지. 파생 8개와 공유 이미지 재생성, 캐시 20261219-b3. PC 94c5df5 스크립트 사용(PC 파생 8개와 cmp 동일).

## BRAND-REFINE-B4-20261219
- 대표 요청으로 심볼만 77→74%(원본 대비 74/85)로 추가 축소. 중심 글자높이 −3%·글자·15% 간격·viewBox·색·단독 아이콘 유지. 파생 8개·공유 이미지 재생성, 캐시 20261219-b4. PC 0e4f77b 스크립트 사용(PC 파생 8개와 cmp 동일).

## 운영 반영 기록 (2026-12-19, docs-only)
- Codex가 대표의 직접 지시로 앱 소스 `4defb1a`를 Vercel 운영에 배포: `dpl_8cEffLmvoAUajgvberxR7QENEj2L` — https://modu-app-asskickers80s-projects.vercel.app , modu-app-seven.vercel.app (PC e4bc154 / `dpl_FE4EGNPS4YCvyypd1VHiMtfrTdtT` / modu-web.vercel.app). 모바일 세션은 배포·병합을 하지 않았다.
- Codex 확인: 별칭 18자산 byte 동일, 실제 빌드 5화면 61로고 오류 0(HTTP API 차단 조건), 가입 이동 정상. main/DB/Auth/권한/스토어 변경 없음.
- main 9eb9eab·git-main 별칭은 이전 버전 — main 배포로 로고를 되돌리지 말 것. 병합은 별도 승인.
- 승인된 것은 임시 복원 글자 포함 74% 시안. 원본 벡터 확보 아님. 실기기·소셜 크롤러·실제 왕복 미확인.

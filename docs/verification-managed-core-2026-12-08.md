# 관리형 공통 백엔드 실제 적용·검증 — 2026-12-08

대표의 공통 백엔드/DB 통합 담당 승인에 따라 중단 단계부터 재개했다. 아래 결과는 웹·모바일 전체 UI 전환이나 정식 오픈 보안 완료를 뜻하지 않는다.

## 적용

- 프로젝트 `edcqvmgqskeoegpqxlzy`. 재개 전 private schema/RPC 부재 확인 후 원자적 migration 적용 성공. migration `20261208021853 managed_listing_core_v1`.
- 검토 SQL `docs/sql/shared-listing-managed-v1.sql`, SHA256 `f06b5c377abf6490d7c0d3c67a3c2bbb3036a83b0d5213939e0eb047068fa355`. 재적용 충돌 guard가 있으므로 같은 SQL을 다시 실행하지 않는다. 변경은 후속 migration으로 검토한다.
- 공통 Edge `listings-core` ACTIVE v1, 함수 ID `86fd86ba-3129-4ff4-b2a0-1a07b952250b`. 기존 폐쇄된 계정 생성 함수는 대체하지 않았다.
- endpoint `https://edcqvmgqskeoegpqxlzy.supabase.co/functions/v1/listings-core`. 8개 파일로 같은 gateway/service/public projection/RPC backend와 domain allowlist를 배포했다.
- 공개 list HTTP200, 무인증 owner.list HTTP401. 함수별 `verify_jwt:false`는 자체 getUser+DB JWT/session 검증을 사용하는 공개/보호 혼합 API를 위한 설정이다. 전역 Auth는 변경하지 않았다.
- 서버 키를 브라우저/채팅/Git로 회수하지 않았다. 서버도 anon key + 요청자의 JWT로 RPC를 호출한다.

## 실제 계정·자료 범위와 결과

기존 QA 계정 1,000명 중 seller/landlord/business/startup 각 1개, 총 4계정을 정상 비밀번호로 로그인했다. 신규 UUID 3건만 생성·수정했고 기존 자료의 수정/삭제/재분배는 하지 않았다.

| 검사 | 실제 결과 |
| --- | --- |
| 실제 API exercise | 17개 기록 체크 묶음 통과: 생성 동일 요청, owner 조회, 다른 계정 거부, revision 충돌, 직접 접근, 위조, 별도 클라이언트 같은 ID, 공개 투영, 신규 자료 정리 |
| 엄격 guard 재검증 | 8개 기록 체크 묶음 통과: raw PATCH HTTP403/SQLSTATE42501 및 id/title/updated_at/status 전후 불변, direct RPC 위조 HTTP200/INVALID_PAYLOAD |
| 권한 회수 후 원래 요청 재전송 | 6개 기록 체크 묶음 통과: hidden/revision3인 seller binding 1개만 active=false로 바꾼 뒤 본인 조회·원래 create/update receipt 모두 403/404 |
| 정리 | landlord/business deleted·active=true·revision3, seller hidden·active=false·revision3. 공개 자료 0건. write_context 잔류0, 해당 소유자 auth.sessions 잔류0 |

별도 클라이언트 왕복은 API 수준이다. 실제 앱 화면이 새 경로를 호출했다는 뜻이 아니다. 셋 중 seller를 비종결 hidden 상태에서 철회해 deleted 상태로 인한 거부를 철회 성공으로 오인하지 않도록 했다. raw 직접 읽기는 본인만 허용하며 직접 수정은 본인도 guard에서 거부한다.

기존 보존 지문은 count와 ID/시각에 한정된다. 전체 내용·비밀번호 hash를 읽거나 기존 1,580건의 권한을 전수 검증하지 않았다.

| 기존 대상 | 적용 전후 개수 | ID/시각 지문 |
| --- | --- | --- |
| listings (신규 검사 3건 제외) | 1,580 | `ea8b170533be8041e397b9eb7105cb49` (id+updated_at) |
| profiles | 1,011 | `9e0c2e7a9966167123dab9d65e9da7dc` (id+created_at) |
| Auth users | 1,012 | `a91f85ced2bbcf2f18108156ebfe14a0` (id+created_at) |

현재 listings 전체는 1,583건, 관리형 bindings 3건, receipts12건이다. 테스트 결과/UUID 계획은 Git 밖 비공개 `/Users/taewoo/Documents/ChatGPT/모두웹 이어가기/.private/shared-core-20261208`의 plan/report/guards-report/revocation-report 및 logout/db-verification JSON에 저장했다. 0700 디렉터리·0600 파일이며 비밀번호/토큰을 보고서에 기록하지 않는다. exercise 시점에는 아직 명시 logout 파일 기록이 없어 guards/revoked 재실행의 계정별 HTTP204 기록과 최종 DB 잔류0으로 보완했다. 기존 계정 명세/비밀번호는 기존 qa-members workspace를 재사용했다.

검증 하네스는 `scripts/qa/verify-shared-core.mjs`이며 명시 `--execute --workspace PATH --report-dir PATH`가 필요하다. 이미 철회된 완료 plan을 재등록하려고 실행하지 않는다. fresh 검증은 신규 계획·자료 범위를 검토하고, 철회 SQL은 해당 신규 hidden ID/revision/active 조건을 고정한다. 비밀 값은 인자로 전달하지 않는다.

## 코드 회귀·독립 검토

- `node --test tests/*.unit.mjs scripts/verify.test.mjs`: **263 passed, 0 failed**.
- 관련 Playwright `listing-api-boundary`, `listing-save-feedback`, `business-registration`: **11 passed** (13.6s).
- `node scripts/verify.mjs static`: env/lint/build 성공. 기존 unused/혼합 import·500kB chunk 경고는 남아 있다.
- 로그 `/private/tmp/modu-resume-{all-unit,static,browser}-20261208.log`. 실제 QA 로그는 `modu-live-core{-guards,-revoked}-20261208.log`.
- 독립 코드 검토 `/root/resume_live_review`: 거부 단언 강화, 비종결 철회 선조건, 명시 로그아웃 증거 보완 후 새 차단 finding0. 실제 DB/API 결과는 주 담당 실행 증거이며 리뷰어가 DB를 검증한 것으로 쓰지 않는다.

## 보안 adviser와 남은 전환

private 4테이블의 RLS enabled/no policy INFO는 revoke+기본거부 설계다. public RPC의 anon/auth SECURITY DEFINER 실행 WARN은 공개·보호 명령을 분리한 좁은 진입점을 의도적으로 허용한 결과다. empty search_path·payload allowlist·현재 Auth/세션·binding·receipt 재허가 검사를 적용하고 실제 부정 접근을 검사했다. [anon definer 경고](https://supabase.com/docs/guides/database/database-linter?lint=0028_anon_security_definer_function_executable), [authenticated definer 경고](https://supabase.com/docs/guides/database/database-linter?lint=0029_authenticated_security_definer_function_executable)의 권한 축소 지침을 후속 검토에서도 유지한다. adviser 전체 무경고로 보고하지 않는다.

기존 public RLS disabled/개발 allow_all 및 인증 보안 경고는 별도 정식 오픈 게이트다. 다른 테이블·전역 인증을 자동 변경하지 않았다. 기존 legacy 자료는 새 관리형 원장에 자동 편입하지 않았다.

다음은 웹/모바일 폼 DTO·동의·revision/요청 수명·공개 재조회 연결과 양쪽 화면 실제 왕복이다. 현재 DB 공개 투영은 지역·분류·가격 중심으로 제한해 제목/상호/소개/사진/정확 위치를 반환하지 않는다. 상세 공개 검증·사진 업로드 소유·Realtime 재연결·기존 자료의 소유권 확정이 필요하다. 직원 통제/고객 CRM/사내 인트라넷은 그 뒤 단계다.

## 차단 및 복구 원칙

문제 발견 시 `MODU_LISTING_RPC_DISABLED=1`로 공통 경로를 닫을 수 있다. 클라이언트 직접 REST fallback을 추가하지 않는다. 신규 관리형 행/감사/receipt가 생겼으므로 schema/guard를 무심코 제거하는 rollback은 금지한다. 기존 자료를 보존한 후 후속 migration으로 복구하고 capability 실패 시 닫힌 상태를 유지한다.

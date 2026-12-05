# 정외 강의평 아카이브

정치외교학부(정외과) 강의를 강의별로 모아, 두 종류의 글을 남길 수 있는 사이트입니다.

- 누구나 가입 신청 가능, **관리자가 직접 승인해야** 로그인 후 이용 가능
- 로그인한 사람만 글쓰기 가능
- **강의 목록은 관리자만 등록**합니다. 일반 사용자는 글을 쓸 때 기존 강의를
  검색해서 선택만 할 수 있어요 (`/admin/courses`에서 하나씩 또는 여러 개
  한번에 등록 가능)
- 강의 페이지에서 아래 탭으로 이동
  - **개요**: 총점·학습량·난이도·강의력·성취감 5개 항목 별점 + 항목별 서술형
    설명 + 기타 하고 싶은 말. **강의평 탭도 같은 글에서 나옵니다** — 작성은
    한 번만 하면 되고, "개요"에는 전체 내용이, "강의평"에는 별점 + 짧은
    코멘트가 자동으로 보여져요.
  - **강의평**: 위 글에서 별점 1개 + 한줄평만 뽑아서 보여주는 화면. 작성자
    이름은 안 보이고 "OO년 O학기 수강자"로만 표시. 추천(좋아요, 중복
    방지)·신고 가능
  - **시험정보(족보)**: 중간/기말/퀴즈 등 시험 관련 정보 (별도 글)
- 강의 페이지 상단에 그 강의의 평균 별점이 표시됩니다.
- 회원은 `/account`의 `내 소속/관리` 화면에서 소속 변경을 신청하고, 관리자는 같은 화면에서 승인·회원 권한·강의 요청을 관리합니다. 강의 등록·수정·삭제는 해당 화면의 `강의 관리`에서 할 수 있습니다.
- 신고된 글은 관리자 화면에서 확인할 수 있습니다 (삭제는 아직 Supabase Table Editor에서 수동으로)

## 최근 기능과 DB 마이그레이션

최신 소스에는 홈의 최근 강의평·족보 3개 패널, 강의 추가 요청, 관리자 강의 수정·삭제,
`내 소속/관리` 통합 화면이 포함되어 있습니다. 강의평·족보에는 작성 당시의 소속
(`ilchi`/`nachim`)을 `author_affiliation`에 저장하고 화면에도 표시합니다. 따라서 추후
소속별 자료를 조회하거나 정리할 때 현재 회원 프로필의 소속 변경과 구분할 수 있습니다.

기존 Supabase DB에는 기본 `schema.sql`과 `affiliation_access.sql`을 적용한 뒤 다음
파일을 SQL Editor에서 실행하세요. `affiliation_access.sql`을 이미 실행한 DB에는
전체 파일을 다시 실행하지 말고 새 수정용 파일만 추가로 실행하면 됩니다.

1. `supabase/fix_affiliation_admin_transfer.sql` — 반 관리자가 소속을 옮길 때 기존 관리자 역할을 자동 해제
2. `supabase/course_management.sql` — 강의 수정·삭제 정책, 강의 추가 요청 테이블과 승인 함수
3. `supabase/submission_affiliation.sql` — 강의평·족보 작성 당시 소속 컬럼, 트리거와 인덱스
4. `supabase/archive_visibility_and_import.sql` — 반별 자료 열람 권한, 통합 관리자 전용 권한 변경 함수, 대량 등록 RPC
5. `supabase/course_semester_labels.sql` — 강의별 개설 학기를 여러 라벨로 저장하도록 변경

회원 동의 및 재동의를 적용하려면 `supabase/normalize_profile_enrollment_year.sql`도 실행하세요. 기존 입학 연도 정리와 함께 개인정보 동의 기록·이메일 수신 설정 컬럼과 함수를 추가합니다. 정책 버전이 다른 기존 회원은 로그인 후 개인정보 처리방침 동의 화면을 통과해야 기존 승인 상태로 서비스를 계속 이용할 수 있습니다. 이메일 수신은 선택이며 계정 설정에서 철회할 수 있습니다. Google 로그인/가입 본인 확인용 인증 메일은 선택 이메일 수신 동의 대상이 아닙니다.

관리자 강의 화면의 시간 입력은 `이번 학기 강의 시간`으로 표시하고, 개설 학기는
쉼표로 구분해 여러 라벨(예: `26-1, 26-2`)을 입력할 수 있습니다. 기존 DB에서
앱을 배포하기 전에 위 마이그레이션을 실행하세요. 기존 단일 학기 값은 배열의 라벨 하나로
보존됩니다. `supabase/seed_2026_2.sql`도 사용할 경우 이 마이그레이션 뒤에 실행하세요.

관리 화면의 `강의평·족보 대량 등록`에 CSV/TSV 파일을 올리거나 텍스트를 붙여넣으면 미리보기 후 등록할 수 있습니다. 등록 소속은 업로더인 관리자 프로필의 소속을 사용합니다. 등록되지 않은 강의/교수 자료는 별도 목록으로 분류하고, 원본 행을 CSV로 내려받거나 등록 가능한 자료부터 먼저 처리할 수 있습니다. Supabase SQL Editor에서 직접 입력하려면 `supabase/import_archive_records.template.sql`을 열고 관리자 이메일과 JSON 자료 배열을 바꿔 실행하세요. SQL 템플릿은 등록된 강의와 일치하지 않는 항목이 있으면 확인 목록을 오류로 표시하고 전체를 취소합니다. 동일한 익명 자료를 다시 실행하면 기존 자료와 비교해 중복 삽입을 건너뜁니다.

통합 관리자만 `반별 강의평·족보 열람 권한`에서 자료 소속별로 나침반/일치단결반의 열람 체크를 바꿀 수 있습니다. 권한 변경은 기존 자료와 이후 자료에 모두 적용되며, 자료를 삭제하지 않습니다. 반 관리자는 이 설정을 변경할 수 없습니다.

### Google Sheets 자동 동기화

강의평·족보는 사이트 화면뿐 아니라 SQL Editor나 관리자 대량 등록으로 DB에 추가될 수 있으므로, Supabase **Database → Webhooks**에서 다음 웹훅을 각각 만드세요.

- 테이블 `overviews`, 이벤트 `INSERT`
- 테이블 `exam_infos`, 이벤트 `INSERT`
- 둘 다 `POST https://snu-review-nine.vercel.app/api/log-to-sheet`로 전송
- HTTP 헤더 `x-sheet-sync-secret`에 임의의 긴 비밀 문자열 설정

같은 문자열을 Vercel 환경변수 `SUPABASE_SHEET_WEBHOOK_SECRET`에도 저장하고 재배포하세요. 기존 로그인 기반 Google Sheets 환경변수(`GOOGLE_SERVICE_ACCOUNT_EMAIL`, `GOOGLE_PRIVATE_KEY`, `GOOGLE_SHEET_ID`)도 필요합니다. DB 웹훅은 행이 추가된 뒤 비동기로 호출됩니다.

사이트에서 새로 동기화하거나 누락 자료를 보충할 때 작성자 이름과 학번은 Google Sheets에 기록하지 않습니다. 기존 시트 열의 위치가 바뀌지 않도록 해당 두 열(F·G열)은 빈칸으로 남깁니다. 이미 시트에 기록된 과거 이름·학번 값은 자동으로 지워지지 않습니다. 해당 작성자가 복사본 삭제를 요청하면 운영자가 강의평·시험정보 시트에서 해당 자료 행을 삭제합니다. 소속반은 강의평 시트 O열, 시험정보 시트 K열에 있으므로 각 열의 머리글은 유지하세요.

이미 등록된 자료는 `/account`의 관리자 화면에서 통합 관리자가 **시트 누락 자료 동기화**를 눌러 보충할 수 있습니다. 시트의 기존 행 ID와 대조하므로 이미 기록된 자료는 건너뛰며, 최대 50행씩 묶어 기록해 Google Sheets 쓰기 요청을 줄입니다. 할당량 오류가 나면 잠시 기다린 뒤 다시 눌러도 누락분만 이어서 추가합니다.

### 프로필의 입학 연도

가입 신청에는 학번 전체 대신 입학 연도 네 자리(예: `2026`)만 입력하며, DB에도 그 연도만 저장합니다. 기존 프로필 값을 정리할 때는 Supabase SQL Editor에서 `supabase/normalize_profile_enrollment_year.sql`을 실행하세요. `2026-12345` 같은 값은 `2026`으로, `21-12345` 같은 두 자리 표기는 `2021`로 바꾸며, 관리자 계정의 자리표시값 `0000-00000`은 입학 연도가 아니므로 `NULL`로 바꿉니다. 이외 자동 판별할 수 없는 값은 트랜잭션을 중단하고 확인 목록을 표시합니다.

### 개인정보 동의와 반복 승인 요청 오류

개인정보 동의 기록을 포함한 최신 SQL을 Supabase SQL Editor에서 실행한 뒤 앱을 배포하세요. 이 SQL을 실행하기 전에는 앱이 새 프로필 필드를 조회하면서 접근 오류를 낼 수 있습니다. 개인정보 처리방침은 현재 구성의 운영 안내이며, 실제 Vercel 리전·Google Sheets 계정의 저장 지역 및 국외 이전 처리 근거를 확인한 뒤 운영 상황과 일치하게 유지해야 합니다.

반 소속 변경 신청을 이미 같은 결과로 처리한 요청이 반복 도착해도 오류를 반환하지 않도록 `supabase/fix_affiliation_admin_transfer.sql`을 최신 파일로 다시 실행할 수 있습니다. 이는 같은 요청의 `40001 이미 처리된 신청입니다.` 오류를 줄이는 멱등성 처리입니다. 짧은 간격의 요청 자체를 막는 속도 제한은 아니므로, 같은 오류가 계속되면 Supabase Logs에서 RPC 이름과 호출 시각을 확인해 반복 호출 주체를 찾아야 합니다.

소속 컬럼을 추가할 때 작성자 계정이 남아 있는 기존 자료는 그 시점의 프로필 소속으로
채워집니다. 작성자 계정이 없는 가져오기 자료는 과거 소속을 확인할 근거가 없어 `NULL`
(`소속 미분류`)로 남습니다. 새로 작성되는 자료는 DB 트리거가 작성자 프로필에서 소속을
가져오며, 프로필 소속이 나중에 바뀌어도 기존 자료의 작성 당시 분류는 유지됩니다.

기술 스택: **Next.js** (프론트+서버) + **Supabase** (로그인, 데이터베이스) — 둘 다 무료 플랜으로 충분합니다.

---

## 0. 준비물

- Node.js 18 이상 설치 (없다면 https://nodejs.org 에서 LTS 버전 설치)
- GitHub 계정
- Vercel 계정 (https://vercel.com , GitHub로 로그인 가능)
- Supabase 계정 (https://supabase.com , GitHub로 로그인 가능)

---

## 1. Supabase 프로젝트 만들기

1. https://supabase.com → **New project**
2. 이름, 비밀번호(DB 비밀번호, 나중에 안 쓰지만 기억해두세요), 리전은 **Northeast Asia (Seoul)** 선택 → Create
3. 프로젝트가 만들어지면 좌측 메뉴 **SQL Editor** 클릭
4. 이 프로젝트의 `supabase/schema.sql` 파일 내용을 전부 복사해서 붙여넣고 **Run** 클릭
   - 에러 없이 성공하면 `profiles`, `reviews` 테이블이 생성됩니다.
5. 좌측 메뉴 **Authentication → Providers → Email** 로 들어가서
   - **"Confirm email"** 옵션을 **꺼주세요** (Off).
     - 어차피 관리자가 가입을 직접 승인하기 때문에, 이메일 인증까지 이중으로 요구하면 오히려 가입이 막힐 수 있어요.
6. 좌측 메뉴 **Project Settings → API** 로 들어가서 아래 3개 값을 복사해둡니다.
   - `Project URL` → `NEXT_PUBLIC_SUPABASE_URL`
   - `anon public` 키 → `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `service_role` 키 → `SUPABASE_SERVICE_ROLE_KEY` (⚠️ 절대 외부에 공개하지 마세요)

---

## 2. 로컬에서 실행해보기 (선택, 건너뛰어도 됩니다)

```bash
cd course-review-app
npm install
cp .env.local.example .env.local
# .env.local 파일을 열어서 방금 복사한 값 3개를 채워넣기
npm run dev
```

브라우저에서 http://localhost:3000 접속해서 잘 뜨는지 확인.

---

## 3. GitHub에 올리기

```bash
cd course-review-app
git init
git add .
git commit -m "init"
```

GitHub에서 새 저장소(Repository)를 만든 뒤 (Public/Private 상관없음), 안내에 따라:

```bash
git remote add origin <본인 저장소 주소>
git branch -M main
git push -u origin main
```

---

## 4. Vercel로 배포하기 (무료)

1. https://vercel.com → **Add New → Project**
2. 방금 올린 GitHub 저장소 선택 → **Import**
3. **Environment Variables** 항목에 아래 3개를 등록 (Supabase에서 복사해둔 값)
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
4. **Deploy** 클릭 → 1~2분 후 `https://프로젝트명.vercel.app` 같은 주소가 생성됩니다.
   - 이 주소를 정외과 사람들에게 공유하면 됩니다.

---

## 5. 본인을 관리자로 설정하기

1. 배포된 사이트에서 **가입 신청**을 본인 계정으로 먼저 진행합니다.
2. Supabase **SQL Editor**에서 아래 문장을 실행 (이메일만 본인 것으로 바꾸기):

```sql
update profiles set is_admin = true, status = 'approved'
where id = (select id from auth.users where email = '본인이메일@example.com');
```

3. 다시 로그인하면 상단에 **"가입 승인"** 메뉴가 보이고, `/admin` 페이지에서 이후 가입 신청을 승인/반려할 수 있습니다.

---

## 6. 기존에 모아둔 강의평 데이터 옮기기

기존 자료(강의명/교수님/개설학기/총평/설명 등)가 있다면, 새 구조에서는 우선
`courses` 테이블에 강의(강의명+교수)를 만들고, 그 `id`를 참조해서 `overviews`
(개요) 또는 `exam_infos`(시험정보)에 각 글을 넣는 2단계 작업이 필요합니다.
가지고 있는 데이터를 알려주시면 옮기는 SQL/CSV를 만들어드릴게요.

---

## 폴더 구조 요약

```
app/
  page.tsx                 홈 (강의 검색 + 목록, course_stats 뷰 사용)
  course/[id]/page.tsx      강의 페이지 (개요/강의평/시험정보 탭)
  course/[id]/LikeButton.tsx    추천(좋아요) 버튼 (개요=강의평 공용)
  course/[id]/ReportButton.tsx  신고 버튼
  overview/[id]/page.tsx    개요 원문 상세 보기
  login, signup, pending    로그인/가입/승인대기
  write/page.tsx            무엇을 작성할지 고르는 페이지
  write/CourseSearchSelect.tsx  기존 강의 검색해서 선택하는 공용 컴포넌트
  write/overview            개요·강의평 작성 (기존 강의만 선택 가능)
  write/exam-info           시험정보(족보) 작성 (기존 강의만 선택 가능)
  account/page.tsx           내 소속 + 관리자 업무 통합 화면
  admin/page.tsx             관리자 호환 경로 (내 소속/관리로 이동)
  admin/courses/page.tsx     강의 목록 관리 (관리자 전용, 단건/일괄 등록)
  api/admin/approve,reject  승인/반려 처리 API
lib/supabase/              Supabase 클라이언트 (브라우저용 / 서버용)
lib/courses.ts             강의 검색, 관리자용 등록/일괄등록, 학기 표시 포맷터
middleware.ts               로그인 여부·승인 여부에 따른 접근 제어
supabase/schema.sql         DB 테이블(courses/overviews/overview_likes/
                             exam_infos/reports) + RLS
```

## 나중에 더 하면 좋은 것들

- 비밀번호 재설정(찾기) 기능
- 관리자 페이지에서 신고된 글 바로 삭제하는 버튼 (지금은 대상 ID만 보여주고, 삭제는 Supabase Table Editor에서 수동으로)
- 내가 쓴 글 수정/삭제 화면 (DB 정책상 가능하지만 화면은 아직 없음)

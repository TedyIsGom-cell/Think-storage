-- 정외 강의평 아카이브 · Supabase 스키마 (v3)
-- Supabase 프로젝트의 SQL Editor에 이 파일 내용을 그대로 붙여넣고 실행하세요.
-- 여러 번 다시 실행해도 안전하도록(idempotent) 작성했습니다.
--
-- v3에서 바뀐 점:
--   - "개요"와 "강의평"은 이제 하나의 글(overviews)입니다. 작성은 한 번만 하고,
--     화면에서 "개요"(전체 내용) / "강의평"(별점+짧은 코멘트, 익명, 추천/신고) 두
--     가지 방식으로 보여줍니다.
--   - 강의(courses)는 이제 관리자만 등록할 수 있습니다. 일반 사용자는 글을 쓸 때
--     기존 강의를 검색해서 선택만 합니다.
--   - 좋아요(추천)는 quick_reviews가 아니라 overviews에 붙습니다.
--   - v2에서 쓰던 quick_reviews / quick_review_likes 테이블은 더 이상 쓰지 않으므로
--     삭제합니다 (혹시 테스트로 넣은 데이터가 있다면 함께 삭제되니 참고하세요).

create extension if not exists pgcrypto;
create extension if not exists pg_trgm;

-- v2에서 쓰던 테이블 정리 (있으면 삭제, 없으면 무시)
drop table if exists quick_review_likes cascade;
drop table if exists quick_reviews cascade;

-- ────────────────────────────────────────────────────────────
-- 1) 사용자 프로필 (가입 승인 상태 포함)
-- ────────────────────────────────────────────────────────────
create table if not exists profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  name text not null,
  student_id text, -- 개인정보 최소화를 위해 입학 연도 네 자리만 저장. 화면에는 "OO학번"으로 익명 표시
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  is_admin boolean not null default false,
  created_at timestamptz not null default now()
);

-- ────────────────────────────────────────────────────────────
-- 2) 강의 (courses) — 관리자가 등록. 강의명 + 교수로 식별.
-- ────────────────────────────────────────────────────────────
create table if not exists courses (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  professor text not null,
  course_type text, -- 기존 분류 라벨: 전필/전선-가군/전선-나군/전선-다군(정치·외교)/교양 등
  day_time text, -- 예: "화 09:00-11:50" (이번 학기에만 의미 있는 시간표 표시용, 없어도 됨)
  semester_offered text[] not null default '{}', -- 개설 학기 라벨 목록 (예: {'26-1','26-2'})
  created_at timestamptz not null default now(),
  unique (name, professor)
);

create index if not exists courses_name_idx on courses using gin (name gin_trgm_ops);
create index if not exists courses_professor_idx on courses using gin (professor gin_trgm_ops);

-- courses 테이블이 이미 있었다면(v3 이전) 위 create table은 아무 효과가 없으므로,
-- 새 컬럼들을 명시적으로 추가합니다 (이미 있으면 무시).
alter table courses add column if not exists day_time text;
alter table courses add column if not exists semester_offered text[] not null default '{}';

-- ────────────────────────────────────────────────────────────
-- 3) 개요/강의평 (overviews) — 하나의 글, 두 가지 화면으로 보여짐
-- ────────────────────────────────────────────────────────────
create table if not exists overviews (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references courses(id) on delete cascade,
  author_id uuid references profiles(id) on delete cascade, -- null 허용: 과거 자료 일괄 등록 시 작성자 계정 없이 등록 가능
  semester text, -- 예: 26-1  ("강의평" 화면에서 "26년 1학기 수강자"로 표시)

  rating_total int check (rating_total between 1 and 5),
  rating_load int check (rating_load between 1 and 5),
  rating_difficulty int check (rating_difficulty between 1 and 5),
  rating_lecture int check (rating_lecture between 1 and 5),
  rating_satisfaction int check (rating_satisfaction between 1 and 5),

  reason_total text,
  reason_load text,
  reason_difficulty text,
  reason_lecture text,
  reason_satisfaction text,

  extra_comment text, -- "기타 하고 싶은 말" (강의평 화면의 한줄평으로도 사용)

  cohort_override text, -- 과거 자료 일괄 등록용: 있으면 이 값을 "OO학번"으로 표시 (작성자 이름 대신)

  likes_count int not null default 0,

  created_at timestamptz not null default now()
);

-- 한 사람이 같은 강의에 개요·강의평을 두 번 쓰지 못하게 함 (author_id가 null인
-- 과거 일괄 등록 데이터는 여러 건 있어도 괜찮음 — NULL은 유니크 제약에서 서로 다른 값으로 취급됨)
do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'overviews_course_author_unique'
  ) then
    alter table overviews
      add constraint overviews_course_author_unique unique (course_id, author_id);
  end if;
end $$;

-- ────────────────────────────────────────────────────────────
-- 4) 추천(좋아요) — overviews에 붙음, 중복 방지
-- ────────────────────────────────────────────────────────────
create table if not exists overview_likes (
  overview_id uuid not null references overviews(id) on delete cascade,
  user_id uuid not null references profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (overview_id, user_id)
);

create or replace function bump_overview_likes() returns trigger as $$
begin
  if (tg_op = 'INSERT') then
    update overviews set likes_count = likes_count + 1 where id = new.overview_id;
  elsif (tg_op = 'DELETE') then
    update overviews set likes_count = likes_count - 1 where id = old.overview_id;
  end if;
  return null;
end;
$$ language plpgsql security definer;

drop trigger if exists trg_overview_likes on overview_likes;
create trigger trg_overview_likes
  after insert or delete on overview_likes
  for each row execute function bump_overview_likes();

-- ────────────────────────────────────────────────────────────
-- 5) 시험정보 / 족보 (exam_infos)
-- ────────────────────────────────────────────────────────────
create table if not exists exam_infos (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references courses(id) on delete cascade,
  author_id uuid references profiles(id) on delete cascade, -- null 허용: 과거 자료 일괄 등록 시 작성자 계정 없이 등록 가능
  semester text,
  exam_type text, -- 중간고사/기말고사/퀴즈/기타
  content text not null,
  cohort_override text, -- 과거 자료 일괄 등록용: 있으면 이 값을 "OO학번"으로 표시
  created_at timestamptz not null default now()
);

-- ────────────────────────────────────────────────────────────
-- 6) 신고 (reports)
-- ────────────────────────────────────────────────────────────
create table if not exists reports (
  id uuid primary key default gen_random_uuid(),
  target_type text not null check (target_type in ('overview','exam_info')),
  target_id uuid not null,
  reporter_id uuid not null references profiles(id) on delete cascade,
  reason text,
  created_at timestamptz not null default now()
);

-- ────────────────────────────────────────────────────────────
-- 기존 DB 마이그레이션용 컬럼 추가/변경 (모든 테이블이 만들어진 뒤에 실행)
-- ────────────────────────────────────────────────────────────
alter table overviews add column if not exists cohort_override text;
alter table overviews add column if not exists likes_count int not null default 0;
alter table exam_infos add column if not exists cohort_override text;
alter table overviews alter column author_id drop not null;
alter table exam_infos alter column author_id drop not null;

-- ────────────────────────────────────────────────────────────
-- 7) 강의 목록/검색용 통계 뷰 (평균 별점 포함)
-- ────────────────────────────────────────────────────────────
drop view if exists course_stats;
create or replace view course_stats
  with (security_invoker = true) as
select
  c.id,
  c.name,
  c.professor,
  c.course_type,
  (select count(*) from overviews o where o.course_id = c.id) as overview_count,
  (select round(avg(o.rating_total)::numeric, 1) from overviews o where o.course_id = c.id and o.rating_total is not null) as avg_rating,
  (select count(*) from exam_infos e where e.course_id = c.id) as exam_info_count,
  c.day_time,
  c.semester_offered
from courses c;

-- ────────────────────────────────────────────────────────────
-- RLS 활성화
-- ────────────────────────────────────────────────────────────
alter table profiles enable row level security;
alter table courses enable row level security;
alter table overviews enable row level security;
alter table overview_likes enable row level security;
alter table exam_infos enable row level security;
alter table reports enable row level security;

create or replace function is_approved(uid uuid) returns boolean as $$
  select exists (select 1 from profiles p where p.id = uid and p.status = 'approved');
$$ language sql stable security definer;

create or replace function is_admin_user(uid uuid) returns boolean as $$
  select exists (select 1 from profiles p where p.id = uid and p.is_admin = true);
$$ language sql stable security definer;

-- ── profiles ──────────────────────────────────────────────
drop policy if exists "profiles_select_own" on profiles;
create policy "profiles_select_own" on profiles for select using (auth.uid() = id);

drop policy if exists "profiles_select_if_approved" on profiles;
create policy "profiles_select_if_approved" on profiles for select using (is_approved(auth.uid()));

drop policy if exists "profiles_insert_own" on profiles;
create policy "profiles_insert_own" on profiles for insert with check (auth.uid() = id);

-- ── courses (등록은 관리자만, 조회는 승인된 사용자만) ─────
drop policy if exists "courses_select_if_approved" on courses;
create policy "courses_select_if_approved" on courses
  for select using (is_approved(auth.uid()));

drop policy if exists "courses_insert_if_approved" on courses;
drop policy if exists "courses_insert_admin_only" on courses;
create policy "courses_insert_admin_only" on courses
  for insert with check (is_admin_user(auth.uid()));

-- ── overviews (개요/강의평) ───────────────────────────────
drop policy if exists "overviews_select_if_approved" on overviews;
create policy "overviews_select_if_approved" on overviews
  for select using (is_approved(auth.uid()));

drop policy if exists "overviews_insert_if_approved" on overviews;
create policy "overviews_insert_if_approved" on overviews
  for insert with check (auth.uid() = author_id and is_approved(auth.uid()));

drop policy if exists "overviews_update_own" on overviews;
create policy "overviews_update_own" on overviews
  for update using (auth.uid() = author_id);

drop policy if exists "overviews_update_admin" on overviews;
create policy "overviews_update_admin" on overviews
  for update using (is_admin_user(auth.uid()));

drop policy if exists "overviews_delete_own" on overviews;
create policy "overviews_delete_own" on overviews
  for delete using (auth.uid() = author_id);

drop policy if exists "overviews_delete_admin" on overviews;
create policy "overviews_delete_admin" on overviews
  for delete using (is_admin_user(auth.uid()));

-- ── overview_likes (추천) ────────────────────────────────
drop policy if exists "overview_likes_select_if_approved" on overview_likes;
create policy "overview_likes_select_if_approved" on overview_likes
  for select using (is_approved(auth.uid()));

drop policy if exists "overview_likes_insert_own" on overview_likes;
create policy "overview_likes_insert_own" on overview_likes
  for insert with check (auth.uid() = user_id and is_approved(auth.uid()));

drop policy if exists "overview_likes_delete_own" on overview_likes;
create policy "overview_likes_delete_own" on overview_likes
  for delete using (auth.uid() = user_id);

-- ── exam_infos (시험정보/족보) ────────────────────────────
drop policy if exists "exam_infos_select_if_approved" on exam_infos;
create policy "exam_infos_select_if_approved" on exam_infos
  for select using (is_approved(auth.uid()));

drop policy if exists "exam_infos_insert_if_approved" on exam_infos;
create policy "exam_infos_insert_if_approved" on exam_infos
  for insert with check (auth.uid() = author_id and is_approved(auth.uid()));

drop policy if exists "exam_infos_update_own" on exam_infos;
create policy "exam_infos_update_own" on exam_infos
  for update using (auth.uid() = author_id);

drop policy if exists "exam_infos_update_admin" on exam_infos;
create policy "exam_infos_update_admin" on exam_infos
  for update using (is_admin_user(auth.uid()));

drop policy if exists "exam_infos_delete_own" on exam_infos;
create policy "exam_infos_delete_own" on exam_infos
  for delete using (auth.uid() = author_id);

drop policy if exists "exam_infos_delete_admin" on exam_infos;
create policy "exam_infos_delete_admin" on exam_infos
  for delete using (is_admin_user(auth.uid()));

-- ── reports (신고) ────────────────────────────────────────
drop policy if exists "reports_insert_if_approved" on reports;
create policy "reports_insert_if_approved" on reports
  for insert with check (auth.uid() = reporter_id and is_approved(auth.uid()));

drop policy if exists "reports_select_own" on reports;
create policy "reports_select_own" on reports
  for select using (auth.uid() = reporter_id);

-- ────────────────────────────────────────────────────────────
-- API 접근 권한 부여 (GRANT) — 최근 Supabase 프로젝트는 이게 자동으로 안 붙습니다
-- ────────────────────────────────────────────────────────────
grant usage on schema public to authenticated, service_role;

grant select, insert, update, delete on
  profiles, courses, overviews, overview_likes, exam_infos, reports
  to authenticated;

grant select, insert, update, delete on
  profiles, courses, overviews, overview_likes, exam_infos, reports
  to service_role;

grant select on course_stats to authenticated;

grant execute on function is_approved(uuid) to authenticated, service_role;
grant execute on function is_admin_user(uuid) to authenticated, service_role;

-- ────────────────────────────────────────────────────────────
-- 최초 관리자 지정
-- ────────────────────────────────────────────────────────────
-- 가입 신청을 한 번 완료한 뒤, 아래 문장의 이메일을 본인 이메일로 바꿔서
-- SQL Editor에서 딱 한 번 실행하세요.
--
-- update profiles set is_admin = true, status = 'approved'
-- where id = (select id from auth.users where email = '본인이메일@example.com');

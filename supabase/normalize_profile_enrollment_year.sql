-- 가입 프로필에는 학번 전체 대신 입학 연도(YYYY)만 저장합니다.
-- 기존 값은 2026-12345 / 21-12345 / 2026 같은 형식에서 연도만 남깁니다.
-- 두 자리 연도는 이 사이트에서 사용해 온 OO학번 표기대로 20YY로 해석합니다.
begin;

alter table public.profiles
  add column if not exists privacy_consent_at timestamptz,
  add column if not exists privacy_policy_version text,
  add column if not exists email_notice_opt_in boolean not null default false,
  add column if not exists email_notice_updated_at timestamptz;

create table if not exists public.profile_consent_events (
  id bigint generated always as identity primary key,
  profile_id uuid not null references public.profiles(id) on delete cascade,
  consent_type text not null check (consent_type in ('privacy', 'email_notice')),
  policy_version text not null,
  granted boolean not null,
  recorded_at timestamptz not null default now()
);
alter table public.profile_consent_events enable row level security;
revoke all on public.profile_consent_events from public, anon, authenticated;
grant all on public.profile_consent_events to service_role;

do $$
declare
  invalid_profiles text;
begin
  select string_agg(p.id::text || '=' || p.student_id, ', ' order by p.id)
    into invalid_profiles
  from public.profiles p
  where nullif(btrim(p.student_id), '') is not null
    and btrim(p.student_id) <> '0000-00000'
    and btrim(p.student_id) !~ '^(19|20)[0-9]{2}($|[^0-9]|[0-9]{5,})'
    and btrim(p.student_id) !~ '^[0-9]{2}($|[^0-9])';

  if invalid_profiles is not null then
    raise exception '입학 연도를 자동 판별할 수 없는 프로필이 있습니다. 값 확인 후 정리하세요: %', invalid_profiles;
  end if;
end $$;

update public.profiles
set student_id = case
  when btrim(student_id) = '0000-00000' then null
  when btrim(student_id) ~ '^(19|20)[0-9]{2}($|[^0-9]|[0-9]{5,})'
    then substring(btrim(student_id) from '^([0-9]{4})')
  when btrim(student_id) ~ '^[0-9]{2}($|[^0-9])'
    then '20' || substring(btrim(student_id) from '^([0-9]{2})')
  else null
end
where student_id is not null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'profiles_student_id_enrollment_year'
      and conrelid = 'public.profiles'::regclass
  ) then
    alter table public.profiles
      add constraint profiles_student_id_enrollment_year
      check (student_id is null or student_id ~ '^(19|20)[0-9]{2}$');
  end if;
end $$;

drop function if exists public.register_archive_member(text, text, text);

create or replace function public.register_archive_member(
  p_name text,
  p_student_id text,
  p_affiliation text,
  p_privacy_consent boolean,
  p_email_notice_opt_in boolean
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user_id uuid := auth.uid();
  v_policy_version constant text := '2026-11-28-v1';
begin
  if v_user_id is null or not exists (
    select 1 from auth.users
    where id = v_user_id
      and lower(email) like '%@snu.ac.kr'
      and email_confirmed_at is not null
  ) then
    raise exception '인증된 서울대 계정으로 로그인해주세요.' using errcode = '42501';
  end if;

  if p_affiliation is null or p_affiliation not in ('ilchi', 'nachim')
     or p_name is null or length(trim(p_name)) not between 1 and 80
     or p_student_id is null or trim(p_student_id) !~ '^(19|20)[0-9]{2}$'
     or p_privacy_consent is distinct from true
     or p_email_notice_opt_in is null then
    raise exception '이름, 네 자리 입학 연도, 소속 반과 필수 동의 항목을 확인해주세요.' using errcode = '22023';
  end if;

  -- 기존 계정이 있으면 덮어쓰지 않습니다. 소속 변경은 별도 승인 절차로만 처리합니다.
  insert into public.profiles(
    id, name, student_id, affiliation, status, is_admin, admin_role,
    privacy_consent_at, privacy_policy_version, email_notice_opt_in, email_notice_updated_at
  ) values(
    v_user_id, trim(p_name), trim(p_student_id), p_affiliation, 'pending', false, null,
    now(), v_policy_version, p_email_notice_opt_in,
    case when p_email_notice_opt_in then now() else null end
  );
  insert into public.profile_consent_events(profile_id, consent_type, policy_version, granted)
  values(v_user_id, 'privacy', v_policy_version, true),
        (v_user_id, 'email_notice', v_policy_version, p_email_notice_opt_in);
end $$;

revoke all on function public.register_archive_member(text, text, text, boolean, boolean) from public, anon, authenticated;
grant execute on function public.register_archive_member(text, text, text, boolean, boolean) to authenticated, service_role;

create or replace function public.record_existing_member_consent(
  p_privacy_consent boolean,
  p_email_notice_opt_in boolean
) returns void
language plpgsql security definer set search_path = '' as $$
declare
  v_user_id uuid := auth.uid();
  v_policy_version constant text := '2026-11-28-v1';
begin
  if v_user_id is null then raise exception '로그인이 필요합니다.' using errcode = '42501'; end if;
  if p_privacy_consent is distinct from true or p_email_notice_opt_in is null then
    raise exception '필수 개인정보 처리 동의 여부를 확인해주세요.' using errcode = '22023';
  end if;

  update public.profiles
    set privacy_consent_at = now(), privacy_policy_version = v_policy_version,
        email_notice_opt_in = p_email_notice_opt_in, email_notice_updated_at = now()
    where id = v_user_id;
  if not found then raise exception '회원 프로필을 찾을 수 없습니다.' using errcode = 'P0002'; end if;

  insert into public.profile_consent_events(profile_id, consent_type, policy_version, granted)
  values(v_user_id, 'privacy', v_policy_version, true),
        (v_user_id, 'email_notice', v_policy_version, p_email_notice_opt_in);
end $$;
revoke all on function public.record_existing_member_consent(boolean, boolean) from public, anon, authenticated;
grant execute on function public.record_existing_member_consent(boolean, boolean) to authenticated, service_role;

create or replace function public.set_email_notice_preference(p_opt_in boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_user_id uuid := auth.uid();
  v_policy_version constant text := '2026-11-28-v1';
begin
  if v_user_id is null then raise exception '로그인이 필요합니다.' using errcode = '42501'; end if;
  if p_opt_in is null then raise exception '수신 설정을 확인해주세요.' using errcode = '22023'; end if;
  update public.profiles
    set email_notice_opt_in = p_opt_in, email_notice_updated_at = now()
    where id = v_user_id;
  if not found then raise exception '회원 프로필을 찾을 수 없습니다.' using errcode = 'P0002'; end if;
  insert into public.profile_consent_events(profile_id, consent_type, policy_version, granted)
  values(v_user_id, 'email_notice', v_policy_version, p_opt_in);
end $$;
revoke all on function public.set_email_notice_preference(boolean) from public, anon, authenticated;
grant execute on function public.set_email_notice_preference(boolean) to authenticated, service_role;

notify pgrst, 'reload schema';
commit;

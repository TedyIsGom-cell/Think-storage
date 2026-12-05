-- 정치외교학부 통합 아카이브: 기존 DB에 한 번 적용하는 추가 마이그레이션.
-- 기존 schema.sql이나 import SQL은 다시 실행하지 마세요. 강의·후기 데이터는 유지합니다.
-- 기존 회원 → 일치단결반, 기존 관리자 → 일치 관리자. 통합 관리자는 별도 지정.
begin;

alter table public.profiles add column if not exists affiliation text not null default 'ilchi';
alter table public.profiles add column if not exists admin_role text;
update public.profiles set admin_role = 'ilchi' where is_admin = true and admin_role is null;
alter table public.profiles alter column affiliation drop default;

do $$ begin
  if not exists (select 1 from pg_constraint where conname='profiles_affiliation_valid' and conrelid='public.profiles'::regclass) then
    alter table public.profiles add constraint profiles_affiliation_valid check (affiliation in ('ilchi','nachim'));
  end if;
  if not exists (select 1 from pg_constraint where conname='profiles_admin_role_valid' and conrelid='public.profiles'::regclass) then
    alter table public.profiles add constraint profiles_admin_role_valid check (admin_role in ('ilchi','nachim','integrated'));
  end if;
end $$;

-- is_admin은 기존 강의 관리/게시판과의 호환용 파생 필드입니다.
create or replace function public.archive_sync_admin_flag() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user in ('anon','authenticated') then
    raise exception '프로필 변경은 승인 절차를 통해서만 가능합니다.' using errcode='42501';
  end if;
  new.is_admin := new.admin_role is not null;
  return new;
end $$;
drop trigger if exists archive_sync_admin_flag on public.profiles;
create trigger archive_sync_admin_flag before insert or update on public.profiles
for each row execute function public.archive_sync_admin_flag();
update public.profiles set is_admin = (admin_role is not null);

create or replace function public.is_approved(uid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p where p.id=uid and p.status='approved');
$$;
create or replace function public.is_admin_user(uid uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p where p.id=uid and p.status='approved'
    and p.admin_role in ('ilchi','nachim','integrated'));
$$;
create or replace function public.archive_admin_for(p_affiliation text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles p where p.id=auth.uid() and p.status='approved'
    and (p.admin_role='integrated' or p.admin_role=p_affiliation));
$$;

-- 역할 판정은 수정 가능한 OAuth metadata/JWT 복사본이 아니라 현재 DB를 사용합니다.
create or replace function public.archive_require_admin() returns public.profiles
language plpgsql security definer set search_path = '' as $$
declare actor public.profiles;
begin
  select * into actor from public.profiles where id=auth.uid() for share;
  if not found or actor.status <> 'approved' or actor.admin_role is null
     or actor.admin_role not in ('ilchi','nachim','integrated') then
    raise exception '관리자 권한이 필요합니다.' using errcode='42501';
  end if;
  return actor;
end $$;

-- 공개 프로필에 대한 임의 INSERT/UPDATE(자기 승인·반/관리자 변조)를 금지합니다.
revoke all on public.profiles from public, anon, authenticated;
grant select on public.profiles to authenticated;
alter table public.profiles enable row level security;
do $$ declare p record; begin
  for p in select policyname from pg_policies where schemaname='public' and tablename='profiles'
  loop execute format('drop policy %I on public.profiles', p.policyname); end loop;
end $$;
create policy profiles_read_own on public.profiles for select to authenticated using (id=auth.uid());
create policy profiles_read_authors on public.profiles for select to authenticated
  using (status='approved' and public.is_approved(auth.uid()));
create policy profiles_read_scoped_admin on public.profiles for select to authenticated
  using (public.archive_admin_for(affiliation));

create or replace function public.register_archive_member(p_name text, p_student_id text, p_affiliation text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is null or not exists (select 1 from auth.users where id=auth.uid()
      and lower(email) like '%@snu.ac.kr' and email_confirmed_at is not null) then
    raise exception '인증된 서울대 계정으로 로그인해주세요.' using errcode='42501';
  end if;
  if p_affiliation is null or p_affiliation not in ('ilchi','nachim')
     or p_name is null or length(trim(p_name)) not between 1 and 80
     or p_student_id is null or trim(p_student_id) !~ '^(19|20)[0-9]{2}$' then
    raise exception '이름, 네 자리 입학 연도, 소속 반을 확인해주세요.' using errcode='22023';
  end if;
  -- 기존 계정이 있으면 덮어쓰지 않습니다. 소속 변경은 별도 승인 절차로만 처리합니다.
  insert into public.profiles(id,name,student_id,affiliation,status,is_admin,admin_role)
  values(auth.uid(),trim(p_name),trim(p_student_id),p_affiliation,'pending',false,null);
end $$;

create or replace function public.admin_set_member_status(p_user_id uuid, p_status text)
returns void language plpgsql security definer set search_path = '' as $$
declare actor public.profiles; target public.profiles;
begin
  actor := public.archive_require_admin();
  if p_status is null or p_status not in ('approved','rejected') then
    raise exception '올바르지 않은 승인 상태입니다.' using errcode='22023';
  end if;
  select * into target from public.profiles where id=p_user_id for update;
  if not found then raise exception '회원을 찾을 수 없습니다.' using errcode='P0002'; end if;
  if target.id=actor.id or target.admin_role is not null or
     not (actor.admin_role='integrated' or actor.admin_role=target.affiliation) then
    raise exception '담당 반의 일반 회원만 처리할 수 있습니다.' using errcode='42501';
  end if;
  if target.status <> 'pending' then
    raise exception '이미 처리된 가입 신청입니다.' using errcode='40001';
  end if;
  update public.profiles set status=p_status where id=target.id;
end $$;

create table if not exists public.affiliation_change_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  from_affiliation text not null check (from_affiliation in ('ilchi','nachim')),
  to_affiliation text not null check (to_affiliation in ('ilchi','nachim')),
  status text not null default 'pending' check (status in ('pending','approved','rejected','cancelled')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references public.profiles(id) on delete set null,
  check (from_affiliation <> to_affiliation)
);
create unique index if not exists affiliation_change_one_pending on public.affiliation_change_requests(user_id) where status='pending';
create index if not exists affiliation_change_queue on public.affiliation_change_requests(to_affiliation,status,created_at);
alter table public.affiliation_change_requests enable row level security;
revoke all on public.affiliation_change_requests from public, anon, authenticated;
grant select on public.affiliation_change_requests to authenticated;
grant all on public.affiliation_change_requests to service_role;
drop policy if exists affiliation_change_read on public.affiliation_change_requests;
create policy affiliation_change_read on public.affiliation_change_requests for select to authenticated
  using(user_id=auth.uid() or public.archive_admin_for(to_affiliation));

create or replace function public.request_affiliation_change(p_affiliation text)
returns void language plpgsql security definer set search_path = '' as $$
declare member public.profiles;
begin
  select * into member from public.profiles where id=auth.uid() for update;
  if not found or member.status <> 'approved' then
    raise exception '승인된 회원만 변경을 신청할 수 있습니다.' using errcode='42501';
  end if;
  if p_affiliation is null or p_affiliation not in ('ilchi','nachim') or p_affiliation=member.affiliation then
    raise exception '변경할 반을 선택해주세요.' using errcode='22023';
  end if;
  if exists(select 1 from public.affiliation_change_requests where user_id=member.id and status='pending') then
    raise exception '이미 승인 대기 중인 변경 신청이 있습니다.' using errcode='40001';
  end if;
  insert into public.affiliation_change_requests(user_id,from_affiliation,to_affiliation)
    values(member.id,member.affiliation,p_affiliation);
end $$;

create or replace function public.cancel_affiliation_change(p_request_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
begin
  update public.affiliation_change_requests set status='cancelled',reviewed_at=now()
    where id=p_request_id and user_id=auth.uid() and status='pending';
  if not found then raise exception '취소할 수 있는 신청이 없습니다.' using errcode='40001'; end if;
end $$;

create or replace function public.admin_review_affiliation_change(p_request_id uuid, p_approve boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare actor public.profiles; item public.affiliation_change_requests; member public.profiles;
begin
  actor := public.archive_require_admin();
  select * into item from public.affiliation_change_requests where id=p_request_id;
  if not found then raise exception '신청을 찾을 수 없습니다.' using errcode='P0002'; end if;
  if item.user_id=actor.id or not (actor.admin_role='integrated' or actor.admin_role=item.to_affiliation) then
    raise exception '이동할 반의 관리자 또는 통합 관리자만 처리할 수 있습니다.' using errcode='42501';
  end if;
  if p_approve is null then raise exception '승인 여부가 필요합니다.' using errcode='22023'; end if;
  select * into member from public.profiles where id=item.user_id for update;
  if not found then raise exception '회원을 찾을 수 없습니다.' using errcode='P0002'; end if;
  select * into item from public.affiliation_change_requests where id=p_request_id for update;
  if not found then raise exception '신청을 찾을 수 없습니다.' using errcode='P0002'; end if;
  if item.status <> 'pending' then
    -- 네트워크 지연 등으로 같은 결과가 재전송되면 성공 처리해 중복 오류를 막습니다.
    if (item.status='approved' and p_approve) or (item.status='rejected' and not p_approve) then return; end if;
    raise exception '이미 처리된 신청입니다.' using errcode='40001';
  end if;
  if member.status <> 'approved' or member.affiliation <> item.from_affiliation then
    raise exception '회원 상태가 변경되었습니다. 신청을 취소하고 다시 신청해주세요.' using errcode='40001';
  end if;
  if p_approve then
    -- 반 관리자 회원이 이동하면 이전 반 관리자 권한을 함께 해제합니다.
    -- 다른 반의 관리 권한을 자동으로 부여하지 않으며, 통합 관리자 권한은 유지합니다.
    update public.profiles
      set affiliation=item.to_affiliation,
          admin_role=case when member.admin_role in ('ilchi','nachim')
                               and member.admin_role <> item.to_affiliation
                          then null else member.admin_role end
      where id=member.id;
  end if;
  update public.affiliation_change_requests set status=case when p_approve then 'approved' else 'rejected' end,
    reviewed_by=actor.id,reviewed_at=now() where id=item.id;
end $$;

create or replace function public.admin_set_role(p_user_id uuid, p_role text)
returns void language plpgsql security definer set search_path = '' as $$
declare actor public.profiles; target public.profiles;
begin
  actor := public.archive_require_admin();
  if actor.admin_role <> 'integrated' or p_user_id=actor.id then
    raise exception '통합 관리자만 다른 회원의 역할을 지정할 수 있습니다.' using errcode='42501';
  end if;
  if p_role is not null and p_role not in ('ilchi','nachim','integrated') then
    raise exception '올바르지 않은 역할입니다.' using errcode='22023';
  end if;
  select * into target from public.profiles where id=p_user_id for update;
  if not found or target.status <> 'approved' then
    raise exception '승인된 회원을 선택해주세요.' using errcode='22023';
  end if;
  if p_role in ('ilchi','nachim') and p_role <> target.affiliation then
    raise exception '해당 반 소속 회원에게만 반 관리자 역할을 줄 수 있습니다.' using errcode='22023';
  end if;
  update public.profiles set admin_role=p_role where id=target.id;
end $$;

create or replace function public.admin_set_member_affiliation(
  p_user_id uuid, p_affiliation text, p_expected_affiliation text
) returns void language plpgsql security definer set search_path = '' as $$
declare actor public.profiles; target public.profiles;
begin
  actor := public.archive_require_admin();
  if actor.admin_role <> 'integrated' then
    raise exception '통합 관리자만 회원 소속을 직접 변경할 수 있습니다.' using errcode='42501';
  end if;
  if p_affiliation is null or p_affiliation not in ('ilchi','nachim')
     or p_expected_affiliation is null or p_expected_affiliation not in ('ilchi','nachim') then
    raise exception '소속 반을 확인해주세요.' using errcode='22023';
  end if;
  select * into target from public.profiles where id=p_user_id for update;
  if not found then raise exception '회원을 찾을 수 없습니다.' using errcode='P0002'; end if;
  if target.affiliation <> p_expected_affiliation then
    raise exception '다른 작업으로 소속이 바뀌었습니다. 새로고침 후 확인해주세요.' using errcode='40001';
  end if;
  if target.affiliation = p_affiliation then return; end if;
  if target.admin_role in ('ilchi','nachim') and target.admin_role <> p_affiliation then
    raise exception '반 관리자 역할을 먼저 해제한 뒤 소속을 변경해주세요. 이후 새 반 관리자 역할을 지정할 수 있습니다.' using errcode='42501';
  end if;
  -- 이전 신청을 나중에 승인해 관리자 수정 내용을 덮어쓰지 못하도록 함께 정리합니다.
  update public.affiliation_change_requests set status='cancelled',reviewed_at=now(),reviewed_by=actor.id
    where user_id=target.id and status='pending';
  -- status/name/student_id/admin_role은 바꾸지 않습니다. 반려·대기 회원도 자동 승인되지 않습니다.
  update public.profiles set affiliation=p_affiliation where id=target.id;
  -- 누가 어느 반에서 어느 반으로 바꾸었는지 기존 변경 이력에 기록합니다.
  insert into public.affiliation_change_requests(
    user_id,from_affiliation,to_affiliation,status,reviewed_at,reviewed_by
  ) values(target.id,target.affiliation,p_affiliation,'approved',now(),actor.id);
end $$;

-- 관리자 화면에서 역할과 소속을 한 번의 원자적 RPC로 저장합니다.
create or replace function public.admin_set_member_access(
  p_user_id uuid,
  p_affiliation text,
  p_role text,
  p_expected_affiliation text,
  p_expected_role text
) returns void language plpgsql security definer set search_path = '' as $$
declare actor public.profiles; target public.profiles;
begin
  actor := public.archive_require_admin();
  if actor.admin_role <> 'integrated' then
    raise exception '통합 관리자만 회원의 역할과 소속을 변경할 수 있습니다.' using errcode='42501';
  end if;
  if p_affiliation is null or p_affiliation not in ('ilchi','nachim')
     or p_expected_affiliation is null or p_expected_affiliation not in ('ilchi','nachim') then
    raise exception '소속 반을 확인해주세요.' using errcode='22023';
  end if;
  if p_role is not null and p_role not in ('ilchi','nachim','integrated') then
    raise exception '올바르지 않은 역할입니다.' using errcode='22023';
  end if;
  select * into target from public.profiles where id=p_user_id for update;
  if not found then raise exception '회원을 찾을 수 없습니다.' using errcode='P0002'; end if;
  if target.affiliation <> p_expected_affiliation
     or target.admin_role is distinct from p_expected_role then
    raise exception '회원 정보가 다른 작업으로 변경되었습니다. 새로고침 후 확인해주세요.' using errcode='40001';
  end if;
  if target.admin_role is distinct from p_role and target.id=actor.id then
    raise exception '본인의 관리자 역할은 변경할 수 없습니다.' using errcode='42501';
  end if;
  if p_role is not null and target.status <> 'approved' then
    raise exception '승인된 회원에게만 관리자 역할을 지정할 수 있습니다.' using errcode='22023';
  end if;
  if p_role in ('ilchi','nachim') and p_role <> p_affiliation then
    raise exception '반 관리자 역할과 소속 반이 일치해야 합니다.' using errcode='22023';
  end if;

  if target.affiliation <> p_affiliation then
    update public.affiliation_change_requests
      set status='cancelled', reviewed_at=now(), reviewed_by=actor.id
      where user_id=target.id and status='pending';
  end if;
  update public.profiles
    set affiliation=p_affiliation, admin_role=p_role
    where id=target.id;
  if target.affiliation <> p_affiliation then
    insert into public.affiliation_change_requests(
      user_id,from_affiliation,to_affiliation,status,reviewed_at,reviewed_by
    ) values(target.id,target.affiliation,p_affiliation,'approved',now(),actor.id);
  end if;
end $$;


-- 다른 테이블의 기존 관리자 판정도 승인 상태와 새 역할을 따르게 합니다.
do $$ begin
  if to_regclass('public.community_posts') is not null then
    execute $f$create or replace function public.community_is_moderator() returns boolean
      language sql stable security definer set search_path = '' as
      'select public.is_admin_user(auth.uid())'$f$;
  end if;
  if to_regprocedure('public.get_profile_by_email(text)') is not null then
    revoke all on function public.get_profile_by_email(text) from public,anon,authenticated;
    grant execute on function public.get_profile_by_email(text) to service_role;
  end if;
end $$;

revoke all on function public.archive_sync_admin_flag() from public,anon,authenticated;
revoke all on function public.archive_require_admin() from public,anon,authenticated;
do $$ declare fn text; begin
  foreach fn in array array[
    'public.is_approved(uuid)', 'public.is_admin_user(uuid)', 'public.archive_admin_for(text)',
    'public.register_archive_member(text,text,text)', 'public.admin_set_member_status(uuid,text)',
    'public.request_affiliation_change(text)', 'public.cancel_affiliation_change(uuid)',
    'public.admin_review_affiliation_change(uuid,boolean)', 'public.admin_set_role(uuid,text)',
    'public.admin_set_member_affiliation(uuid,text,text)',
    'public.admin_set_member_access(uuid,text,text,text,text)'
  ] loop
    execute format('revoke all on function %s from public,anon,authenticated',fn);
    execute format('grant execute on function %s to authenticated,service_role',fn);
  end loop;
end $$;
notify pgrst,'reload schema';
commit;

-- 최초 통합 관리자 지정: 아래 이메일을 본인 실제 가입 이메일로 바꿔 별도로 실행.
-- update public.profiles set admin_role='integrated',status='approved'
-- where id=(select id from auth.users where lower(email)=lower('본인이메일@snu.ac.kr'));

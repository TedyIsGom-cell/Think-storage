-- 강의 수정/삭제 권한과 회원의 강의 추가 요청 기능.
-- 기존 schema.sql 및 affiliation_access.sql을 적용한 뒤 Supabase SQL Editor에서 실행하세요.
begin;

grant update, delete on public.courses to authenticated;
drop policy if exists courses_update_admin_only on public.courses;
create policy courses_update_admin_only on public.courses
  for update to authenticated
  using (public.is_admin_user(auth.uid()))
  with check (public.is_admin_user(auth.uid()));
drop policy if exists courses_delete_admin_only on public.courses;
create policy courses_delete_admin_only on public.courses
  for delete to authenticated
  using (public.is_admin_user(auth.uid()));

create table if not exists public.course_requests (
  id uuid primary key default gen_random_uuid(),
  requester_id uuid references public.profiles(id) on delete set null,
  name text not null check (length(btrim(name)) > 0),
  professor text not null check (length(btrim(professor)) > 0),
  course_type text,
  note text,
  status text not null default 'pending' check (status in ('pending','approved','rejected')),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by uuid references public.profiles(id) on delete set null
);
create unique index if not exists course_request_pending_unique
  on public.course_requests(lower(btrim(name)), lower(btrim(professor)))
  where status='pending';
create index if not exists course_requests_status_created_idx
  on public.course_requests(status, created_at desc);

alter table public.course_requests enable row level security;
revoke all on public.course_requests from public, anon, authenticated;
grant select, insert on public.course_requests to authenticated;
grant all on public.course_requests to service_role;
drop policy if exists course_requests_select_authorized on public.course_requests;
create policy course_requests_select_authorized on public.course_requests
  for select to authenticated
  using (requester_id=auth.uid() or public.is_admin_user(auth.uid()));
drop policy if exists course_requests_insert_approved on public.course_requests;
create policy course_requests_insert_approved on public.course_requests
  for insert to authenticated
  with check (requester_id=auth.uid() and public.is_approved(auth.uid()));

create or replace function public.admin_review_course_request(p_request_id uuid, p_approve boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare actor public.profiles; item public.course_requests;
begin
  actor := public.archive_require_admin();
  if p_approve is null then
    raise exception '승인 여부를 선택해주세요.' using errcode='22023';
  end if;
  select * into item from public.course_requests where id=p_request_id for update;
  if not found then raise exception '강의 추가 요청을 찾을 수 없습니다.' using errcode='P0002'; end if;
  if item.status <> 'pending' then
    raise exception '이미 처리된 요청입니다.' using errcode='40001';
  end if;
  if p_approve then
    insert into public.courses(name, professor, course_type)
      values (btrim(item.name), btrim(item.professor), item.course_type)
      on conflict (name, professor) do nothing;
  end if;
  update public.course_requests
    set status=case when p_approve then 'approved' else 'rejected' end,
        reviewed_at=now(), reviewed_by=actor.id
    where id=item.id;
end $$;
revoke all on function public.admin_review_course_request(uuid,boolean) from public,anon,authenticated;
grant execute on function public.admin_review_course_request(uuid,boolean) to authenticated,service_role;
notify pgrst,'reload schema';
commit;

-- 소속별 강의평·족보 열람 권한과 관리자 텍스트 대량 등록 기능.
-- schema.sql, affiliation_access.sql, submission_affiliation.sql 적용 후 실행하세요.
begin;

create table if not exists public.archive_affiliation_access (
  source_affiliation text not null check (source_affiliation in ('ilchi','nachim')),
  viewer_affiliation text not null check (viewer_affiliation in ('ilchi','nachim')),
  can_view boolean not null default true,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles(id) on delete set null,
  primary key (source_affiliation, viewer_affiliation)
);

insert into public.archive_affiliation_access(source_affiliation,viewer_affiliation,can_view)
values ('ilchi','ilchi',true),('ilchi','nachim',true),('nachim','ilchi',true),('nachim','nachim',true)
on conflict (source_affiliation,viewer_affiliation) do nothing;

alter table public.archive_affiliation_access enable row level security;
revoke all on public.archive_affiliation_access from public,anon,authenticated;
grant select on public.archive_affiliation_access to authenticated;
drop policy if exists archive_affiliation_access_integrated_read on public.archive_affiliation_access;
create policy archive_affiliation_access_integrated_read on public.archive_affiliation_access
  for select to authenticated
  using (exists (select 1 from public.profiles p where p.id=auth.uid() and p.status='approved' and p.admin_role='integrated'));

create or replace function public.archive_can_view_affiliation(p_source_affiliation text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.profiles viewer
    where viewer.id=auth.uid() and viewer.status='approved'
      and (viewer.admin_role='integrated' or exists (
        select 1 from public.archive_affiliation_access access_rule
        where access_rule.source_affiliation=p_source_affiliation
          and access_rule.viewer_affiliation=viewer.affiliation
          and access_rule.can_view
      ))
  );
$$;

create or replace function public.admin_set_archive_affiliation_access(
  p_source_affiliation text, p_viewer_affiliation text, p_can_view boolean
) returns void language plpgsql security definer set search_path = '' as $$
declare actor public.profiles;
begin
  actor := public.archive_require_admin();
  if actor.admin_role <> 'integrated' then
    raise exception '통합 관리자만 반별 자료 열람 권한을 변경할 수 있습니다.' using errcode='42501';
  end if;
  if p_source_affiliation is null or p_source_affiliation not in ('ilchi','nachim')
     or p_viewer_affiliation is null or p_viewer_affiliation not in ('ilchi','nachim')
     or p_can_view is null then
    raise exception '자료 소속과 열람 반을 확인해주세요.' using errcode='22023';
  end if;
  update public.archive_affiliation_access
    set can_view=p_can_view, updated_at=now(), updated_by=actor.id
    where source_affiliation=p_source_affiliation and viewer_affiliation=p_viewer_affiliation;
  if not found then raise exception '열람 권한 설정을 찾을 수 없습니다.' using errcode='P0002'; end if;
end $$;

revoke all on function public.archive_can_view_affiliation(text) from public,anon,authenticated;
grant execute on function public.archive_can_view_affiliation(text) to authenticated,service_role;
revoke all on function public.admin_set_archive_affiliation_access(text,text,boolean) from public,anon,authenticated;
grant execute on function public.admin_set_archive_affiliation_access(text,text,boolean) to authenticated,service_role;

-- 기존의 전체 승인 회원 열람 정책을 소속 권한 정책으로 바꿉니다.
drop policy if exists "overviews_select_if_approved" on public.overviews;
drop policy if exists overviews_select_by_affiliation on public.overviews;
create policy overviews_select_by_affiliation on public.overviews
  for select to authenticated
  using (
    public.is_approved(auth.uid())
    and (author_id=auth.uid() or author_affiliation is null or public.archive_can_view_affiliation(author_affiliation))
  );

drop policy if exists "exam_infos_select_if_approved" on public.exam_infos;
drop policy if exists exam_infos_select_by_affiliation on public.exam_infos;
create policy exam_infos_select_by_affiliation on public.exam_infos
  for select to authenticated
  using (
    public.is_approved(auth.uid())
    and (author_id=auth.uid() or author_affiliation is null or public.archive_can_view_affiliation(author_affiliation))
  );

-- CSV/TSV에서 미리 확인한 행을 한 트랜잭션으로 등록합니다.
-- 작성자 계정은 대신 기록하지 않고, 업로더의 현재 반을 author_affiliation으로 저장합니다.
create or replace function public.admin_import_archive_records(p_records jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  actor public.profiles;
  item jsonb;
  v_course_id uuid;
  v_kind text;
  v_count integer;
  v_reviews integer := 0;
  v_exams integer := 0;
begin
  actor := public.archive_require_admin();
  if actor.affiliation not in ('ilchi','nachim') then
    raise exception '관리자 소속 반을 확인할 수 없습니다.' using errcode='22023';
  end if;
  if p_records is null or jsonb_typeof(p_records) <> 'array' then
    raise exception '가져올 자료가 올바른 배열 형식이 아닙니다.' using errcode='22023';
  end if;
  v_count := jsonb_array_length(p_records);
  if v_count < 1 or v_count > 300 then
    raise exception '한 번에 1~300건까지 등록할 수 있습니다.' using errcode='22023';
  end if;

  for item in select value from jsonb_array_elements(p_records) as elements(value) loop
    v_kind := item->>'kind';
    if v_kind is null or v_kind not in ('review','exam') then
      raise exception '자료 종류는 review 또는 exam이어야 합니다.' using errcode='22023';
    end if;
    begin
      v_course_id := (item->>'course_id')::uuid;
    exception when others then
      raise exception '강의 식별자가 올바르지 않습니다.' using errcode='22023';
    end;
    if not exists (select 1 from public.courses c where c.id=v_course_id) then
      raise exception '등록되지 않은 강의를 포함하고 있습니다.' using errcode='23503';
    end if;

    if v_kind='review' then
      if coalesce(item->>'rating_total','')='' and
         coalesce(item->>'rating_load','')='' and coalesce(item->>'rating_difficulty','')=''
         and coalesce(item->>'rating_lecture','')='' and coalesce(item->>'rating_satisfaction','')=''
         and coalesce(item->>'reason_total','')='' and coalesce(item->>'reason_load','')=''
         and coalesce(item->>'reason_difficulty','')='' and coalesce(item->>'reason_lecture','')=''
         and coalesce(item->>'reason_satisfaction','')='' and coalesce(item->>'extra_comment','')='' then
        raise exception '내용이 비어 있는 강의평이 있습니다.' using errcode='22023';
      end if;
      insert into public.overviews(
        course_id,author_id,semester,rating_total,rating_load,rating_difficulty,rating_lecture,rating_satisfaction,
        reason_total,reason_load,reason_difficulty,reason_lecture,reason_satisfaction,extra_comment,cohort_override,author_affiliation
      ) values (
        v_course_id,null,nullif(item->>'semester',''),
        nullif(item->>'rating_total','')::integer,nullif(item->>'rating_load','')::integer,
        nullif(item->>'rating_difficulty','')::integer,nullif(item->>'rating_lecture','')::integer,
        nullif(item->>'rating_satisfaction','')::integer,
        nullif(item->>'reason_total',''),nullif(item->>'reason_load',''),nullif(item->>'reason_difficulty',''),
        nullif(item->>'reason_lecture',''),nullif(item->>'reason_satisfaction',''),
        nullif(item->>'extra_comment',''),nullif(item->>'cohort_override',''),actor.affiliation
      );
      v_reviews := v_reviews+1;
    else
      if coalesce(item->>'content','')='' then
        raise exception '내용이 비어 있는 족보가 있습니다.' using errcode='22023';
      end if;
      insert into public.exam_infos(course_id,author_id,semester,exam_type,content,cohort_override,author_affiliation)
      values (
        v_course_id,null,nullif(item->>'semester',''),nullif(item->>'exam_type',''),
        item->>'content',nullif(item->>'cohort_override',''),actor.affiliation
      );
      v_exams := v_exams+1;
    end if;
  end loop;
  return jsonb_build_object('inserted_reviews',v_reviews,'inserted_exams',v_exams,'total',v_count,'author_affiliation',actor.affiliation);
end $$;

revoke all on function public.admin_import_archive_records(jsonb) from public,anon,authenticated;
grant execute on function public.admin_import_archive_records(jsonb) to authenticated,service_role;
notify pgrst,'reload schema';
commit;

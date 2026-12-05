-- 강의평·족보에 작성 당시의 반 소속을 저장해, 회원의 이후 소속 변경과 분리합니다.
-- affiliation_access.sql 적용 후 Supabase SQL Editor에서 실행하세요.
begin;

alter table public.overviews add column if not exists author_affiliation text;
alter table public.exam_infos add column if not exists author_affiliation text;

do $$ begin
  if not exists (select 1 from pg_constraint where conname='overviews_author_affiliation_valid' and conrelid='public.overviews'::regclass) then
    alter table public.overviews add constraint overviews_author_affiliation_valid
      check (author_affiliation is null or author_affiliation in ('ilchi','nachim'));
  end if;
  if not exists (select 1 from pg_constraint where conname='exam_infos_author_affiliation_valid' and conrelid='public.exam_infos'::regclass) then
    alter table public.exam_infos add constraint exam_infos_author_affiliation_valid
      check (author_affiliation is null or author_affiliation in ('ilchi','nachim'));
  end if;
end $$;

-- 기존 작성자 정보가 남아 있는 글은 현재 프로필의 소속으로 한 번 채웁니다.
-- 익명 일괄 등록 자료(author_id is null)는 임의 추정하지 않고 미분류로 둡니다.
update public.overviews o set author_affiliation=p.affiliation
from public.profiles p
where o.author_id=p.id and o.author_affiliation is null;
update public.exam_infos e set author_affiliation=p.affiliation
from public.profiles p
where e.author_id=p.id and e.author_affiliation is null;

create or replace function public.capture_submission_affiliation() returns trigger
language plpgsql security definer set search_path = '' as $$
declare profile_affiliation text;
begin
  if tg_op='UPDATE' then
    -- 작성 시점의 분류는 일반 수정으로 바뀌지 않게 고정합니다.
    new.author_affiliation := old.author_affiliation;
    return new;
  end if;
  if new.author_id is not null then
    select p.affiliation into profile_affiliation
      from public.profiles p where p.id=new.author_id;
    if profile_affiliation in ('ilchi','nachim') then
      new.author_affiliation := profile_affiliation;
    else
      new.author_affiliation := null;
    end if;
  elsif new.author_affiliation not in ('ilchi','nachim') then
    -- service_role로 과거 자료를 가져올 때만 유효한 반 값을 명시할 수 있습니다.
    new.author_affiliation := null;
  end if;
  return new;
end $$;
revoke all on function public.capture_submission_affiliation() from public,anon,authenticated;

drop trigger if exists capture_overview_affiliation on public.overviews;
create trigger capture_overview_affiliation before insert or update on public.overviews
  for each row execute function public.capture_submission_affiliation();
drop trigger if exists capture_exam_info_affiliation on public.exam_infos;
create trigger capture_exam_info_affiliation before insert or update on public.exam_infos
  for each row execute function public.capture_submission_affiliation();

create index if not exists overviews_author_affiliation_created_idx
  on public.overviews(author_affiliation, created_at desc) where author_affiliation is not null;
create index if not exists exam_infos_author_affiliation_created_idx
  on public.exam_infos(author_affiliation, created_at desc) where author_affiliation is not null;

notify pgrst,'reload schema';
commit;

-- 개설 학기를 단일 문자열에서 여러 라벨(text[])로 전환합니다.
-- 기존 '26-2' 값은 {'26-2'}로 보존되고, 값이 없는 강의는 빈 배열이 됩니다.
-- 앱 배포 전에 Supabase SQL Editor에서 한 번 실행하세요.

begin;

drop view if exists public.course_stats;

do $$
declare
  column_type text;
begin
  select data_type into column_type
  from information_schema.columns
  where table_schema = 'public'
    and table_name = 'courses'
    and column_name = 'semester_offered';

  if column_type is null then
    alter table public.courses
      add column semester_offered text[] not null default '{}';
  elsif column_type <> 'ARRAY' then
    alter table public.courses
      alter column semester_offered type text[]
      using case
        when semester_offered is null or btrim(semester_offered) = '' then '{}'::text[]
        else array[btrim(semester_offered)]::text[]
      end;
    update public.courses set semester_offered = '{}' where semester_offered is null;
    alter table public.courses alter column semester_offered set default '{}';
    alter table public.courses alter column semester_offered set not null;
  end if;
end $$;

create or replace view public.course_stats
  with (security_invoker = true) as
select
  c.id,
  c.name,
  c.professor,
  c.course_type,
  (select count(*) from public.overviews o where o.course_id = c.id) as overview_count,
  (select round(avg(o.rating_total)::numeric, 1) from public.overviews o where o.course_id = c.id and o.rating_total is not null) as avg_rating,
  (select count(*) from public.exam_infos e where e.course_id = c.id) as exam_info_count,
  c.day_time,
  c.semester_offered
from public.courses c;

grant select on public.course_stats to authenticated;

commit;

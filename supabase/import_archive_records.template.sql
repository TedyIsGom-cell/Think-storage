-- Supabase Dashboard > SQL Editor에서 실행하는 텍스트 일괄 등록 양식
-- 1) 아래 v_admin_email을 실제 관리자 로그인 이메일로 바꿉니다.
-- 2) v_records JSON 배열에 자료를 붙여 넣습니다. 강의명과 교수명은 courses의 값과 정확히 같아야 합니다.
-- 3) 전체를 한 번에 실행합니다. 등록되지 않은 강의/교수 쌍이 하나라도 있으면 필요한 목록을 표시하고 전체 등록을 취소합니다.
--
-- kind: "review" 또는 "exam"
-- review 점수: 1~5 또는 null. 글 필드는 필요한 것만 입력할 수 있습니다.
-- exam은 content 필수. cohort_override는 표시할 학번 연도(예: "21")이며 비우면 null.
-- author_affiliation은 입력하지 않습니다. 지정한 관리자 계정의 현재 소속으로 자동 저장됩니다.

begin;
do $import$
declare
  v_admin_email text := '관리자 로그인 이메일 입력';
  v_records jsonb := $records$
  [
    {
      "kind": "review",
      "course_name": "강의명",
      "professor": "교수명",
      "semester": "26-1",
      "rating_total": 5,
      "rating_load": 3,
      "rating_difficulty": 2,
      "rating_lecture": 5,
      "rating_satisfaction": 5,
      "reason_total": "총평 텍스트",
      "reason_load": "학습량 설명",
      "reason_difficulty": "난이도 설명",
      "reason_lecture": "강의력 설명",
      "reason_satisfaction": "만족도 설명",
      "extra_comment": "한 줄 평",
      "cohort_override": "21"
    },
    {
      "kind": "exam",
      "course_name": "강의명",
      "professor": "교수명",
      "semester": "26-1",
      "exam_type": "중간고사",
      "content": "족보 또는 시험 정보 텍스트",
      "cohort_override": "21"
    }
  ]
  $records$::jsonb;
  actor public.profiles;
  item jsonb;
  v_course_id uuid;
  v_kind text;
  v_inserted_reviews integer := 0;
  v_inserted_exams integer := 0;
  v_skipped_duplicates integer := 0;
  v_matches integer;
  v_unmatched_count integer := 0;
  v_unmatched_list text[] := array[]::text[];
  v_existing_professors text;
  v_unmatched_item text;
begin
  if v_admin_email = '관리자 로그인 이메일 입력' or position('@' in v_admin_email) = 0 then
    raise exception 'v_admin_email에 실제 관리자 로그인 이메일을 입력해주세요.';
  end if;
  select p.* into actor
  from auth.users u
  join public.profiles p on p.id = u.id
  where lower(u.email) = lower(v_admin_email)
    and p.status = 'approved'
    and p.admin_role in ('ilchi','nachim','integrated');
  if not found then
    raise exception '해당 이메일의 승인된 관리자 계정을 찾지 못했습니다.';
  end if;
  if actor.affiliation not in ('ilchi','nachim') then
    raise exception '관리자 프로필에 나침반 또는 일치단결반 소속을 설정해주세요.';
  end if;
  if jsonb_typeof(v_records) <> 'array' or jsonb_array_length(v_records) < 1 or jsonb_array_length(v_records) > 300 then
    raise exception '자료는 JSON 배열로 1~300건 입력해주세요.';
  end if;

  for item in select value from jsonb_array_elements(v_records) as elements(value) loop
    v_kind := item->>'kind';
    if v_kind is null or v_kind not in ('review','exam') then
      raise exception 'kind는 review 또는 exam이어야 합니다.';
    end if;
    select count(*), min(c.id::text)::uuid into v_matches, v_course_id
    from public.courses c
    where btrim(c.name) = btrim(item->>'course_name')
      and btrim(c.professor) = btrim(item->>'professor');
    if v_matches <> 1 then
      select string_agg(distinct c.professor, ', ' order by c.professor) into v_existing_professors
      from public.courses c
      where btrim(c.name) = btrim(item->>'course_name');
      if v_matches > 1 then
        v_unmatched_item := format('[중복 강의 등록] %s / %s (%s건 일치)', coalesce(item->>'course_name','(강의명 없음)'), coalesce(item->>'professor','(교수명 없음)'), v_matches);
      elsif v_matches = 0 and v_existing_professors is null then
        v_unmatched_item := format('[강의 미등록] %s / %s', coalesce(item->>'course_name','(강의명 없음)'), coalesce(item->>'professor','(교수명 없음)'));
      elsif v_matches = 0 then
        v_unmatched_item := format('[교수명 확인] %s / %s (현재 등록 교수: %s)', coalesce(item->>'course_name','(강의명 없음)'), coalesce(item->>'professor','(교수명 없음)'), coalesce(v_existing_professors,'없음'));
      end if;
      v_unmatched_count := v_unmatched_count + 1;
      if not (v_unmatched_list @> array[v_unmatched_item]) then
        v_unmatched_list := array_append(v_unmatched_list, v_unmatched_item);
      end if;
      continue;
    end if;

    if v_kind = 'review' then
      if coalesce(item->>'rating_total','') = ''
         and coalesce(item->>'rating_load','') = ''
         and coalesce(item->>'rating_difficulty','') = ''
         and coalesce(item->>'rating_lecture','') = ''
         and coalesce(item->>'rating_satisfaction','') = ''
         and coalesce(item->>'reason_total','') = ''
         and coalesce(item->>'reason_load','') = ''
         and coalesce(item->>'reason_difficulty','') = ''
         and coalesce(item->>'reason_lecture','') = ''
         and coalesce(item->>'reason_satisfaction','') = ''
         and coalesce(item->>'extra_comment','') = '' then
        raise exception '내용이 비어 있는 강의평입니다: % / %', item->>'course_name', item->>'professor';
      end if;
      if exists (
        select 1 from public.overviews o
        where o.course_id=v_course_id and o.author_id is null and o.author_affiliation=actor.affiliation
          and o.semester is not distinct from nullif(item->>'semester','')
          and o.rating_total is not distinct from nullif(item->>'rating_total','')::integer
          and o.rating_load is not distinct from nullif(item->>'rating_load','')::integer
          and o.rating_difficulty is not distinct from nullif(item->>'rating_difficulty','')::integer
          and o.rating_lecture is not distinct from nullif(item->>'rating_lecture','')::integer
          and o.rating_satisfaction is not distinct from nullif(item->>'rating_satisfaction','')::integer
          and o.reason_total is not distinct from nullif(item->>'reason_total','')
          and o.reason_load is not distinct from nullif(item->>'reason_load','')
          and o.reason_difficulty is not distinct from nullif(item->>'reason_difficulty','')
          and o.reason_lecture is not distinct from nullif(item->>'reason_lecture','')
          and o.reason_satisfaction is not distinct from nullif(item->>'reason_satisfaction','')
          and o.extra_comment is not distinct from nullif(item->>'extra_comment','')
          and o.cohort_override is not distinct from nullif(item->>'cohort_override','')
      ) then
        v_skipped_duplicates := v_skipped_duplicates + 1;
        continue;
      end if;
      insert into public.overviews (
        course_id, author_id, semester, rating_total, rating_load, rating_difficulty,
        rating_lecture, rating_satisfaction, reason_total, reason_load, reason_difficulty,
        reason_lecture, reason_satisfaction, extra_comment, cohort_override, author_affiliation
      ) values (
        v_course_id, null, nullif(item->>'semester',''),
        nullif(item->>'rating_total','')::integer, nullif(item->>'rating_load','')::integer,
        nullif(item->>'rating_difficulty','')::integer, nullif(item->>'rating_lecture','')::integer,
        nullif(item->>'rating_satisfaction','')::integer, nullif(item->>'reason_total',''),
        nullif(item->>'reason_load',''), nullif(item->>'reason_difficulty',''),
        nullif(item->>'reason_lecture',''), nullif(item->>'reason_satisfaction',''),
        nullif(item->>'extra_comment',''), nullif(item->>'cohort_override',''), actor.affiliation
      );
      v_inserted_reviews := v_inserted_reviews + 1;
    else
      if coalesce(item->>'content','') = '' then
        raise exception '족보 content는 비워둘 수 없습니다: % / %', item->>'course_name', item->>'professor';
      end if;
      if exists (
        select 1 from public.exam_infos e
        where e.course_id=v_course_id and e.author_id is null and e.author_affiliation=actor.affiliation
          and e.semester is not distinct from nullif(item->>'semester','')
          and e.exam_type is not distinct from nullif(item->>'exam_type','')
          and e.content is not distinct from item->>'content'
          and e.cohort_override is not distinct from nullif(item->>'cohort_override','')
      ) then
        v_skipped_duplicates := v_skipped_duplicates + 1;
        continue;
      end if;
      insert into public.exam_infos (
        course_id, author_id, semester, exam_type, content, cohort_override, author_affiliation
      ) values (
        v_course_id, null, nullif(item->>'semester',''), nullif(item->>'exam_type',''),
        item->>'content', nullif(item->>'cohort_override',''), actor.affiliation
      );
      v_inserted_exams := v_inserted_exams + 1;
    end if;
  end loop;
  if v_unmatched_count > 0 then
    raise exception '강의/교수를 확인하지 못한 자료 %건이 있어 전체 등록을 취소했습니다. 먼저 아래 항목을 강의 관리에서 추가하거나 교수명을 바로잡고 다시 실행하세요:%', v_unmatched_count, E'\n' || array_to_string(v_unmatched_list, E'\n');
  end if;
  raise notice '등록 완료: 강의평 %건, 족보 %건. 중복 건너뜀 %건. 소속: %', v_inserted_reviews, v_inserted_exams, v_skipped_duplicates, actor.affiliation;
end
$import$;
commit;

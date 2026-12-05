-- 직전 affiliation_access.sql을 이미 실행한 경우 이 추가 SQL만 실행하세요.
-- 아직 실행하지 않았다면 최신 affiliation_access.sql에 아래 내용이 포함되어 있습니다.
begin;

-- 반 변경 신청과 관리자 직접 변경이 같은 회원을 동시에 처리할 때 잠금 순서를 통일합니다.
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
    if (item.status='approved' and p_approve) or (item.status='rejected' and not p_approve) then return; end if;
    raise exception '이미 처리된 신청입니다.' using errcode='40001';
  end if;
  if member.status <> 'approved' or member.affiliation <> item.from_affiliation then
    raise exception '회원 상태가 변경되었습니다. 신청을 취소하고 다시 신청해주세요.' using errcode='40001';
  end if;
  if p_approve then
    if member.admin_role in ('ilchi','nachim') and member.admin_role <> item.to_affiliation then
      raise exception '통합 관리자가 기존 반 관리자 역할을 먼저 해제해야 합니다.' using errcode='42501';
    end if;
    update public.profiles set affiliation=item.to_affiliation where id=member.id;
  end if;
  update public.affiliation_change_requests set status=case when p_approve then 'approved' else 'rejected' end,
    reviewed_by=actor.id,reviewed_at=now() where id=item.id;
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

revoke all on function public.admin_set_member_affiliation(uuid,text,text) from public,anon,authenticated;
grant execute on function public.admin_set_member_affiliation(uuid,text,text) to authenticated,service_role;
revoke all on function public.admin_review_affiliation_change(uuid,boolean) from public,anon,authenticated;
grant execute on function public.admin_review_affiliation_change(uuid,boolean) to authenticated,service_role;
notify pgrst,'reload schema';
commit;

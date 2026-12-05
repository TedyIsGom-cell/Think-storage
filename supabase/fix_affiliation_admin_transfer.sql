-- 반 관리자가 다른 반으로 이동할 때 소속 변경 승인이 막히지 않도록 수정합니다.
-- 기존 affiliation_access.sql을 실행한 DB에서 이 파일만 추가로 실행하세요.
begin;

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
    -- 다른 반의 관리자 권한은 자동 승계하지 않고, 기존 반 역할만 해제합니다.
    -- 통합 관리자 권한은 반 소속과 독립적이므로 유지합니다.
    update public.profiles
      set affiliation=item.to_affiliation,
          admin_role=case when member.admin_role in ('ilchi','nachim')
                               and member.admin_role <> item.to_affiliation
                          then null else member.admin_role end
      where id=member.id;
  end if;
  update public.affiliation_change_requests
    set status=case when p_approve then 'approved' else 'rejected' end,
        reviewed_by=actor.id, reviewed_at=now()
    where id=item.id;
end $$;

revoke all on function public.admin_review_affiliation_change(uuid,boolean) from public,anon,authenticated;
grant execute on function public.admin_review_affiliation_change(uuid,boolean) to authenticated,service_role;
notify pgrst,'reload schema';
commit;

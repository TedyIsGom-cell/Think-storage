import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { ACCESS_FIELDS, AFFILIATIONS, ADMIN_LABELS, adminRole, isAffiliation } from "@/lib/access";
import ApproveButtons from "./ApproveButtons";
import MemberAccessEditor from "./MemberAccessEditor";
import CourseRequestButtons from "./CourseRequestButtons";
import ArchiveBulkImporter from "./ArchiveBulkImporter";
import ArchiveVisibilitySettings from "./ArchiveVisibilitySettings";
import ArchiveSheetSyncButton from "./ArchiveSheetSyncButton";

export default async function AdminManagement({ actorId }: { actorId: string }) {
  const supabase = createClient();
  const { data: actor } = await supabase.from("profiles").select(ACCESS_FIELDS).eq("id", actorId).maybeSingle();
  const role = adminRole(actor);
  if (!role) return null;

  let profilesQuery = supabase.from("profiles").select("id,name,student_id,status,affiliation,admin_role,created_at").order("created_at", { ascending: false });
  if (role !== "integrated") profilesQuery = profilesQuery.eq("affiliation", role);
  const [profilesResult, changesResult, reportsResult, courseRequestsResult, coursesResult] = await Promise.all([
    profilesQuery,
    (() => {
      let query = supabase.from("affiliation_change_requests").select("id,user_id,from_affiliation,to_affiliation,created_at,profiles!user_id(name,student_id)").eq("status", "pending").order("created_at", { ascending: true });
      if (role !== "integrated") query = query.eq("to_affiliation", role);
      return query;
    })(),
    supabase.from("reports").select("id,target_type,target_id,reason,created_at").order("created_at", { ascending: false }).limit(50),
    supabase.from("course_requests").select("id,name,professor,course_type,note,created_at,profiles!requester_id(name,student_id)").eq("status", "pending").order("created_at", { ascending: true }),
    supabase.from("courses").select("id,name,professor").order("name").limit(1000),
  ]);
  const visibilityResult = role === "integrated"
    ? await supabase.from("archive_affiliation_access").select("source_affiliation,viewer_affiliation,can_view").order("source_affiliation").order("viewer_affiliation")
    : { data: [], error: null };

  const profiles = profilesResult.data ?? [];
  const pending = profiles.filter(profile => profile.status === "pending" && !profile.admin_role);
  const pendingChangeUserIds = new Set((changesResult.data ?? []).map((change: any) => change.user_id));
  // 소속 변경 대기자는 위 승인 대기 칸에 있으므로 회원 목록에는 중복 표시하지 않습니다.
  const members = profiles.filter(profile => profile.status !== "pending" && !pendingChangeUserIds.has(profile.id));
  const label = (value: string) => isAffiliation(value) ? AFFILIATIONS[value] : "소속 확인 필요";
  const entryYear = (value: string | null) => value && /^(19|20)\d{2}$/.test(value) ? value : "미기재";

  return <div className="admin-management-content">
    <div className="admin-management-heading">
      <div><p className="eyebrow">관리자 도구</p><h2>회원·요청 관리 · {ADMIN_LABELS[role]}</h2><p>{role === "integrated" ? "가입 승인, 소속 변경, 강의 요청과 회원 권한을 한곳에서 처리합니다." : `${label(role)} 가입 신청과 ${label(role)}으로 이동하는 요청을 처리합니다.`}</p></div>
      <div className="flex gap-2 flex-wrap"><Link href="/admin/courses" className="btn btn-outline">강의 관리</Link><Link href="/admin/changelog" className="btn btn-outline">업데이트 내역</Link></div>
    </div>
    {(profilesResult.error || changesResult.error || reportsResult.error || courseRequestsResult.error || coursesResult.error) && <p role="alert" className="text-sm text-red-600">관리 정보를 불러오지 못했습니다. 관련 Supabase 마이그레이션 적용 여부를 확인해주세요.</p>}

    {isAffiliation(actor?.affiliation) ? <ArchiveBulkImporter courses={coursesResult.data ?? []} affiliation={actor.affiliation} /> : <section className="admin-management-section"><h3>강의평·족보 대량 등록</h3><p className="text-sm text-red-600">자료에 표시할 관리자 소속을 확인할 수 없습니다. 통합 관리자는 먼저 본인 계정에 나침반 또는 일치단결반 소속을 설정해주세요.</p></section>}

    {role === "integrated" && <section className="admin-management-section">
      <h3>구글 시트 동기화</h3>
      <p className="text-sm text-gray-500 mb-3">SQL로 직접 등록했거나 이전에 동기화되지 않은 자료를 시트에서 ID로 대조해 누락분만 추가합니다.</p>
      <ArchiveSheetSyncButton />
    </section>}

    {role === "integrated" && (visibilityResult.error
      ? <section className="admin-management-section"><h3>반별 강의평·족보 열람 권한</h3><p className="text-sm text-red-600">권한 설정을 불러오지 못했습니다. `supabase/archive_visibility_and_import.sql`을 SQL Editor에서 실행해주세요.</p></section>
      : <ArchiveVisibilitySettings initialSettings={visibilityResult.data ?? []} />)}

    <section className="admin-management-section">
      <h3>가입 승인 대기 <span>{pending.length}</span></h3>
      {!pending.length ? <p className="text-sm text-gray-500">대기 중인 신청이 없습니다.</p> : <div className="flex flex-col gap-2">{pending.map(profile => <article key={profile.id} className="card admin-member-row">
        <div className="admin-member-info"><strong>{profile.name}</strong><p className="text-sm">{label(profile.affiliation)} · 입학 연도 {entryYear(profile.student_id)}</p></div>
        <div className="admin-member-actions"><ApproveButtons userId={profile.id}/>{role === "integrated" && isAffiliation(profile.affiliation) && <MemberAccessEditor key={`${profile.id}-${profile.affiliation}-${profile.admin_role}`} userId={profile.id} name={profile.name} affiliation={profile.affiliation} role={profile.admin_role} approved={false} self={profile.id === actorId}/>}</div>
      </article>)}</div>}
    </section>

    <section className="admin-management-section">
      <h3>소속 변경 승인 대기 <span>{changesResult.data?.length ?? 0}</span></h3>
      <p className="text-sm text-gray-500 mb-3">이동할 반의 관리자 또는 통합 관리자가 처리합니다. 승인 전에는 기존 소속이 유지되며, 반 관리자 회원이 이동하면 기존 반의 관리자 권한은 승인과 함께 해제됩니다.</p>
      {!!changesResult.data?.length && <div className="flex flex-col gap-2">{changesResult.data.map((change: any) => <article key={change.id} className="card flex justify-between gap-4 flex-wrap">
        <div><strong>{change.profiles?.name || "회원"}</strong><p className="text-sm">입학 연도 {entryYear(change.profiles?.student_id ?? null)} · {label(change.from_affiliation)} → {label(change.to_affiliation)}</p></div><ApproveButtons requestId={change.id}/>
      </article>)}</div>}
      {!changesResult.data?.length && <p className="text-sm text-gray-500">대기 중인 변경 요청이 없습니다.</p>}
    </section>

    <section className="admin-management-section">
      <h3>강의 추가 요청 <span>{courseRequestsResult.data?.length ?? 0}</span></h3>
      {!!courseRequestsResult.data?.length ? <div className="flex flex-col gap-2">{courseRequestsResult.data.map((request: any) => <article key={request.id} className="card course-request-admin-row">
        <div><strong>{request.name}</strong><p className="text-sm">{request.professor}{request.course_type ? ` · ${request.course_type}` : ""}</p>{request.note && <p className="text-sm text-gray-500 mt-1">{request.note}</p>}<p className="text-xs text-gray-400 mt-1">{request.profiles?.name || "회원"} · 입학 연도 {entryYear(request.profiles?.student_id ?? null)}</p></div>
        <CourseRequestButtons requestId={request.id} name={request.name} professor={request.professor}/>
      </article>)}</div> : <p className="text-sm text-gray-500">대기 중인 강의 추가 요청이 없습니다.</p>}
    </section>

    <section className="admin-management-section">
      {role === "integrated" && <p className="text-sm text-gray-500 mb-3">관리자 역할은 소속 반과 일치해야 합니다. 본인의 관리자 역할은 변경할 수 없습니다.</p>}
      <h3>회원 목록 <span>{members.length}</span></h3>
      <div className="flex flex-col gap-2">{members.map(profile => <article key={`${profile.id}-${profile.admin_role}-${profile.affiliation}-${profile.status}`} className="card admin-member-row">
        <div className="admin-member-info"><strong>{profile.name}</strong><p className="text-sm">{label(profile.affiliation)} · 입학 연도 {entryYear(profile.student_id)} · {profile.status === "approved" ? "승인됨" : "반려됨"}{profile.admin_role ? ` · ${ADMIN_LABELS[profile.admin_role as keyof typeof ADMIN_LABELS] || profile.admin_role}` : ""}</p></div>
        {role === "integrated" && isAffiliation(profile.affiliation) && <MemberAccessEditor userId={profile.id} name={profile.name} affiliation={profile.affiliation} role={profile.admin_role} approved={profile.status === "approved"} self={profile.id === actorId}/>}
      </article>)}</div>
      {!members.length && <p className="text-sm text-gray-500">표시할 회원이 없습니다.</p>}
    </section>

    <section className="admin-management-section">
      <h3>확인 가능한 신고 <span>{reportsResult.data?.length ?? 0}</span></h3>
      {!!reportsResult.data?.length ? <div className="flex flex-col gap-2">{reportsResult.data.map(report => <article key={report.id} className="card text-sm"><p>{report.target_type} · {report.target_id}</p><p>{report.reason || "사유 없음"}</p></article>)}</div> : <p className="text-sm text-gray-500">확인할 신고가 없습니다.</p>}
    </section>
  </div>;
}

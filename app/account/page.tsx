import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { ACCESS_FIELDS, adminRole, isAffiliation } from "@/lib/access";
import AccountAffiliationManager from "./AccountAffiliationManager";
import AdminManagement from "@/app/admin/AdminManagement";
import EmailNoticePreference from "./EmailNoticePreference";

export default async function AccountPage() {
  const supabase = createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect("/login");
  const { data: profile } = await supabase.from("profiles").select(`${ACCESS_FIELDS}, email_notice_opt_in`).eq("id", auth.user.id).maybeSingle();
  if (!profile || profile.status !== "approved") redirect("/pending");
  if (!isAffiliation(profile.affiliation)) redirect("/complete-profile");

  const { data: pending } = await supabase.from("affiliation_change_requests").select("id,to_affiliation,status").eq("user_id", auth.user.id).eq("status", "pending").maybeSingle();
  const role = adminRole(profile);

  return <section className="card account-management-panel">
    <header className="account-management-heading"><div><p className="eyebrow">회원 설정</p><h1>내 소속/관리</h1><p>소속 변경 신청과 관리자 업무를 이곳에서 확인합니다.</p></div></header>
    <div className="account-management-section">
      <h2>내 소속</h2>
      <AccountAffiliationManager initialAffiliation={profile.affiliation} initialPending={pending} />
    </div>
    <EmailNoticePreference initialOptIn={profile.email_notice_opt_in === true} />
    {role && <div className="account-management-section account-admin-section"><AdminManagement actorId={auth.user.id} /></div>}
  </section>;
}

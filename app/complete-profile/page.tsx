"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { AFFILIATIONS, type Affiliation } from "@/lib/access";
import Link from "next/link";
import { PRIVACY_POLICY_VERSION } from "@/lib/privacy";

export default function CompleteProfilePage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [entryYear, setEntryYear] = useState("");
  const [affiliation, setAffiliation] = useState<Affiliation | "">("");
  const [privacyAccepted, setPrivacyAccepted] = useState(false);
  const [emailNoticeOptIn, setEmailNoticeOptIn] = useState(false);
  const [email, setEmail] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    try {
      const raw = sessionStorage.getItem("snu-review-signup-consent");
      const saved = raw ? JSON.parse(raw) : null;
      if (saved?.version === PRIVACY_POLICY_VERSION && saved?.privacyAccepted === true) {
        setPrivacyAccepted(true);
        setEmailNoticeOptIn(saved.emailNoticeOptIn === true);
      }
    } catch { /* The form below still requires an explicit choice. */ }
    void createClient().auth.getUser().then(({ data }) => setEmail(data.user?.email ?? ""));
  }, []);
  async function submit(e: React.FormEvent) {
    e.preventDefault(); if (busy) return;
    setBusy(true); setError("");
    if (!privacyAccepted) {
      setError("개인정보 수집·이용 동의가 필요합니다."); setBusy(false); return;
    }
    if (!/^(19|20)\d{2}$/.test(entryYear)) {
      setError("입학 연도 네 자리를 입력해주세요. 예: 2026");
      setBusy(false);
      return;
    }
    try {
      const { error } = await createClient().rpc("register_archive_member", {
        p_name: name.trim(), p_student_id: entryYear, p_affiliation: affiliation,
        p_privacy_consent: true, p_email_notice_opt_in: emailNoticeOptIn,
      });
      if (error) throw error;
      sessionStorage.removeItem("snu-review-signup-consent");
      router.replace("/pending"); router.refresh();
    } catch (e: any) { setError(e?.message || "신청하지 못했습니다. 다시 시도해주세요."); }
    finally { setBusy(false); }
  }
  return <section className="card max-w-md mx-auto">
    <h1 className="text-lg font-bold mb-2">정치외교학부 아카이브 가입 신청</h1>
    <p className="text-sm text-gray-500 mb-5">이름·입학 연도·소속 반을 입력해주세요. 선택한 반의 관리자 승인 후 이용할 수 있습니다.</p>
    <form onSubmit={submit} className="flex flex-col gap-4">
      {email && <p className="text-sm text-gray-600">구글 계정 이메일: <strong>{email}</strong></p>}
      <label className="text-sm">이름<input className="input mt-1" value={name} onChange={e=>setName(e.target.value)} maxLength={80} required /></label>
      <label className="text-sm">입학 연도<input className="input mt-1" type="text" inputMode="numeric" autoComplete="off" value={entryYear} onChange={e=>setEntryYear(e.target.value.replace(/\D/g, "").slice(0, 4))} placeholder="예: 2026" maxLength={4} pattern="(19|20)[0-9]{2}" aria-describedby="entry-year-help" required /></label>
      <p id="entry-year-help" className="-mt-3 text-xs text-gray-500">학번 전체가 아니라 입학 연도 네 자리만 입력하세요. 이 연도만 저장됩니다.</p>
      <fieldset><legend className="text-sm font-medium mb-2">소속 반</legend><div className="flex gap-4 flex-wrap">
        {(Object.keys(AFFILIATIONS) as Affiliation[]).map(key=><label key={key} className="flex items-center gap-2"><input type="radio" name="affiliation" value={key} checked={affiliation===key} onChange={()=>setAffiliation(key)} required />{AFFILIATIONS[key]}</label>)}
      </div></fieldset>
      <fieldset className="rounded-xl border border-gray-200 p-4 text-left">
        <legend className="px-1 text-sm font-medium">개인정보 동의</legend>
        <p className="text-xs leading-5 text-gray-600">이메일, 이름, 입학 연도, 소속 반은 가입·계정 및 소속 확인·회원 승인·서비스 운영에 이용하고 탈퇴/삭제 요청까지 보유합니다. 필수 동의를 거부하면 가입할 수 없습니다. 상세 내용은 <Link href="/privacy" className="underline">개인정보 처리방침</Link>을 확인하세요.</p>
        <label className="mt-3 flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={privacyAccepted} onChange={e=>setPrivacyAccepted(e.target.checked)} required /><span><strong>[필수]</strong> 개인정보 수집·이용에 동의합니다.</span></label>
        <label className="mt-3 flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={emailNoticeOptIn} onChange={e=>setEmailNoticeOptIn(e.target.checked)} /><span><strong>[선택]</strong> 서비스 업데이트와 계정·보안 안내 이메일을 받겠습니다. Google 로그인/가입 과정에서 본인 확인을 위해 발송되는 인증 메일은 이 선택 동의와 별개입니다. 거부해도 이용에 불이익이 없습니다.</span></label>
      </fieldset>
      <p className="text-xs text-gray-500">가입 후 소속 반 변경에는 이동할 반 관리자 또는 통합 관리자의 승인이 필요합니다. 일치피티는 승인된 일치단결반 학생, 일치 관리자, 통합 관리자만 이용할 수 있습니다.</p>
      {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
      <button className="btn btn-primary" disabled={busy || !affiliation || !privacyAccepted}>{busy ? "신청하는 중…" : "가입 승인 신청"}</button>
    </form>
  </section>;
}

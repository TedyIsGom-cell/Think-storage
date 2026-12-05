"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { PRIVACY_POLICY_VERSION } from "@/lib/privacy";

export default function PrivacyConsentPage() {
  const router = useRouter();
  const [required, setRequired] = useState(false);
  const [emailOptIn, setEmailOptIn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit() {
    if (!required || busy) return;
    setBusy(true); setError("");
    const { error: rpcError } = await createClient().rpc("record_existing_member_consent", {
      p_privacy_consent: true,
      p_email_notice_opt_in: emailOptIn,
    });
    if (rpcError) {
      setError(rpcError.message || "동의를 저장하지 못했습니다. 다시 시도해주세요.");
      setBusy(false);
      return;
    }
    router.replace("/");
    router.refresh();
  }

  return <section className="card mx-auto max-w-xl">
    <p className="eyebrow">개인정보 안내 · {PRIVACY_POLICY_VERSION}</p>
    <h1 className="text-xl font-bold">개인정보 처리방침 동의</h1>
    <p className="mt-3 text-sm leading-6">개인정보 처리방침이 업데이트되어 서비스 이용 전에 다시 확인하고 동의해야 합니다. 필수 동의를 완료하면 기존 계정과 승인 상태는 유지됩니다.</p>
    <p className="mt-3 text-sm"><Link href="/privacy" className="underline">개인정보 처리방침 전문 보기</Link></p>
    <fieldset className="mt-5 rounded-xl border border-gray-200 p-4">
      <legend className="px-1 text-sm font-medium">동의 항목</legend>
      <label className="flex items-start gap-2 text-sm leading-6">
        <input type="checkbox" className="mt-1" checked={required} onChange={e => setRequired(e.target.checked)} />
        <span><strong>[필수]</strong> 개인정보 처리방침을 확인했고, 서비스 제공을 위한 개인정보 수집·이용 및 처리에 동의합니다.</span>
      </label>
      <label className="mt-3 flex items-start gap-2 text-sm leading-6">
        <input type="checkbox" className="mt-1" checked={emailOptIn} onChange={e => setEmailOptIn(e.target.checked)} />
        <span><strong>[선택]</strong> 서비스 업데이트와 계정·보안 관련 안내를 이메일로 받겠습니다. 거부해도 서비스 이용에 불이익이 없습니다. Google 로그인/가입 과정에서 본인 확인을 위해 발송되는 인증 메일은 이 선택 동의에 포함되지 않습니다.</span>
      </label>
    </fieldset>
    {error && <p role="alert" className="mt-3 text-sm text-red-600">{error}</p>}
    <button className="btn btn-primary mt-5 w-full" disabled={!required || busy} onClick={() => void submit()}>{busy ? "저장 중…" : "동의하고 계속"}</button>
  </section>;
}

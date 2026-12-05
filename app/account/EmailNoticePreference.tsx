"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

export default function EmailNoticePreference({ initialOptIn }: { initialOptIn: boolean }) {
  const [optIn, setOptIn] = useState(initialOptIn);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function change(next: boolean) {
    if (busy || next === optIn) return;
    setBusy(true); setMessage(""); setError("");
    const { error: rpcError } = await createClient().rpc("set_email_notice_preference", { p_opt_in: next });
    if (rpcError) setError(rpcError.message || "설정을 저장하지 못했습니다.");
    else { setOptIn(next); setMessage("이메일 수신 설정을 저장했습니다."); }
    setBusy(false);
  }

  return <div className="account-management-section">
    <h2>이메일 안내 수신</h2>
    <p className="mb-3 text-sm text-gray-500">서비스 업데이트와 계정·보안 관련 안내에 대한 선택 설정입니다. Google 로그인/가입 과정의 본인 확인용 인증 메일은 이 설정과 별개입니다.</p>
    <label className="flex items-start gap-2 text-sm">
      <input className="mt-1" type="checkbox" checked={optIn} disabled={busy} onChange={e => void change(e.target.checked)} />
      <span>이메일로 안내 받기</span>
    </label>
    {message && <p role="status" className="mt-2 text-sm">{message}</p>}
    {error && <p role="alert" className="mt-2 text-sm text-red-600">{error}</p>}
  </div>;
}

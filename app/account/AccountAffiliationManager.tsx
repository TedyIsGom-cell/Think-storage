"use client";

import { useState } from "react";
import { AFFILIATIONS, isAffiliation, type Affiliation } from "@/lib/access";
import { createClient } from "@/lib/supabase/client";

type Change = { id: string; to_affiliation: string; status: string };

export default function AccountAffiliationManager({ initialAffiliation, initialPending }: { initialAffiliation: Affiliation; initialPending: Change | null }) {
  const [current, setCurrent] = useState(initialAffiliation);
  const [pending, setPending] = useState(initialPending);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function load() {
    const supabase = createClient();
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) throw new Error("로그인이 필요합니다.");
    const [profileResult, requestResult] = await Promise.all([
      supabase.from("profiles").select("affiliation").eq("id", auth.user.id).single(),
      supabase.from("affiliation_change_requests").select("id,to_affiliation,status").eq("user_id", auth.user.id).eq("status", "pending").maybeSingle(),
    ]);
    if (profileResult.error || requestResult.error) throw profileResult.error || requestResult.error;
    if (!isAffiliation(profileResult.data?.affiliation)) throw new Error("소속 정보를 불러오지 못했습니다.");
    setCurrent(profileResult.data.affiliation); setPending(requestResult.data);
  }

  async function act(cancel: boolean) {
    if (busy) return;
    if (!cancel && !window.confirm("소속 반 변경을 신청할까요? 승인될 때까지 현재 소속이 유지됩니다.")) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const { error } = cancel
        ? await createClient().rpc("cancel_affiliation_change", { p_request_id: pending?.id })
        : await createClient().rpc("request_affiliation_change", { p_affiliation: current === "ilchi" ? "nachim" : "ilchi" });
      if (error) throw error;
      await load();
      setNotice(cancel ? "신청을 취소했습니다." : "변경을 신청했습니다. 관리자 승인을 기다려주세요.");
    } catch (cause: any) {
      setError(cause?.message || "처리하지 못했습니다.");
    } finally { setBusy(false); }
  }

  return <div className="account-affiliation-manager">
    <div className="account-affiliation-current"><span>현재 소속</span><strong>{AFFILIATIONS[current]}</strong></div>
    <p className="text-sm text-gray-500">반 변경은 이동할 반의 관리자 또는 통합 관리자가 승인합니다. 승인 전에는 현재 소속과 이용 권한이 유지됩니다.</p>
    {pending ? <div className="account-affiliation-pending"><span>변경 신청 · {isAffiliation(pending.to_affiliation) ? AFFILIATIONS[pending.to_affiliation] : "확인 필요"} · 승인 대기</span><button className="btn btn-outline" disabled={busy} onClick={() => void act(true)}>신청 취소</button></div> : <button className="btn btn-outline self-start" disabled={busy} onClick={() => void act(false)}>{current === "ilchi" ? "나침반으로 변경 신청" : "일치단결반으로 변경 신청"}</button>}
    {notice && <p role="status" className="text-sm">{notice}</p>}{error && <p role="alert" className="text-sm text-red-600">{error}</p>}
  </div>;
}

"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export default function CourseRequestButtons({ requestId, name, professor }: { requestId: string; name: string; professor: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function review(approve: boolean) {
    if (busy) return;
    const action = approve ? "강의 목록에 등록하고 요청을 승인" : "요청을 반려";
    if (!window.confirm(`“${name} / ${professor}” 요청을 ${action}할까요?`)) return;
    setBusy(true); setError("");
    try {
      const { error } = await createClient().rpc("admin_review_course_request", { p_request_id: requestId, p_approve: approve });
      if (error) throw error;
      router.refresh();
    } catch (cause: any) {
      setError(cause?.message || "요청을 처리하지 못했어요.");
    } finally { setBusy(false); }
  }

  return <div className="course-request-review-actions">
    <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void review(true)}>{busy ? "처리 중…" : "등록 및 승인"}</button>
    <button type="button" className="btn btn-outline" disabled={busy} onClick={() => void review(false)}>반려</button>
    {error && <p className="text-sm text-red-600" role="alert">{error}</p>}
  </div>;
}

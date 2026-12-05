"use client";

import { useState } from "react";

export default function ArchiveSheetSyncButton() {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function syncMissingRows() {
    if (busy || !window.confirm("시트에 자료 ID가 없는 강의평·족보만 찾아 추가합니다. 기존 자료는 중복 추가하지 않습니다. 진행할까요?")) return;
    setBusy(true); setMessage(""); setError("");
    try {
      const response = await fetch("/api/log-to-sheet/backfill", { method: "POST" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.error || "시트 동기화에 실패했습니다.");
      setMessage(`동기화 완료: 강의평 ${result.overviewSynced}건, 족보 ${result.examSynced}건 추가`);
    } catch (cause: any) {
      setError(cause?.message || "시트 동기화에 실패했습니다.");
    } finally { setBusy(false); }
  }

  return <div className="flex flex-col items-start gap-2">
    <button type="button" className="btn btn-outline" disabled={busy} onClick={() => void syncMissingRows()}>
      {busy ? "시트 확인 중…" : "시트 누락 자료 동기화"}
    </button>
    {message && <p role="status" className="text-sm text-green-700">{message}</p>}
    {error && <p role="alert" className="text-sm text-red-600">{error}</p>}
  </div>;
}

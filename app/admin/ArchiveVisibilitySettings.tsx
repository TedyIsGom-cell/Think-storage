"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { AFFILIATIONS, type Affiliation } from "@/lib/access";

type Setting = { source_affiliation: Affiliation; viewer_affiliation: Affiliation; can_view: boolean };
const SOURCES: Affiliation[] = ["nachim", "ilchi"];
const VIEWERS: Affiliation[] = ["nachim", "ilchi"];

export default function ArchiveVisibilitySettings({ initialSettings }: { initialSettings: Setting[] }) {
  const router = useRouter();
  const [settings, setSettings] = useState(initialSettings);
  const [busyKey, setBusyKey] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  async function change(source: Affiliation, viewer: Affiliation, checked: boolean) {
    const sourceName = AFFILIATIONS[source];
    const viewerName = AFFILIATIONS[viewer];
    if (!window.confirm(`${sourceName} 소속 강의평·족보를 ${viewerName}에서 ${checked ? "열람할 수 있도록 허용" : "열람할 수 없도록 제한"}합니다. 이 설정은 기존 자료와 이후 등록 자료에 모두 적용됩니다. 자료 자체는 삭제되지 않으며, 다시 허용하면 다시 보입니다. 계속할까요?`)) return;
    const key = `${source}:${viewer}`;
    setBusyKey(key); setError(""); setNotice("");
    const { error: rpcError } = await createClient().rpc("admin_set_archive_affiliation_access", {
      p_source_affiliation: source, p_viewer_affiliation: viewer, p_can_view: checked,
    });
    setBusyKey("");
    if (rpcError) { setError(rpcError.message.includes("function") ? "DB 설정이 아직 적용되지 않았습니다. archive_visibility_and_import.sql을 먼저 실행해주세요." : rpcError.message); return; }
    setSettings(current => current.map(setting => setting.source_affiliation === source && setting.viewer_affiliation === viewer ? { ...setting, can_view: checked } : setting));
    setNotice("열람 권한을 저장했습니다."); router.refresh();
  }

  return <section className="admin-management-section archive-visibility-section">
    <h3>반별 강의평·족보 열람 권한</h3>
    <p className="archive-visibility-warning">권한 변경은 해당 반의 기존 및 이후 자료에 적용됩니다. 자료를 삭제하지 않으며, 다시 허용하면 열람할 수 있습니다.</p>
    <div className="archive-visibility-grid">
      {SOURCES.map(source => <div className="archive-visibility-row" key={source}>
        <strong>{AFFILIATIONS[source]} 강의평·족보 열람 권한</strong><span>열람 가능 반</span>
        {VIEWERS.map(viewer => {
          const setting = settings.find(item => item.source_affiliation === source && item.viewer_affiliation === viewer);
          const key = `${source}:${viewer}`;
          return <label className="archive-visibility-check" key={viewer}>
            <input type="checkbox" checked={setting?.can_view ?? true} disabled={busyKey === key || !setting} onChange={event => void change(source, viewer, event.target.checked)} />
            {AFFILIATIONS[viewer]}{busyKey === key && <small>저장 중</small>}
          </label>;
        })}
      </div>)}
    </div>
    {error && <p className="archive-import-error" role="alert">{error}</p>}
    {notice && <p className="archive-import-notice" role="status">{notice}</p>}
  </section>;
}

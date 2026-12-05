"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { COURSE_TYPES } from "@/lib/courseTypes";

export default function CourseRequestForm() {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [professor, setProfessor] = useState("");
  const [courseType, setCourseType] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      const supabase = createClient();
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) throw new Error("강의 추가 요청은 로그인한 회원만 할 수 있어요.");
      const { data: profile, error: profileError } = await supabase.from("profiles").select("status").eq("id", auth.user.id).maybeSingle();
      if (profileError) throw profileError;
      if (profile?.status !== "approved") throw new Error("승인된 회원만 강의 추가를 요청할 수 있어요.");
      const { error: insertError } = await supabase.from("course_requests").insert({
        requester_id: auth.user.id,
        name: name.trim(),
        professor: professor.trim(),
        course_type: courseType || null,
        note: note.trim() || null,
      });
      if (insertError) {
        if (insertError.code === "23505") throw new Error("같은 강의 요청이 이미 검토 대기 중이에요.");
        throw insertError;
      }
      setSuccess(true);
      setName(""); setProfessor(""); setCourseType(""); setNote("");
    } catch (cause: any) {
      setError(cause?.message || "요청을 등록하지 못했어요.");
    } finally {
      setBusy(false);
    }
  }

  return <>
    <button type="button" className="btn btn-outline course-request-trigger" onClick={() => { setOpen(true); setError(""); setSuccess(false); }}>
      강의 추가 요청
    </button>
    {open && <div className="course-request-backdrop" onMouseDown={event => { if (event.target === event.currentTarget) setOpen(false); }}>
      <section className="course-request-dialog" role="dialog" aria-modal="true" aria-labelledby="course-request-title">
        <div className="course-request-dialog-heading">
          <div><p className="eyebrow">강의 목록에 없는 수업인가요?</p><h2 id="course-request-title">강의 추가 요청</h2></div>
          <button type="button" className="course-request-close" aria-label="닫기" onClick={() => setOpen(false)}>×</button>
        </div>
        {success ? <div className="course-request-success" role="status"><strong>요청을 접수했어요.</strong><p>관리자가 확인한 뒤 강의 목록에 반영됩니다.</p><button type="button" className="btn btn-primary" onClick={() => setOpen(false)}>확인</button></div> :
          <form className="course-request-form" onSubmit={submit}>
            <label>강의명<input className="input" value={name} onChange={event => setName(event.target.value)} required maxLength={120} /></label>
            <label>교수명<input className="input" value={professor} onChange={event => setProfessor(event.target.value)} required maxLength={100} /></label>
            <label>이수구분 <select className="input" value={courseType} onChange={event => setCourseType(event.target.value)}><option value="">선택 안 함</option>{COURSE_TYPES.map(type => <option key={type} value={type}>{type}</option>)}</select></label>
            <label>참고 사항 <textarea className="input" value={note} onChange={event => setNote(event.target.value)} rows={3} maxLength={500} placeholder="개설 학기 등 확인에 도움이 되는 내용" /></label>
            {error && <p className="course-request-error" role="alert">{error}{error.includes("로그인") && <> <Link href="/login">로그인</Link></>}</p>}
            <p className="course-request-help">요청은 승인된 회원 계정으로 접수되고, 관리자 검토 후 반영됩니다.</p>
            <div className="course-request-actions"><button type="button" className="btn btn-outline" onClick={() => setOpen(false)}>취소</button><button className="btn btn-primary" disabled={busy}>{busy ? "접수 중…" : "요청 보내기"}</button></div>
          </form>}
      </section>
    </div>}
  </>;
}

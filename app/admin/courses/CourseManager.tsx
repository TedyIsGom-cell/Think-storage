"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { COURSE_TYPES, isCourseType } from "@/lib/courseTypes";
import { parseSemesterLabels } from "@/lib/courses";

type Course = {
  id: string;
  name: string;
  professor: string;
  course_type: string | null;
  day_time: string | null;
  semester_offered: string[] | null;
};

export default function CourseManager({ courses }: { courses: Course[] }) {
  const router = useRouter();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Partial<Course>>({});
  const [semesterLabelsDraft, setSemesterLabelsDraft] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState("");

  function begin(course: Course) {
    setEditingId(course.id);
    setDraft({ ...course });
    setSemesterLabelsDraft((course.semester_offered ?? []).join(", "));
    setError("");
  }

  async function save(course: Course) {
    if (busyId) return;
    setBusyId(course.id); setError("");
    try {
      const name = draft.name?.trim();
      const professor = draft.professor?.trim();
      if (!name || !professor) throw new Error("강의명과 교수명을 입력해주세요.");
      const { error } = await createClient().from("courses").update({
        name, professor, course_type: draft.course_type || null,
        day_time: draft.day_time?.trim() || null,
        semester_offered: parseSemesterLabels(semesterLabelsDraft),
      }).eq("id", course.id);
      if (error) throw error;
      setEditingId(null); setDraft({}); router.refresh();
    } catch (cause: any) {
      setError(cause?.code === "23505" ? "같은 강의명과 교수 조합이 이미 등록되어 있어요." : cause?.message || "강의 정보를 저장하지 못했어요.");
    } finally { setBusyId(null); }
  }

  async function remove(course: Course) {
    if (busyId || !window.confirm(`“${course.name} / ${course.professor}” 강의를 삭제할까요?\n연결된 강의평과 족보도 함께 삭제되며 복구할 수 없습니다.`)) return;
    setBusyId(course.id); setError("");
    try {
      const { error } = await createClient().from("courses").delete().eq("id", course.id);
      if (error) throw error;
      router.refresh();
    } catch (cause: any) {
      setError(cause?.message || "강의를 삭제하지 못했어요.");
    } finally { setBusyId(null); }
  }

  function change<K extends keyof Course>(key: K, value: Course[K]) {
    setDraft(previous => ({ ...previous, [key]: value }));
  }

  return <section className="course-manager">
    <div className="course-manager-heading"><div><h2>등록된 강의</h2><p>{courses.length}개 강의 · 정보를 수정하거나 삭제할 수 있습니다.</p></div></div>
    {error && <p role="alert" className="text-sm text-red-600 mb-3">{error}</p>}
    {!courses.length ? <p className="text-sm text-gray-500">등록된 강의가 없습니다.</p> : <div className="course-manager-list">
      {courses.map(course => editingId === course.id ? <form key={course.id} className="card course-manager-row course-manager-edit" onSubmit={event => { event.preventDefault(); void save(course); }}>
        <div className="course-manager-edit-grid">
          <label>강의명<input className="input" value={draft.name ?? ""} onChange={event => change("name", event.target.value)} required /></label>
          <label>교수<input className="input" value={draft.professor ?? ""} onChange={event => change("professor", event.target.value)} required /></label>
          <label>이수구분<select className="input" value={draft.course_type ?? ""} onChange={event => change("course_type", event.target.value || null)}><option value="">미지정</option>{draft.course_type && !isCourseType(draft.course_type) && <option value={draft.course_type}>기존 분류: {draft.course_type}</option>}{COURSE_TYPES.map(type => <option key={type} value={type}>{type}</option>)}</select></label>
          <label>이번 학기 강의 시간<input className="input" value={draft.day_time ?? ""} onChange={event => change("day_time", event.target.value)} placeholder="화 09:00-11:50" /></label>
          <label>개설 학기 라벨<input className="input" value={semesterLabelsDraft} onChange={event => setSemesterLabelsDraft(event.target.value)} placeholder="26-1, 26-2" /><small>여러 학기는 쉼표로 구분해 입력하세요.</small></label>
        </div>
        <div className="course-manager-actions"><button type="button" className="btn btn-outline" disabled={busyId === course.id} onClick={() => { setEditingId(null); setDraft({}); }}>취소</button><button className="btn btn-primary" disabled={busyId === course.id}>{busyId === course.id ? "저장 중…" : "저장"}</button></div>
      </form> : <article key={course.id} className="card course-manager-row">
        <Link href={`/course/${course.id}`} className="course-manager-info"><span className="badge">{course.course_type || "미지정"}</span><strong>{course.name}</strong><span>{course.professor}</span>{(course.day_time || course.semester_offered?.length) && <small>{[course.semester_offered?.join(", "), course.day_time].filter(Boolean).join(" · ")}</small>}</Link>
        <div className="course-manager-actions"><button type="button" className="btn btn-outline" disabled={!!busyId} onClick={() => begin(course)}>수정</button><button type="button" className="btn btn-danger-outline" disabled={!!busyId} onClick={() => void remove(course)}>{busyId === course.id ? "처리 중…" : "삭제"}</button></div>
      </article>)}
    </div>}
  </section>;
}

"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { adminAddCourse, parseSemesterLabels } from "@/lib/courses";
import { COURSE_TYPES } from "@/lib/courseTypes";

export default function AddCourseForm() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [professor, setProfessor] = useState("");
  const [courseType, setCourseType] = useState<string>(COURSE_TYPES[0]);
  const [dayTime, setDayTime] = useState("");
  const [semesterOffered, setSemesterOffered] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      await adminAddCourse(name, professor, courseType, dayTime, parseSemesterLabels(semesterOffered));
      setName("");
      setProfessor("");
      setDayTime("");
      setSemesterOffered("");
      router.refresh();
    } catch (e: any) {
      setError(e.message ?? "등록에 실패했어요.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-3">
      <div>
        <label className="text-sm font-medium block mb-1">이수구분</label>
        <select
          className="input"
          value={courseType}
          onChange={(e) => setCourseType(e.target.value)}
        >
          {COURSE_TYPES.map((t) => (
            <option key={t} value={t}>
              {t}
            </option>
          ))}
        </select>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="text-sm font-medium block mb-1">강의명</label>
          <input
            className="input"
            value={name}
            onChange={(e) => setName(e.target.value)}
            required
          />
        </div>
        <div>
          <label className="text-sm font-medium block mb-1">교수</label>
          <input
            className="input"
            value={professor}
            onChange={(e) => setProfessor(e.target.value)}
            required
          />
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <label className="text-sm font-medium">이번 학기 강의 시간 <input className="input mt-1" value={dayTime} onChange={e => setDayTime(e.target.value)} placeholder="화 09:00-11:50" /></label>
        <label className="text-sm font-medium">개설 학기 라벨<input className="input mt-1" value={semesterOffered} onChange={e => setSemesterOffered(e.target.value)} placeholder="26-1, 26-2" /><span className="mt-1 block text-xs text-gray-500">여러 학기는 쉼표로 구분해 입력하세요.</span></label>
      </div>
      {error && <p className="text-sm text-red-600">{error}</p>}
      <button className="btn btn-primary self-start" disabled={loading}>
        {loading ? "등록 중..." : "강의 추가"}
      </button>
    </form>
  );
}

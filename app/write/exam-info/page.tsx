"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { useRouter, useSearchParams } from "next/navigation";
import CourseSearchSelect from "@/app/write/CourseSearchSelect";
import type { CourseHit } from "@/lib/courses";

const EXAM_TYPES = ["중간고사", "기말고사", "퀴즈", "기타"];

export default function WriteExamInfoPage() {
  const router = useRouter();
  const supabase = createClient();
  const searchParams = useSearchParams();

  const editId = searchParams.get("editId");
  const prefilledId = searchParams.get("courseId");

  const [course, setCourse] = useState<CourseHit | null>(
    prefilledId
      ? {
          id: prefilledId,
          name: searchParams.get("name") || "",
          professor: searchParams.get("professor") || "",
          course_type: null,
        }
      : null
  );

  const [semester, setSemester] = useState("");
  const [examType, setExamType] = useState(EXAM_TYPES[0]);
  const [content, setContent] = useState("");

  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingExisting, setLoadingExisting] = useState(!!editId);

  useEffect(() => {
    if (!editId) return;
    (async () => {
      const { data, error: fetchError } = await supabase
        .from("exam_infos")
        .select("*, courses(id, name, professor)")
        .eq("id", editId)
        .single();

      if (fetchError || !data) {
        setError("글을 불러오지 못했어요.");
        setLoadingExisting(false);
        return;
      }

      const c = data.courses as any;
      setCourse({ id: c.id, name: c.name, professor: c.professor, course_type: null });
      setSemester(data.semester || "");
      setExamType(data.exam_type || EXAM_TYPES[0]);
      setContent(data.content || "");
      setLoadingExisting(false);
    })();
  }, [editId]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    if (!course) {
      setError("강의를 검색해서 선택해주세요.");
      return;
    }
    if (!content.trim()) {
      setError("내용을 입력해주세요.");
      return;
    }

    setLoading(true);

    const { data: userData } = await supabase.auth.getUser();
    const user = userData?.user;
    if (!user) {
      setError("로그인이 필요합니다.");
      setLoading(false);
      return;
    }

    const payload = {
      course_id: course.id,
      semester: semester || null,
      exam_type: examType,
      content,
    };

const { data: writeData, error: writeError } = editId
  ? await supabase.from("exam_infos").update(payload).eq("id", editId).select("id").single()
  : await supabase
      .from("exam_infos")
      .insert({ ...payload, author_id: user.id })
      .select("id")
      .single();

    if (writeError) {
      setError(writeError.message);
      setLoading(false);
      return;
    }

    if (editId) fetch("/api/log-to-sheet", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    type: "exam_info",
    id: editId,
    action: "update",
  }),
}).catch(() => {});


    router.push(`/course/${course.id}#exam-info`);
    router.refresh();
  }

  if (loadingExisting) {
    return <p className="text-sm text-gray-500 text-center">불러오는 중...</p>;
  }

  return (
    <div className="card max-w-lg mx-auto">
      <h1 className="text-lg font-bold mb-5">
        {editId ? "시험정보(족보) 수정" : "시험정보(족보) 작성"}
      </h1>
      <form onSubmit={handleSubmit} className="flex flex-col gap-4">
        {!course ? (
          <CourseSearchSelect onSelect={setCourse} />
        ) : (
          <div className="flex items-center justify-between bg-gray-50 rounded-xl px-3 py-2">
            <p className="text-sm">
              <span className="font-medium">{course.name}</span>{" "}
              <span className="text-gray-400">/ {course.professor}</span>
            </p>
            {!prefilledId && !editId && (
              <button
                type="button"
                onClick={() => setCourse(null)}
                className="text-xs text-brand-600 font-medium"
              >
                변경
              </button>
            )}
          </div>
        )}

        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="text-sm font-medium block mb-1">
              개설학기 (예: 26-1)
            </label>
            <input
              className="input"
              value={semester}
              onChange={(e) => setSemester(e.target.value)}
            />
          </div>
          <div>
            <label className="text-sm font-medium block mb-1">시험 구분</label>
            <select
              className="input"
              value={examType}
              onChange={(e) => setExamType(e.target.value)}
            >
              {EXAM_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className="text-sm font-medium block mb-1">문제 내용</label>
          <textarea
            className="input min-h-[240px]"
            value={content}
            onChange={(e) => setContent(e.target.value)}
            required
          />
        </div>

        {error && <p className="text-sm text-red-600">{error}</p>}
        <button className="btn btn-primary" disabled={loading}>
          {loading ? "저장 중..." : editId ? "수정 완료" : "등록하기"}
        </button>
      </form>
    </div>
  );
}

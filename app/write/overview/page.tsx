"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { useRouter, useSearchParams } from "next/navigation";
import CourseSearchSelect from "@/app/write/CourseSearchSelect";
import type { CourseHit } from "@/lib/courses";

const RATING_FIELDS = [
  { key: "total", label: "총점" },
  { key: "load", label: "학습량 (많을수록)" },
  { key: "difficulty", label: "난이도 (어려울수록)" },
  { key: "lecture", label: "강의력 (좋을수록)" },
  { key: "satisfaction", label: "성취감/만족도 (높을수록)" },
] as const;

const emptyRatings = { total: 0, load: 0, difficulty: 0, lecture: 0, satisfaction: 0 };

function RatingInput({
  value,
  onChange,
}: {
  value: number;
  onChange: (v: number) => void;
}) {
  return (
    <div className="flex gap-1">
      {[1, 2, 3, 4, 5].map((n) => (
        <button
          type="button"
          key={n}
          onClick={() => onChange(n)}
          className={`text-2xl leading-none ${
            n <= value ? "text-amber-500" : "text-gray-300"
          }`}
          aria-label={`${n}점`}
        >
          ★
        </button>
      ))}
    </div>
  );
}

export default function WriteOverviewPage() {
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
  const [ratings, setRatings] = useState<Record<string, number>>(emptyRatings);
  const [extraComment, setExtraComment] = useState("");

  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [loadingExisting, setLoadingExisting] = useState(!!editId);
  const [existingLink, setExistingLink] = useState<string | null>(null);

  // 수정 모드: 기존 글 불러와서 채워넣기
  useEffect(() => {
    if (!editId) return;
    (async () => {
      const { data, error: fetchError } = await supabase
        .from("overviews")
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
      setRatings({
        total: data.rating_total || 0,
        load: data.rating_load || 0,
        difficulty: data.rating_difficulty || 0,
        lecture: data.rating_lecture || 0,
        satisfaction: data.rating_satisfaction || 0,
      });
      setExtraComment(data.extra_comment || "");
      setLoadingExisting(false);
    })();
  }, [editId]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setExistingLink(null);

    if (!course) {
      setError("강의를 검색해서 선택해주세요.");
      return;
    }
    if (!ratings.total) {
      setError("총점을 선택해주세요.");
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
      author_id: user.id,
      semester: semester || null,
      rating_total: ratings.total || null,
      rating_load: ratings.load || null,
      rating_difficulty: ratings.difficulty || null,
      rating_lecture: ratings.lecture || null,
      rating_satisfaction: ratings.satisfaction || null,
      extra_comment: extraComment || null,
    };

    const { data: writeData, error: writeError } = editId
  ? await supabase.from("overviews").update(payload).eq("id", editId).select("id").single()
  : await supabase.from("overviews").insert(payload).select("id").single();

    if (writeError) {
      if (writeError.code === "23505") {
        // 이미 이 강의에 대해 작성한 글이 있음 -> 찾아서 수정 링크 제공
        const { data: existing } = await supabase
          .from("overviews")
          .select("id")
          .eq("course_id", course.id)
          .eq("author_id", user.id)
          .maybeSingle();
        setError("이 강의에는 이미 작성하신 개요·강의평이 있어요.");
        if (existing) setExistingLink(`/write/overview?editId=${existing.id}`);
      } else {
        setError(writeError.message);
      }
      setLoading(false);
      return;
    }

    if (editId) fetch("/api/log-to-sheet", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({
    type: "overview",
    id: editId,
    action: "update",
  }),
}).catch(() => {});

    router.push(`/course/${course.id}#course-reviews`);
    router.refresh();
  }

  if (loadingExisting) {
    return <p className="text-sm text-gray-500 text-center">불러오는 중...</p>;
  }

  return (
    <div className="card max-w-lg mx-auto">
      <h1 className="text-lg font-bold mb-1">
        {editId ? "개요 · 강의평 수정" : "개요 · 강의평 작성"}
      </h1>
      <p className="text-sm text-gray-500 mb-5">
        여기서 쓰는 글 하나가 "개요"(전체 내용)와 "강의평"(별점+한줄평, 익명)
        두 화면에 함께 쓰여요. 강의당 한 사람이 한 번만 쓸 수 있고, 나중에
        언제든 수정할 수 있어요.
      </p>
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
          <p className="text-sm font-semibold mb-2">총평</p>
          <div className="flex flex-col gap-3 border border-[#eee] rounded-xl p-4">
            {RATING_FIELDS.map(({ key, label }) => (
              <div key={key} className="flex items-center justify-between">
                <span className="text-sm">{label}</span>
                <RatingInput
                  value={ratings[key]}
                  onChange={(v) =>
                    setRatings((prev) => ({ ...prev, [key]: v }))
                  }
                />
              </div>
            ))}
          </div>
        </div>

        <div>
          <label className="text-sm font-semibold block mb-1">강의평</label>
          <p className="text-xs text-gray-400 mb-1">
            가이드: 총점 · 학습량(로드/평가방식) · 난이도 · 강의력 · 성취감·만족도에
            대한 생각을 자유롭게 적어주세요. "강의평" 탭에는 이 내용이 한줄평으로
            요약되어 보여져요.
          </p>
          <textarea
            className="input min-h-[180px]"
            value={extraComment}
            onChange={(e) => setExtraComment(e.target.value)}
            placeholder="예) 총점: ... / 학습량: ... / 난이도: ... / 강의력: ... / 성취감·만족도: ..."
          />
        </div>

        {error && (
          <p className="text-sm text-red-600">
            {error}{" "}
            {existingLink && (
              <a href={existingLink} className="underline font-medium">
                수정하러 가기
              </a>
            )}
          </p>
        )}
        <button className="btn btn-primary" disabled={loading}>
          {loading ? "저장 중..." : editId ? "수정 완료" : "등록하기"}
        </button>
      </form>
    </div>
  );
}

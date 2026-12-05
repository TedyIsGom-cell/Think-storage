import { createClient } from "@/lib/supabase/server";
import { notFound } from "next/navigation";
import Link from "next/link";
import ReportButton from "@/app/course/[id]/ReportButton";
import LikeButton from "@/app/course/[id]/LikeButton";
import DeleteButton from "@/app/course/[id]/DeleteButton";
import { cohortLabel } from "@/lib/courses";
import { AFFILIATIONS, isAffiliation } from "@/lib/access";

function authorAffiliationLabel(value: unknown) {
  return isAffiliation(value) ? AFFILIATIONS[value] : "소속 미분류";
}

const RATING_ROWS = [
  { key: "rating_total", label: "총점", suffix: "" },
  { key: "rating_load", label: "학습량", suffix: "(많을수록)" },
  { key: "rating_difficulty", label: "난이도", suffix: "(어려울수록)" },
  { key: "rating_lecture", label: "강의력", suffix: "(좋을수록)" },
  { key: "rating_satisfaction", label: "성취감/만족도", suffix: "(높을수록)" },
];

function stars(n: number | null) {
  return n ? "★".repeat(n) : "-";
}

export default async function OverviewDetailPage({
  params,
}: {
  params: { id: string };
}) {
  const supabase = createClient();
  const { data: r } = await supabase
    .from("overviews")
    .select("*, profiles!author_id(student_id), courses(id, name, professor, course_type)")
    .eq("id", params.id)
    .single();

  if (!r) return notFound();

  const { data: userData } = await supabase.auth.getUser();
  const myId = userData?.user?.id;
  let isAdmin = false;
  if (myId) {
    const { data: myProfile } = await supabase
      .from("profiles")
      .select("is_admin")
      .eq("id", myId)
      .maybeSingle();
    isAdmin = !!myProfile?.is_admin;
  }
  let iLiked = false;
  if (myId) {
    const { data: myLike } = await supabase
      .from("overview_likes")
      .select("overview_id")
      .eq("overview_id", r.id)
      .eq("user_id", myId)
      .maybeSingle();
    iLiked = !!myLike;
  }

  const course = r.courses as any;

  return (
    <div className="card max-w-2xl mx-auto">
      <Link
        href={`/course/${course.id}?tab=강의평`}
        className="text-sm text-gray-400 hover:underline"
      >
        ← {course.name} 강의평 목록
      </Link>

      <div className="flex items-center gap-2 mt-3 mb-1 flex-wrap justify-between">
        <div className="flex items-center gap-2">
          {course.course_type && (
            <span className="badge bg-gray-100 text-gray-600">
              {course.course_type}
            </span>
          )}
        </div>
        {(isAdmin || (myId && r.author_id === myId)) && (
          <div className="flex gap-2">
            <Link
              href={`/write/overview?editId=${r.id}`}
              className="btn btn-outline !px-3 !py-1.5 text-xs"
            >
              수정하기
            </Link>
            <DeleteButton
              table="overviews"
              id={r.id}
              redirectTo={`/course/${course.id}?tab=강의평`}
            />
          </div>
        )}
      </div>

      <h1 className="text-xl font-bold">{course.name}</h1>

      <div className="text-sm text-gray-600 mt-2 grid grid-cols-2 gap-y-1 max-w-xs">
        <span className="text-gray-400">개설학기</span>
        <span>{r.semester || "-"}</span>
        <span className="text-gray-400">교수</span>
        <span>{course.professor}</span>
      </div>

      <hr className="my-5 border-[#eee]" />

      <h2 className="font-bold mb-2">총평</h2>
      <div className="text-sm mb-4">
        {RATING_ROWS.map((row) => (
          <p key={row.key}>
            {row.label}:{" "}
            <span className="text-amber-500">{stars((r as any)[row.key])}</span>{" "}
            <span className="text-gray-400">{row.suffix}</span>
          </p>
        ))}
      </div>

      {(r.extra_comment || r.reason_total) && (
        <>
          <p className="text-sm font-semibold mb-2">강의평</p>
          <p className="text-sm whitespace-pre-line leading-relaxed">
            {r.extra_comment || r.reason_total}
          </p>
        </>
      )}

      <div className="text-xs text-gray-400 mt-6 flex items-center justify-between">
        <span>
          작성자: {cohortLabel(r.profiles?.student_id, r.cohort_override)} · {authorAffiliationLabel(r.author_affiliation)} ·{" "}
          {new Date(r.created_at).toLocaleDateString("ko-KR")}
        </span>
        <div className="flex gap-2">
          <LikeButton
            overviewId={r.id}
            initialCount={r.likes_count ?? 0}
            initiallyLiked={iLiked}
          />
          <ReportButton targetType="overview" targetId={r.id} />
        </div>
      </div>
    </div>
  );
}

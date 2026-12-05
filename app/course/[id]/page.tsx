import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import LikeButton from "./LikeButton";
import ReportButton from "./ReportButton";
import DeleteButton from "./DeleteButton";
import { cohortLabel } from "@/lib/courses";
import { AFFILIATIONS, isAffiliation } from "@/lib/access";

function authorAffiliationLabel(value: unknown) {
  return isAffiliation(value) ? AFFILIATIONS[value] : "소속 미분류";
}

export default async function CoursePage({ params }: { params: { id: string } }) {
  const supabase = createClient();
  const { data: course } = await supabase.from("courses").select("*").eq("id", params.id).single();
  if (!course) return notFound();
  const { data: stats } = await supabase.from("course_stats").select("avg_rating, overview_count, exam_info_count").eq("id", course.id).single();
  const { data: userData } = await supabase.auth.getUser();
  const myId = userData?.user?.id;
  let isAdmin = false;
  let myOverviewId: string | null = null;
  if (myId) {
    const { data: profile } = await supabase.from("profiles").select("is_admin").eq("id", myId).maybeSingle();
    isAdmin = !!profile?.is_admin;
    const { data: mine } = await supabase.from("overviews").select("id").eq("course_id", course.id).eq("author_id", myId).maybeSingle();
    myOverviewId = mine?.id ?? null;
  }
  const writeParams = `courseId=${course.id}&name=${encodeURIComponent(course.name)}&professor=${encodeURIComponent(course.professor)}`;
  const reviewHref = myOverviewId ? `/write/overview?editId=${myOverviewId}` : `/write/overview?${writeParams}`;
  const examHref = `/write/exam-info?${writeParams}`;

  return (
    <div className="course-detail">
      <Link href="/" className="text-sm text-gray-400 hover:underline">← 강의 목록</Link>
      <header className="course-detail-heading">
        <div>
          {course.course_type && <span className="badge mb-1">{course.course_type}</span>}
          <h1 className="text-xl font-bold">{course.name} <span className="text-gray-400 font-normal text-base">/ {course.professor}</span></h1>
        </div>
        <div className="course-write-actions">
          <Link href={reviewHref} className="btn btn-primary">{myOverviewId ? "내 강의평 수정" : "강의평 작성"}</Link>
          <Link href={examHref} className="btn btn-outline">시험정보 작성</Link>
        </div>
      </header>
      <div className="course-overview-line">
        {stats?.avg_rating ? <strong className="text-amber-500">★ {stats.avg_rating}</strong> : <span>평점 없음</span>}
        <span>강의평 {stats?.overview_count ?? 0}개 · 시험정보 {stats?.exam_info_count ?? 0}개</span>
      </div>
      <section id="course-reviews" className="course-unified-section" aria-label="강의평">
        <ReviewSection courseId={course.id} myId={myId} isAdmin={isAdmin} />
      </section>
      <section id="exam-info" className="course-unified-section" aria-labelledby="exam-info-title">
        <div className="course-section-title"><h2 id="exam-info-title">시험정보·족보</h2><span>중간 · 기말 · 퀴즈</span></div>
        <ExamInfoSection courseId={course.id} myId={myId} isAdmin={isAdmin} />
      </section>
    </div>
  );
}

const RATING_STAT_FIELDS = [
  { key: "rating_total", label: "총점", note: "" },
  { key: "rating_load", label: "학습량", note: "(많을수록)" },
  { key: "rating_difficulty", label: "난이도", note: "(어려울수록)" },
  { key: "rating_lecture", label: "강의력", note: "(좋을수록)" },
  { key: "rating_satisfaction", label: "성취감/만족도", note: "(높을수록)" },
] as const;

function average(list: any[], key: string): number | null {
  const values = list
    .map((o) => o[key])
    .filter((v): v is number => typeof v === "number");
  if (!values.length) return null;
  return Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 10) / 10;
}

function OverviewStats({ overviews }: { overviews: any[] }) {
  const distribution = [5, 4, 3, 2, 1].map(
    (n) => overviews.filter((o) => o.rating_total === n).length
  );
  const maxCount = Math.max(1, ...distribution);

  return (
    <div>
      <h2 className="font-bold mb-2">개요</h2>
      <div className="card mb-6">
        <div className="grid grid-cols-2 gap-6">
          <div>
            <p className="text-xs font-bold text-gray-500 mb-2">평균 별점</p>
            <div className="flex flex-col gap-1.5">
              {RATING_STAT_FIELDS.map(({ key, label, note }) => {
                const avg = average(overviews, key);
                return (
                  <div
                    key={key}
                    className="flex items-center justify-between text-sm"
                  >
                    <span className="text-gray-600">
                      {label}{" "}
                      {note && (
                        <span className="text-gray-400 text-xs">{note}</span>
                      )}
                    </span>
                    <span className="text-amber-500 font-semibold">
                      {avg ? `★ ${avg}` : "-"}
                    </span>
                  </div>
                );
              })}
            </div>
          </div>
          <div>
            <p className="text-xs font-bold text-gray-500 mb-2">
              총점 별점 분포
            </p>
            <div className="flex flex-col gap-1.5">
              {[5, 4, 3, 2, 1].map((n, i) => (
                <div key={n} className="flex items-center gap-2 text-xs">
                  <span className="w-6 text-gray-500">{n}★</span>
                  <div className="flex-1 h-2 bg-gray-100 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-amber-400 rounded-full"
                      style={{
                        width: `${(distribution[i] / maxCount) * 100}%`,
                      }}
                    />
                  </div>
                  <span className="w-6 text-gray-400 text-right">
                    {distribution[i]}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

async function ReviewSection({
  courseId,
  myId,
  isAdmin,
}: {
  courseId: string;
  myId?: string;
  isAdmin: boolean;
}) {
  const supabase = createClient();
  const { data: overviews, error } = await supabase
    .from("overviews")
    .select(
      "id, semester, rating_total, rating_load, rating_difficulty, rating_lecture, rating_satisfaction, reason_total, extra_comment, likes_count, created_at, cohort_override, author_id, author_affiliation, profiles!author_id(student_id)"
    )
    .eq("course_id", courseId)
    .order("created_at", { ascending: false });

  if (error) {
    return (
      <p className="text-sm text-red-600">
        강의평을 불러오지 못했어요: {error.message}
      </p>
    );
  }

  let likedIds = new Set<string>();
  if (myId && overviews?.length) {
    const { data: myLikes } = await supabase
      .from("overview_likes")
      .select("overview_id")
      .eq("user_id", myId)
      .in(
        "overview_id",
        overviews.map((o: any) => o.id)
      );
    likedIds = new Set((myLikes ?? []).map((l: any) => l.overview_id));
  }

  return (
    <div>
      {overviews && overviews.length > 0 && (
        <OverviewStats overviews={overviews} />
      )}

      <h2 className="font-bold mb-2">강의평</h2>
      {!overviews?.length ? (
        <p className="text-sm text-gray-500">등록된 강의평이 없어요.</p>
      ) : (
        <div className="flex flex-col">
          {overviews.map((o: any, i: number) => {
            const comment = o.extra_comment || o.reason_total || "";
            const rating = o.rating_total || 0;
            return (
              <div
                key={o.id}
                className={`py-4 ${i !== 0 ? "border-t border-[#eee]" : ""}`}
              >
                <div className="flex items-center justify-between">
                  <span className="text-amber-500">
                    {"★".repeat(rating)}
                    <span className="text-gray-300">
                      {"★".repeat(5 - rating)}
                    </span>
                  </span>
                  <div className="flex gap-2">
                    {(isAdmin || (myId && o.author_id === myId)) && (
                      <>
                        <Link
                          href={`/write/overview?editId=${o.id}`}
                          className="btn btn-outline !px-3 !py-1.5 text-xs"
                        >
                          수정
                        </Link>
                        <DeleteButton table="overviews" id={o.id} />
                      </>
                    )}
                    <LikeButton
                      overviewId={o.id}
                      initialCount={o.likes_count}
                      initiallyLiked={likedIds.has(o.id)}
                    />
                    <ReportButton targetType="overview" targetId={o.id} />
                  </div>
                </div>
                <p className="text-xs text-gray-400 mt-2">
                  {o.semester ? `${o.semester} · ` : ""}
                  {cohortLabel(o.profiles?.student_id, o.cohort_override)} · {authorAffiliationLabel(o.author_affiliation)}
                </p>
                <p className="text-sm mt-1 whitespace-pre-line">{comment}</p>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

async function ExamInfoSection({
  courseId,
  myId,
  isAdmin,
}: {
  courseId: string;
  myId?: string;
  isAdmin: boolean;
}) {
  const supabase = createClient();
  const { data: examInfos, error } = await supabase
    .from("exam_infos")
    .select(
      "id, semester, exam_type, content, created_at, cohort_override, author_id, author_affiliation, profiles!author_id(student_id)"
    )
    .eq("course_id", courseId)
    .order("created_at", { ascending: false });

  if (error) {
    return (
      <p className="text-sm text-red-600">
        시험정보를 불러오지 못했어요: {error.message}
      </p>
    );
  }

  if (!examInfos?.length) {
    return <p className="text-sm text-gray-500">등록된 시험정보가 없어요.</p>;
  }

  return (
    <div className="flex flex-col gap-3">
      {examInfos.map((e: any) => (
        <div key={e.id} className="card">
          <div className="flex items-center gap-2 mb-2">
            <span className="badge bg-brand-50 text-brand-700">
              {e.exam_type || "시험정보"}
            </span>
            <span className="text-xs text-gray-400">
              {e.semester || "학기 미기재"}
            </span>
          </div>
          <p className="text-sm whitespace-pre-line leading-relaxed">
            {e.content}
          </p>
          <div className="text-xs text-gray-400 mt-3 flex items-center justify-between">
            <span>
              {cohortLabel(e.profiles?.student_id, e.cohort_override)} · {authorAffiliationLabel(e.author_affiliation)} ·{" "}
              {new Date(e.created_at).toLocaleDateString("ko-KR")}
            </span>
            <div className="flex gap-2">
              {(isAdmin || (myId && e.author_id === myId)) && (
                <>
                  <Link
                    href={`/write/exam-info?editId=${e.id}`}
                    className="btn btn-outline !px-3 !py-1.5 text-xs"
                  >
                    수정
                  </Link>
                  <DeleteButton table="exam_infos" id={e.id} />
                </>
              )}
              <ReportButton targetType="exam_info" targetId={e.id} />
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}

import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { AFFILIATIONS, isAffiliation } from "@/lib/access";

type RecentItem = {
  id: string;
  course_id: string;
  semester: string | null;
  created_at: string;
  kind: "review" | "exam";
  label: string;
  course_name: string;
  professor: string;
  excerpt: string;
  rating: number | null;
  author_affiliation: string | null;
};

function courseFields(value: any) {
  const course = Array.isArray(value) ? value[0] : value;
  return { course_name: course?.name || "강의", professor: course?.professor || "" };
}

function dateLabel(value: string) {
  return new Intl.DateTimeFormat("ko-KR", { month: "numeric", day: "numeric", timeZone: "Asia/Seoul" }).format(new Date(value));
}

export default async function RecentArchive() {
  const supabase = createClient();
  const [reviewsResult, examsResult] = await Promise.all([
    supabase.from("overviews")
      .select("id, course_id, semester, extra_comment, reason_total, rating_total, author_affiliation, created_at, courses(name, professor)")
      .order("created_at", { ascending: false }).order("id", { ascending: false }).limit(3),
    supabase.from("exam_infos")
      .select("id, course_id, semester, exam_type, content, author_affiliation, created_at, courses(name, professor)")
      .order("created_at", { ascending: false }).order("id", { ascending: false }).limit(3),
  ]);

  const reviews: RecentItem[] = (reviewsResult.data ?? []).map((row: any) => ({
    id: row.id,
    course_id: row.course_id,
    semester: row.semester,
    created_at: row.created_at,
    kind: "review",
    label: "강의평",
    ...courseFields(row.courses),
    excerpt: row.extra_comment?.trim() || row.reason_total?.trim() || "등록된 강의평",
    rating: row.rating_total,
    author_affiliation: row.author_affiliation,
  }));
  const exams: RecentItem[] = (examsResult.data ?? []).map((row: any) => ({
    id: row.id,
    course_id: row.course_id,
    semester: row.semester,
    created_at: row.created_at,
    kind: "exam",
    label: row.exam_type?.trim() || "족보",
    ...courseFields(row.courses),
    excerpt: row.content?.trim() || "등록된 시험정보",
    rating: null,
    author_affiliation: row.author_affiliation,
  }));
  const items = [...reviews, ...exams]
    .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at) || b.id.localeCompare(a.id))
    .slice(0, 3);
  const failed = reviewsResult.error && examsResult.error;

  return <section className="recent-archive-panel">
    <div className="recent-archive-heading">
      <div><p className="eyebrow">새로 올라온 자료</p><h2>최근 기록</h2></div>
      <span>최근 3개</span>
    </div>
    {failed ? <p className="recent-archive-empty" role="alert">최근 자료를 불러오지 못했어요.</p> : !items.length ? <p className="recent-archive-empty">아직 등록된 자료가 없어요.</p> :
      <ul className="recent-archive-list">
        {items.map(item => <li key={`${item.kind}-${item.id}`}>
          <Link href={`/course/${item.course_id}#${item.kind === "review" ? "course-reviews" : "exam-info"}`} className="recent-archive-item">
            <div className="recent-archive-meta"><span className={item.kind === "review" ? "recent-tag review-tag" : "recent-tag exam-tag"}>{item.label}</span><time dateTime={item.created_at}>{dateLabel(item.created_at)}</time></div>
            <strong>{item.course_name}</strong>
            {item.professor && <span className="recent-archive-professor">{item.professor}</span>}
            <span className="recent-archive-affiliation">{isAffiliation(item.author_affiliation) ? AFFILIATIONS[item.author_affiliation] : "소속 미분류"}</span>
            <span className="recent-archive-excerpt">{item.kind === "review" && item.rating ? `★ ${item.rating} · ` : ""}{item.excerpt}</span>
          </Link>
        </li>)}
      </ul>}
  </section>;
}

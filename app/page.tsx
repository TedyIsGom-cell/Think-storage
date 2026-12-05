import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { CURRENT_SEMESTER, SCHEDULE_GROUP_ORDER } from "@/lib/semesterConfig";
import HomeSearchBox from "./HomeSearchBox";
import CommunityBoard from "./community/CommunityBoard";
import RecentArchive from "./RecentArchive";
import CourseRequestForm from "./CourseRequestForm";

async function ScheduleBanner() {
  const supabase = createClient();
  const { data: courses } = await supabase.from("course_stats")
    .select("id, name, professor, course_type, day_time, overview_count, exam_info_count")
    .contains("semester_offered", [CURRENT_SEMESTER]).order("name", { ascending: true });
  if (!courses?.length) return null;
  const groups = new Map<string, any[]>();
  for (const c of courses) {
    const key = c.course_type || "기타";
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(c);
  }
  const keys = [...SCHEDULE_GROUP_ORDER.filter(k => groups.has(k)), ...Array.from(groups.keys()).filter(k => !SCHEDULE_GROUP_ORDER.includes(k))];
  return (
    <aside className="schedule-panel">
      <p className="eyebrow">이번 학기</p>
      <h2>{CURRENT_SEMESTER}<br />정외 개설강의</h2>
      <div className="schedule-groups">
        {keys.map(key => (
          <details key={key} open className="schedule-group">
            <summary>{key}<span>{groups.get(key)!.length}</span></summary>
            <ul>{groups.get(key)!.map(c => (
              <li key={c.id}><Link href={`/course/${c.id}`}><strong>{c.name}</strong><span>{c.professor}{c.day_time ? ` · ${c.day_time}` : ""}</span></Link></li>
            ))}</ul>
          </details>
        ))}
      </div>
    </aside>
  );
}

export default async function HomePage({ searchParams }: { searchParams: { q?: string } }) {
  const supabase = createClient();
  const { count: overviewCount } = await supabase.from("overviews").select("*", { count: "exact", head: true });
  const { count: examInfoCount } = await supabase.from("exam_infos").select("*", { count: "exact", head: true });
  const q = searchParams.q?.trim() ?? "";
  let query = supabase.from("course_stats").select("*").order("name", { ascending: true }).limit(100);
  if (q) query = query.or(`name.ilike.%${q}%,professor.ilike.%${q}%`);
  const { data: courses, error } = await query;

  return (
    <div className="archive-home home-with-community">
      <div className="home-main-column">
        <div className="archive-top">
          <section className="archive-intro" aria-labelledby="archive-title">
            <div><p className="eyebrow">일치단결반 · 나침반이 함께 쓰는</p><h1 id="archive-title">강의평·족보 아카이브</h1></div>
            <div className="archive-counts" aria-label="등록된 자료 수">
              <div><span>강의평</span><strong>{overviewCount ?? 0}<small>개</small></strong></div>
              <div><span>시험정보</span><strong>{examInfoCount ?? 0}<small>개</small></strong></div>
            </div>
          </section>
          <HomeSearchBox defaultValue={q} />
        </div>
        <div className="archive-grid">
          {!q && <ScheduleBanner />}
          <section className="course-results" aria-label="강의 목록">
            <div className="results-heading">
              <h2>{q ? `“${q}” 검색 결과` : "강의 둘러보기"}</h2>
              <div className="results-heading-actions">
                {!q && <CourseRequestForm />}
                <span>{courses?.length ?? 0}개 강의</span>
              </div>
            </div>
            {error && <p className="empty-state" role="alert">강의 목록을 불러오지 못했어요. 잠시 후 다시 시도해 주세요.</p>}
            {!error && !courses?.length && <p className="empty-state">{q ? "검색어와 일치하는 강의를 찾지 못했어요. 다른 검색어를 입력해 주세요." : "아직 등록된 강의가 없어요."}</p>}
            <div className="course-grid">
              {courses?.map((c: any) => (
                <Link key={c.id} href={`/course/${c.id}`} className="course-card">
                  <div className="course-card-top"><span className="badge">{c.course_type || "정외 강의"}</span><span className={c.avg_rating ? "course-rating" : "course-unrated"}>{c.avg_rating ? `★ ${c.avg_rating}` : "평점 없음"}</span></div>
                  <h3>{c.name}</h3><p className="course-professor">{c.professor}</p>
                  <div className="course-card-bottom"><span>강의평 <b>{c.overview_count ?? 0}</b><i>·</i>시험정보 <b>{c.exam_info_count ?? 0}</b></span><span className="course-arrow" aria-hidden="true">↗</span></div>
                </Link>
              ))}
            </div>
          </section>
        </div>
      </div>
      <div className="home-side-column">
        <aside className="community-sidebar" aria-label="자유게시판"><CommunityBoard /></aside>
        <aside className="recent-archive-sidebar" aria-label="최근 기록"><RecentArchive /></aside>
      </div>
    </div>
  );
}

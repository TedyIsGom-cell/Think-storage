import { createClient } from "@/lib/supabase/client";

/** 쉼표/줄바꿈으로 입력한 개설 학기를 중복 없는 라벨 목록으로 정리합니다. */
export function parseSemesterLabels(value: string): string[] {
  return [...new Set(value.split(/[,\n]/).map((label) => label.trim()).filter(Boolean))];
}

export type CourseHit = {
  id: string;
  name: string;
  professor: string;
  course_type: string | null;
};

/** 강의명 또는 교수명으로 기존 강의를 검색 (글쓰기 화면의 강의 선택용) */
export async function searchCourses(query: string): Promise<CourseHit[]> {
  const supabase = createClient();
  const q = query.trim();
  if (!q) return [];

  const { data, error } = await supabase
    .from("courses")
    .select("id, name, professor, course_type")
    .or(`name.ilike.%${q}%,professor.ilike.%${q}%`)
    .order("name", { ascending: true })
    .limit(15);

  if (error) throw error;
  return data ?? [];
}

/** 관리자: 강의 하나 등록 (이미 있으면 무시) */
export async function adminAddCourse(
  name: string,
  professor: string,
  courseType?: string,
  dayTime?: string,
  semesterOffered?: string[]
) {
  const supabase = createClient();
  const { error } = await supabase.from("courses").upsert(
    {
      name: name.trim(),
      professor: professor.trim(),
      course_type: courseType || null,
      day_time: dayTime?.trim() || null,
      semester_offered: semesterOffered ?? [],
    },
    { onConflict: "name,professor", ignoreDuplicates: true }
  );
  if (error) throw error;
}

/** 관리자: 여러 강의 한 번에 등록. 한 줄에 "이수구분,강의명,교수" 형식 */
export async function adminBulkAddCourses(text: string) {
  const supabase = createClient();
  const rows = text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const parts = line.split(",").map((p) => p.trim());
      const [courseType, name, professor] = parts;
      return { course_type: courseType || null, name, professor };
    })
    .filter((r) => r.name && r.professor);

  if (rows.length === 0) {
    throw new Error(
      '입력한 줄이 없어요. "이수구분,강의명,교수" 형식으로 한 줄에 하나씩 입력해주세요.'
    );
  }

  const { error } = await supabase
    .from("courses")
    .upsert(rows, { onConflict: "name,professor", ignoreDuplicates: true });

  if (error) throw error;
  return rows.length;
}

export function semesterLabel(semester: string | null): string {
  if (!semester) return "수강자";
  const match = semester.match(/^(\d{2})-(\d)$/);
  if (match) {
    return `${match[1]}년 ${match[2]}학기 수강자`;
  }
  return `${semester} 수강자`;
}

/** 저장된 입학 연도(예: "2026")에서 익명 표시용 "26학번"을 뽑아냅니다. */
function deriveCohortFromStudentId(studentId: string | null | undefined): string | null {
  if (!studentId) return null;
  const digits = studentId.match(/\d+/)?.[0];
  if (!digits) return null;
  if (digits.length >= 4) return digits.slice(2, 4); // "2021" -> "21"
  if (digits.length === 2) return digits;
  return null;
}

/** 개요/강의평/시험정보에서 작성자 대신 보여줄 익명 표시 ("25학번") */
export function cohortLabel(
  studentId: string | null | undefined,
  override?: string | null
): string {
  const year = override || deriveCohortFromStudentId(studentId);
  if (!year) return "학번 미기재";
  return `${year}학번`;
}

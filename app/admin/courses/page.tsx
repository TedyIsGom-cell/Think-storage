import { createClient } from "@/lib/supabase/server";
import Link from "next/link";
import AddCourseForm from "./AddCourseForm";
import BulkAddCourseForm from "./BulkAddCourseForm";
import CourseManager from "./CourseManager";

export default async function AdminCoursesPage() {
  const supabase = createClient();
  const { data: courses } = await supabase
    .from("courses")
    .select("id, name, professor, course_type, day_time, semester_offered, created_at")
    .order("created_at", { ascending: false })
    .limit(200);

  return (
    <div className="flex flex-col gap-8">
      <Link href="/account" className="text-sm text-gray-400 hover:underline">
        ← 내 소속/관리
      </Link>

      <div className="card">
        <h1 className="text-lg font-bold mb-3">강의 하나 추가</h1>
        <AddCourseForm />
      </div>

      <div className="card">
        <h1 className="text-lg font-bold mb-3">여러 강의 한번에 추가</h1>
        <BulkAddCourseForm />
      </div>

      <CourseManager courses={(courses ?? []) as any[]} />
    </div>
  );
}

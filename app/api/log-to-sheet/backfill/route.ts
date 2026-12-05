import { NextResponse } from "next/server";
import { adminRole, ACCESS_FIELDS } from "@/lib/access";
import { appendRowsToSheet, getSheetRecordIds } from "@/lib/googleSheets";
import { createAdminClient, createClient } from "@/lib/supabase/server";

export const runtime = "nodejs";

const PAGE_SIZE = 500;

function affiliationLabel(value: string | null | undefined) {
  if (value === "ilchi") return "일치단결반";
  if (value === "nachim") return "나침반";
  return "소속 미분류";
}

export async function POST() {
  const supabase = createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "로그인이 필요합니다." }, { status: 401 });
  const { data: profile } = await supabase.from("profiles").select(ACCESS_FIELDS).eq("id", auth.user.id).maybeSingle();
  // The sync reads every record across both affiliations through the service role and
  // writes them into one shared spreadsheet. Only the integrated admin may trigger it.
  if (adminRole(profile) !== "integrated") {
    return NextResponse.json({ error: "통합 관리자만 전체 자료를 동기화할 수 있습니다." }, { status: 403 });
  }

  try {
    const admin = createAdminClient();
    const overviewIds = await getSheetRecordIds("강의평");
    const examIds = await getSheetRecordIds("시험정보");
    const overviewRows: (string | number | null)[][] = [];
    const examRows: (string | number | null)[][] = [];

    for (let offset = 0; ; offset += PAGE_SIZE) {
      const { data, error } = await admin.from("overviews")
        .select("id, created_at, semester, rating_total, rating_load, rating_difficulty, rating_lecture, rating_satisfaction, extra_comment, reason_total, author_affiliation, courses(name, professor)")
        .order("created_at", { ascending: true }).range(offset, offset + PAGE_SIZE - 1);
      if (error) throw error;
      for (const row of data ?? []) {
        const course = row.courses as any;
        overviewRows.push([
          row.created_at ?? "", "등록", course?.name ?? "", course?.professor ?? "", row.semester ?? "",
          "", "", row.rating_total ?? "", row.rating_load ?? "",
          row.rating_difficulty ?? "", row.rating_lecture ?? "", row.rating_satisfaction ?? "",
          row.extra_comment || row.reason_total || "", row.id, affiliationLabel(row.author_affiliation),
        ]);
      }
      if ((data?.length ?? 0) < PAGE_SIZE) break;
    }
    const overviewSynced = await appendRowsToSheet("강의평", overviewRows, overviewIds);

    for (let offset = 0; ; offset += PAGE_SIZE) {
      const { data, error } = await admin.from("exam_infos")
        .select("id, created_at, semester, exam_type, content, author_affiliation, courses(name, professor)")
        .order("created_at", { ascending: true }).range(offset, offset + PAGE_SIZE - 1);
      if (error) throw error;
      for (const row of data ?? []) {
        const course = row.courses as any;
        examRows.push([
          row.created_at ?? "", "등록", course?.name ?? "", course?.professor ?? "", row.semester ?? "",
          "", "", row.exam_type ?? "", row.content ?? "",
          row.id, affiliationLabel(row.author_affiliation),
        ]);
      }
      if ((data?.length ?? 0) < PAGE_SIZE) break;
    }
    const examSynced = await appendRowsToSheet("시험정보", examRows, examIds);

    return NextResponse.json({ overviewSynced, examSynced, totalSynced: overviewSynced + examSynced });
  } catch (error: any) {
    console.error("sheet backfill error", error);
    return NextResponse.json({ error: error?.message ?? "시트 동기화에 실패했습니다." }, { status: 500 });
  }
}

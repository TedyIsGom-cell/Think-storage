import { NextResponse } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { createClient, createAdminClient } from "@/lib/supabase/server";
import { appendRowToSheet, getSheetRecordIds } from "@/lib/googleSheets";

export const runtime = "nodejs";

function hasValidWebhookSecret(req: Request) {
  const expected = process.env.SUPABASE_SHEET_WEBHOOK_SECRET;
  const received = req.headers.get("x-sheet-sync-secret");
  if (!expected || !received) return false;
  const expectedBytes = Buffer.from(expected);
  const receivedBytes = Buffer.from(received);
  return expectedBytes.length === receivedBytes.length && timingSafeEqual(expectedBytes, receivedBytes);
}

function affiliationLabel(value: string | null | undefined) {
  if (value === "ilchi") return "일치단결반";
  if (value === "nachim") return "나침반";
  return "소속 미분류";
}

export async function POST(req: Request) {
  const webhook = hasValidWebhookSecret(req);
  const payload = await req.json();
  let type: "overview" | "exam_info" | null = null;
  let id: string;
  let action: "create" | "update" = "create";
  let sessionUserId: string | null = null;

  if (webhook) {
    if (payload.type !== "INSERT" || payload.schema !== "public") {
      return NextResponse.json({ error: "unsupported webhook event" }, { status: 400 });
    }
    type = payload.table === "overviews" ? "overview" : payload.table === "exam_infos" ? "exam_info" : null;
    id = payload.record?.id;
  } else {
    // 일반 로그인 사용자의 수정 기록용 요청
    const supabase = createClient();
    const { data: userData } = await supabase.auth.getUser();
    if (!userData?.user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    sessionUserId = userData.user.id;
    type = payload.type === "overview" || payload.type === "exam_info" ? payload.type : null;
    id = payload.id;
    if (payload.action !== "update") {
      return NextResponse.json({ error: "authenticated requests may only sync an owned update" }, { status: 403 });
    }
    action = "update";
  }

  if (!type || !id) return NextResponse.json({ error: "type, id required" }, { status: 400 });

  const admin = createAdminClient();
  const actionLabel = action === "update" ? "수정" : "등록";

  try {
    // This endpoint uses the service role to read private fields for Sheets. Before doing
    // so, bind ordinary session requests to the authenticated record owner.
    if (!webhook && sessionUserId) {
      const table = type === "overview" ? "overviews" : "exam_infos";
      const { data: ownedRow, error: ownerError } = await createClient()
        .from(table)
        .select("id")
        .eq("id", id)
        .eq("author_id", sessionUserId)
        .maybeSingle();
      if (ownerError || !ownedRow) {
        return NextResponse.json({ error: "자료 작성자만 동기화할 수 있습니다." }, { status: 403 });
      }
    }

    if (type === "overview") {
      const { data: row, error } = await admin
        .from("overviews")
        .select(
          "id, semester, rating_total, rating_load, rating_difficulty, rating_lecture, rating_satisfaction, extra_comment, reason_total, author_affiliation, courses(name, professor)"
        )
        .eq("id", id)
        .single();

      if (error || !row) {
        return NextResponse.json({ error: error?.message ?? "not found" }, { status: 404 });
      }

      const course = row.courses as any;
      const values = [
        payload.record?.created_at ?? new Date().toISOString(),
        actionLabel,
        course?.name ?? "",
        course?.professor ?? "",
        row.semester ?? "",
        "", // 기존 시트의 작성자 열은 호환을 위해 비워 둡니다.
        "", // 기존 시트의 학번 열은 호환을 위해 비워 둡니다.
        row.rating_total ?? "",
        row.rating_load ?? "",
        row.rating_difficulty ?? "",
        row.rating_lecture ?? "",
        row.rating_satisfaction ?? "",
        row.extra_comment || row.reason_total || "",
        row.id,
        affiliationLabel(row.author_affiliation),
      ];
      const knownIds = webhook ? await getSheetRecordIds("강의평") : undefined;
      await appendRowToSheet("강의평", values, knownIds);
    } else if (type === "exam_info") {
      const { data: row, error } = await admin
        .from("exam_infos")
        .select(
          "id, semester, exam_type, content, author_affiliation, courses(name, professor)"
        )
        .eq("id", id)
        .single();

      if (error || !row) {
        return NextResponse.json({ error: error?.message ?? "not found" }, { status: 404 });
      }

      const course = row.courses as any;
      const values = [
        payload.record?.created_at ?? new Date().toISOString(),
        actionLabel,
        course?.name ?? "",
        course?.professor ?? "",
        row.semester ?? "",
        "", // 기존 시트의 작성자 열은 호환을 위해 비워 둡니다.
        "", // 기존 시트의 학번 열은 호환을 위해 비워 둡니다.
        row.exam_type ?? "",
        row.content ?? "",
        row.id,
        affiliationLabel(row.author_affiliation),
      ];
      const knownIds = webhook ? await getSheetRecordIds("시험정보") : undefined;
      await appendRowToSheet("시험정보", values, knownIds);
    } else {
      return NextResponse.json({ error: "invalid type" }, { status: 400 });
    }

    return NextResponse.json({ ok: true });
  } catch (e: any) {
    console.error("log-to-sheet error", e);
    return NextResponse.json({ error: e.message ?? "sheet append failed" }, { status: 500 });
  }
}

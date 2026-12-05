"use client";

import { ChangeEvent, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import { AFFILIATIONS, type Affiliation } from "@/lib/access";

type Course = { id: string; name: string; professor: string };
type ImportRecord = Record<string, string | number | null> & { kind: "review" | "exam"; course_id: string };
type UnmatchedRecord = {
  line: number;
  course_name: string;
  professor: string;
  kind: "review" | "exam";
  reason: "course_missing" | "professor_mismatch";
  existingProfessors: string[];
  original: string[];
};

const HEADERS = ["종류", "강의명", "교수명", "학기", "시험유형", "총점", "학습량", "난이도", "강의력", "만족도", "총평", "학습량설명", "난이도설명", "강의력설명", "만족도설명", "한줄평", "족보내용", "학번"];
const ALIASES: Record<string, string[]> = {
  kind: ["종류", "자료종류", "kind", "type"], course_name: ["강의명", "course_name", "course"], professor: ["교수명", "교수", "professor"],
  semester: ["학기", "semester"], exam_type: ["시험유형", "유형", "exam_type"], rating_total: ["총점", "rating_total"],
  rating_load: ["학습량", "rating_load"], rating_difficulty: ["난이도", "rating_difficulty"], rating_lecture: ["강의력", "rating_lecture"],
  rating_satisfaction: ["만족도", "성취감", "rating_satisfaction"], reason_total: ["총평", "총점설명", "reason_total"],
  reason_load: ["학습량설명", "reason_load"], reason_difficulty: ["난이도설명", "reason_difficulty"], reason_lecture: ["강의력설명", "reason_lecture"],
  reason_satisfaction: ["만족도설명", "성취감설명", "reason_satisfaction"], extra_comment: ["한줄평", "강의평", "extra_comment"],
  content: ["족보내용", "내용", "content"], cohort_override: ["학번", "cohort", "cohort_override"],
};
const HEADER_LOOKUP = new Map(Object.entries(ALIASES).flatMap(([field, aliases]) => aliases.map(alias => [alias.replace(/\s/g, "").toLowerCase(), field] as const)));

function parseDelimited(text: string) {
  const normalized = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const firstLine = normalized.split("\n", 1)[0] ?? "";
  const delimiter = firstLine.includes("\t") && !firstLine.includes(",") ? "\t" : ",";
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let quoted = false;
  for (let i = 0; i < normalized.length; i++) {
    const char = normalized[i];
    if (quoted) {
      if (char === '"' && normalized[i + 1] === '"') { field += '"'; i++; }
      else if (char === '"') quoted = false;
      else field += char;
    } else if (char === '"' && field.length === 0) quoted = true;
    else if (char === delimiter) { row.push(field); field = ""; }
    else if (char === "\n") {
      row.push(field); field = "";
      if (row.some(value => value.trim())) rows.push(row);
      row = [];
    } else field += char;
  }
  if (quoted) throw new Error("큰따옴표가 닫히지 않은 칸이 있습니다.");
  if (field.length || row.length) { row.push(field); if (row.some(value => value.trim())) rows.push(row); }
  if (rows.length < 2) throw new Error("첫 줄에 머리글을 넣고, 그 아래에 자료를 한 건 이상 입력해주세요.");
  return rows;
}

function normalize(value: string) { return value.trim().replace(/\s+/g, " ").toLowerCase(); }
function escapeCsv(value: string) { return /[",\r\n]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value; }
function serializeCsv(rows: string[][]) { return rows.map(row => row.map(escapeCsv).join(",")).join("\n"); }

export default function ArchiveBulkImporter({ courses, affiliation }: { courses: Course[]; affiliation: Affiliation }) {
  const router = useRouter();
  const [raw, setRaw] = useState("");
  const [fileName, setFileName] = useState("");
  const [records, setRecords] = useState<ImportRecord[]>([]);
  const [unmatched, setUnmatched] = useState<UnmatchedRecord[]>([]);
  const [unmatchedHeader, setUnmatchedHeader] = useState<string[]>([]);
  const [issues, setIssues] = useState<string[]>([]);
  const [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const { courseMap, coursesByName } = useMemo(() => {
    const exact = new Map<string, Course>();
    const byName = new Map<string, Course[]>();
    courses.forEach(course => {
      exact.set(`${normalize(course.name)}\u0000${normalize(course.professor)}`, course);
      const nameKey = normalize(course.name);
      byName.set(nameKey, [...(byName.get(nameKey) ?? []), course]);
    });
    return { courseMap: exact, coursesByName: byName };
  }, [courses]);
  const unmatchedPairs = useMemo(() => {
    const pairs = new Map<string, { course_name: string; professor: string; reason: UnmatchedRecord["reason"]; existingProfessors: string[]; kinds: Set<string>; count: number }>();
    unmatched.forEach(item => {
      const key = `${normalize(item.course_name)}\u0000${normalize(item.professor)}`;
      const current = pairs.get(key) ?? { course_name: item.course_name, professor: item.professor, reason: item.reason, existingProfessors: item.existingProfessors, kinds: new Set<string>(), count: 0 };
      current.kinds.add(item.kind === "review" ? "강의평" : "족보");
      current.count += 1;
      pairs.set(key, current);
    });
    return [...pairs.values()];
  }, [unmatched]);

  async function loadFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    if (!file) return;
    setError(""); setNotice(""); setRecords([]); setUnmatched([]); setUnmatchedHeader([]); setIssues([]);
    if (file.size > 2 * 1024 * 1024) { setError("텍스트 파일은 2MB 이하만 올릴 수 있어요."); event.target.value = ""; return; }
    try { setRaw(await file.text()); setFileName(file.name); }
    catch { setError("파일을 읽지 못했습니다."); }
  }

  function preview() {
    setError(""); setNotice(""); setRecords([]); setUnmatched([]); setUnmatchedHeader([]); setIssues([]);
    try {
      const rows = parseDelimited(raw);
      setUnmatchedHeader(rows[0]);
      const headerFields = rows[0].map(header => HEADER_LOOKUP.get(header.replace(/\s/g, "").toLowerCase()) ?? "");
      const required = ["kind", "course_name", "professor"];
      const missing = required.filter(field => !headerFields.includes(field));
      if (missing.length) throw new Error(`필수 머리글이 없습니다: ${missing.map(field => ALIASES[field][0]).join(", ")}`);
      if (rows.length - 1 > 300) throw new Error("한 번에 최대 300건까지 미리 볼 수 있어요.");
      const parsed: ImportRecord[] = [];
      const missingCourses: UnmatchedRecord[] = [];
      const errors: string[] = [];
      const read = (row: string[], field: string) => {
        const index = headerFields.indexOf(field);
        return index < 0 ? "" : (row[index] ?? "").trim();
      };
      const rating = (row: string[], field: string, label: string, line: number) => {
        const value = read(row, field);
        if (!value) return null;
        const number = Number(value);
        if (!Number.isInteger(number) || number < 1 || number > 5) errors.push(`${line}행 ${label}: 1~5 정수로 입력해주세요.`);
        return Number.isInteger(number) && number >= 1 && number <= 5 ? number : null;
      };
      rows.slice(1).forEach((row, index) => {
        const line = index + 2;
        const courseName = read(row, "course_name");
        const professor = read(row, "professor");
        const course = courseMap.get(`${normalize(courseName)}\u0000${normalize(professor)}`);
        const rawKind = normalize(read(row, "kind"));
        const kind = ["강의평", "review", "overview"].includes(rawKind) ? "review" : ["족보", "시험정보", "exam", "exam_info"].includes(rawKind) ? "exam" : null;
        if (!courseName || !professor) errors.push(`${line}행: 강의명과 교수명을 모두 입력해주세요.`);
        if (!kind) errors.push(`${line}행: 종류는 강의평 또는 족보로 입력해주세요.`);
        if (!courseName || !professor || !kind) return;
        if (!course) {
          const sameName = coursesByName.get(normalize(courseName)) ?? [];
          missingCourses.push({
            line, course_name: courseName, professor, kind,
            reason: sameName.length ? "professor_mismatch" : "course_missing",
            existingProfessors: [...new Set(sameName.map(candidate => candidate.professor))],
            original: row,
          });
          return;
        }
        const base = { course_id: course.id, semester: read(row, "semester") || null, cohort_override: read(row, "cohort_override") || null };
        if (kind === "review") {
          const values = {
            rating_total: rating(row, "rating_total", "총점", line), rating_load: rating(row, "rating_load", "학습량", line),
            rating_difficulty: rating(row, "rating_difficulty", "난이도", line), rating_lecture: rating(row, "rating_lecture", "강의력", line),
            rating_satisfaction: rating(row, "rating_satisfaction", "만족도", line),
            reason_total: read(row, "reason_total") || null, reason_load: read(row, "reason_load") || null,
            reason_difficulty: read(row, "reason_difficulty") || null, reason_lecture: read(row, "reason_lecture") || null,
            reason_satisfaction: read(row, "reason_satisfaction") || null, extra_comment: read(row, "extra_comment") || null,
          };
          if (!Object.values(values).some(value => value !== null)) errors.push(`${line}행: 강의평에 평점이나 글 내용을 입력해주세요.`);
          parsed.push({ kind, ...base, ...values, course_name: course.name, professor: course.professor });
        } else {
          const content = read(row, "content");
          if (!content) errors.push(`${line}행: 족보 내용이 비어 있습니다.`);
          parsed.push({ kind, ...base, exam_type: read(row, "exam_type") || null, content, course_name: course.name, professor: course.professor });
        }
      });
      setRecords(parsed); setUnmatched(missingCourses); setIssues(errors);
      if (!errors.length) {
        const readyMessage = parsed.length ? `${parsed.length}건은 등록할 수 있습니다.` : "바로 등록할 수 있는 자료는 없습니다.";
        const missingMessage = missingCourses.length ? ` 강의 미등록/교수명 확인 필요 ${missingCourses.length}건은 아래에 따로 모았습니다.` : "";
        setNotice(`${readyMessage}${missingMessage}${parsed.length ? ` 등록 소속은 ${AFFILIATIONS[affiliation]}입니다.` : ""}`);
      }
    } catch (cause: any) { setError(cause?.message || "텍스트 형식을 확인해주세요."); }
  }

  async function importRecords() {
    if (busy || issues.length || !records.length) return;
    const reviewCount = records.filter(record => record.kind === "review").length;
    const examCount = records.length - reviewCount;
    if (!window.confirm(`확인된 자료 ${records.length}건(강의평 ${reviewCount}건, 족보 ${examCount}건)을 ${AFFILIATIONS[affiliation]} 자료로 등록합니다.${unmatched.length ? ` 강의 미등록/교수명 확인 필요 ${unmatched.length}건은 등록하지 않고 입력창에 남깁니다.` : ""} 같은 자료를 다시 등록하면 중복될 수 있습니다. 계속할까요?`)) return;
    setBusy(true); setError(""); setNotice("");
    try {
      const payload = records.map(({ course_name: _name, professor: _professor, ...record }) => record);
      const { data, error } = await createClient().rpc("admin_import_archive_records", { p_records: payload });
      if (error) throw error;
      setNotice(`등록 완료: 강의평 ${data?.inserted_reviews ?? reviewCount}건, 족보 ${data?.inserted_exams ?? examCount}건`);
      const remainingCsv = unmatched.length ? serializeCsv([unmatchedHeader.length ? unmatchedHeader : HEADERS, ...unmatched.map(row => row.original)]) : "";
      setRecords([]); setIssues([]); setRaw(remainingCsv); setFileName(unmatched.length ? "미등록 자료만 입력창에 보관됨" : "");
      setNotice(unmatched.length ? `확인된 자료를 등록했습니다. 미등록 자료 ${unmatched.length}건은 입력창에 남겨뒀습니다. 강의를 등록하거나 교수명을 수정한 뒤 미리보기를 다시 누르세요.` : `등록 완료: 강의평 ${data?.inserted_reviews ?? reviewCount}건, 족보 ${data?.inserted_exams ?? examCount}건`);
      router.refresh();
    } catch (cause: any) { setError(cause?.message || "자료를 등록하지 못했습니다."); }
    finally { setBusy(false); }
  }

  function downloadTemplate() {
    const blob = new Blob([`${HEADERS.join(",")}\n`], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a"); anchor.href = url; anchor.download = "강의평-족보-대량등록-양식.csv"; anchor.click(); URL.revokeObjectURL(url);
  }

  function downloadUnmatched() {
    if (!unmatched.length) return;
    const sourceRows = unmatched.map(row => row.original);
    const blob = new Blob([`\uFEFF${serializeCsv([unmatchedHeader.length ? unmatchedHeader : HEADERS, ...sourceRows])}`], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a"); anchor.href = url; anchor.download = "강의-교수-확인필요-자료.csv"; anchor.click(); URL.revokeObjectURL(url);
  }

  const reviewCount = records.filter(record => record.kind === "review").length;
  const examCount = records.length - reviewCount;

  return <section className="admin-management-section archive-import-section">
    <div className="archive-tool-heading"><div><h3>강의평·족보 대량 등록</h3><p>CSV/TSV 또는 탭으로 구분한 텍스트를 붙여넣으세요. 등록 자료는 업로더 소속으로 표시됩니다.</p></div><button type="button" className="btn btn-outline" onClick={downloadTemplate}>양식 받기</button></div>
    <p className="archive-import-affiliation">등록 소속: <strong>{AFFILIATIONS[affiliation]}</strong></p>
    <div className="archive-import-controls"><label className="archive-import-file">텍스트 파일 선택<input type="file" accept=".txt,.csv,.tsv,text/plain,text/csv,text/tab-separated-values" onChange={event => void loadFile(event)} /></label>{fileName && <span>{fileName}</span>}</div>
    <textarea className="input archive-import-textarea" value={raw} onChange={event => { setRaw(event.target.value); setRecords([]); setUnmatched([]); setUnmatchedHeader([]); setIssues([]); setError(""); setNotice(""); }} placeholder={HEADERS.join(",")} aria-label="강의평·족보 CSV/TSV 텍스트" />
    <p className="archive-import-help">머리글: {HEADERS.join(", ")}<br />종류는 강의평/족보, 강의명과 교수명은 등록된 강의와 일치해야 합니다. 쉼표가 포함된 글은 큰따옴표로 감싸세요. 학번 칸에는 `21`처럼 연도만 입력하면 21학번으로 표시됩니다.</p>
    {error && <p className="archive-import-error" role="alert">{error}</p>}
    {!!issues.length && <ul className="archive-import-errors" role="alert">{issues.slice(0, 12).map((issue, index) => <li key={`${index}-${issue}`}>{issue}</li>)}{issues.length > 12 && <li>외 {issues.length - 12}건의 오류가 더 있습니다.</li>}</ul>}
    {notice && <p className="archive-import-notice" role="status">{notice}</p>}
    {!!unmatched.length && <div className="archive-import-unmatched">
      <div className="archive-unmatched-heading"><strong>등록/확인할 강의 · {unmatchedPairs.length}종 ({unmatched.length}개 자료)</strong><div className="archive-import-actions"><Link href="/admin/courses" target="_blank" rel="noreferrer" className="btn btn-outline">새 탭에서 강의 관리</Link><button type="button" className="btn btn-outline" onClick={downloadUnmatched}>미등록 자료 따로 받기</button></div></div>
      <p>아래 자료는 이번 등록에서 건너뜁니다. 새 탭에서 강의를 추가하거나 교수명을 바로잡은 뒤 이 탭으로 돌아와 미리보기를 다시 누르세요. 등록 후에도 미확인 행은 입력창에 남습니다.</p>
      <ul>{unmatchedPairs.slice(0, 20).map((item, index) => <li key={`${item.course_name}-${item.professor}-${index}`}>
        <strong>{item.course_name}</strong> · {item.professor} · {item.count}개 자료 ({[...item.kinds].join(", ")})
        {item.reason === "course_missing" ? <span>강의명이 등록되어 있지 않아 강의와 교수를 추가해야 합니다.</span> : <span>이 강의의 등록 교수: {item.existingProfessors.join(", ")} — 교수명 오기인지 다른 분반/교수의 강의인지 확인해주세요.</span>}
      </li>)}{unmatchedPairs.length > 20 && <li>외 {unmatchedPairs.length - 20}종</li>}</ul>
    </div>}
    {records.length > 0 && <div className="archive-import-preview"><strong>미리보기 · {records.length}건 (강의평 {reviewCount} / 족보 {examCount})</strong><ul>{records.slice(0, 5).map((record, index) => <li key={`${record.course_id}-${index}`}>{record.kind === "review" ? "강의평" : "족보"} · {record.course_name} · {record.professor}</li>)}</ul></div>}
    <div className="archive-import-actions"><button type="button" className="btn btn-outline" disabled={!raw.trim() || busy} onClick={preview}>미리보기</button><button type="button" className="btn btn-primary" disabled={!records.length || !!issues.length || busy} onClick={() => void importRecords()}>{busy ? "등록 중…" : `${records.length || "자료"}건 등록`}</button></div>
  </section>;
}

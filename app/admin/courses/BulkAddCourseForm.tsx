"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { adminBulkAddCourses } from "@/lib/courses";

export default function BulkAddCourseForm() {
  const router = useRouter();
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setResult(null);
    setLoading(true);
    try {
      const n = await adminBulkAddCourses(text);
      setResult(`${n}개 줄을 처리했어요. (이미 있던 강의는 건너뛰어요)`);
      setText("");
      router.refresh();
    } catch (e: any) {
      setError(e.message ?? "등록에 실패했어요.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-3">
      <p className="text-xs text-gray-500">
        한 줄에 하나씩, <code>이수구분,강의명,교수</code> 형식으로 입력하세요.
        <br />
        등록된 분류 라벨(전필, 전선-가군/나군/다군(정치)/다군(외교), 교양 등)을 그대로 사용하세요.
      </p>
      <textarea
        className="input min-h-[160px] font-mono text-xs"
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder={"전필,정치학원론,김주형\n전선-가군,비교정치론,김용균\n전선-다군(외교),국제정치이론,전재성"}
      />
      {error && <p className="text-sm text-red-600">{error}</p>}
      {result && <p className="text-sm text-green-700">{result}</p>}
      <button className="btn btn-primary self-start" disabled={loading}>
        {loading ? "등록 중..." : "일괄 등록"}
      </button>
    </form>
  );
}

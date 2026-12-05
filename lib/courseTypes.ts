// courses.course_type과 이번 학기 개설강의 그룹에서 함께 쓰는 분류 라벨.
export const COURSE_TYPES = [
  "전필",
  "전선-가군",
  "전선-나군",
  "전선-다군(정치)",
  "전선-다군(외교)",
  "교양",
  "기타",
] as const;

export type CourseType = (typeof COURSE_TYPES)[number];

export function isCourseType(value: string | null | undefined): value is CourseType {
  return COURSE_TYPES.some((type) => type === value);
}

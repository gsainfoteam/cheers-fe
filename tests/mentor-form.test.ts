import { describe, expect, test } from "bun:test";
import {
  COMPANY_TOO_LONG,
  JOB_TOO_LONG,
  WORK_TEXT_MAX,
  mentorEditSchema,
} from "@/features/profile/mentor-form";

const base = {
  company: "삼성전자",
  company_id: null,
  department: "",
  job: "백엔드 개발",
  hashtags: [],
  linkedin: "",
  contact: { kakao: false, email: false, phone: "", emailAddress: "" },
};

const issues = (values: object, path: string) =>
  (mentorEditSchema.safeParse(values).error?.issues ?? [])
    .filter((issue) => issue.path[0] === path)
    .map((issue) => issue.message);

describe("선배 회사명 · 직무 글자 수 — 명세 maxLength 30", () => {
  test("30자는 통과", () => {
    const thirty = "가".repeat(WORK_TEXT_MAX);
    expect(issues({ ...base, company: thirty }, "company")).toEqual([]);
    expect(issues({ ...base, job: thirty }, "job")).toEqual([]);
  });

  test("31자면 문구를 낸다", () => {
    const over = "가".repeat(WORK_TEXT_MAX + 1);
    expect(issues({ ...base, company: over }, "company")).toEqual([COMPANY_TOO_LONG]);
    expect(issues({ ...base, job: over }, "job")).toEqual([JOB_TOO_LONG]);
  });

  test("앞뒤 공백은 세지 않는다", () => {
    const padded = `  ${"가".repeat(WORK_TEXT_MAX)}  `;
    expect(issues({ ...base, job: padded }, "job")).toEqual([]);
  });
});

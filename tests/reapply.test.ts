import { describe, expect, test } from "bun:test";
import { ApiError, reapplyAvailableAtOf, retryAvailableAtOf } from "../src/api/errors";
import { formatDateTime } from "../src/lib/date";
import { isReapplyBlocked } from "../src/lib/reapply";

const AT = "2026-12-29T06:40:00.000Z";
const at = new Date(AT).getTime();

describe("isReapplyBlocked — 같은 선배 7일 재신청 제한", () => {
  test("신청한 적이 없으면(null) 막지 않는다", () => {
    expect(isReapplyBlocked(null, at)).toBe(false);
    expect(isReapplyBlocked(undefined, at)).toBe(false);
  });
  test("가능 시각 전이면 막고, 그 시각부터는 푼다", () => {
    expect(isReapplyBlocked(AT, at - 1)).toBe(true);
    expect(isReapplyBlocked(AT, at)).toBe(false);
  });
  test("읽을 수 없는 값이면 막지 않는다(서버가 409 로 막는다)", () => {
    expect(isReapplyBlocked("abc", at)).toBe(false);
  });
});

describe("formatDateTime", () => {
  // 보는 사람의 시간대로 읽으므로 기대값도 현지 시각으로 만든다
  const local = (s: number) => new Date(2026, 11, 29, 9, 5, s).toISOString();

  test("날짜와 24시간제 시각", () => {
    expect(formatDateTime(local(0))).toBe("2026.12.29 09:05");
  });
  test("초가 남으면 다음 분으로 올린다 — 안내한 시각에는 반드시 풀려 있게", () => {
    expect(formatDateTime(local(1))).toBe("2026.12.29 09:06");
  });
  test("잘못된 값은 빈 문자열", () => {
    expect(formatDateTime("abc")).toBe("");
  });
});

describe("reapplyAvailableAtOf — 신청 409 의 두 원인을 가른다", () => {
  test("7일 제한이면 시각을 꺼낸다", () => {
    expect(reapplyAvailableAtOf(new ApiError(409, { retry_available_at: AT }))).toBe(AT);
  });
  test("선배가 신청을 받지 않는 409 에는 시각이 없다", () => {
    expect(reapplyAvailableAtOf(new ApiError(409, { message: "x" }))).toBeUndefined();
  });
  test("인증코드 재전송(429)과 섞이지 않는다", () => {
    const resend = new ApiError(429, { retry_available_at: AT });
    expect(reapplyAvailableAtOf(resend)).toBeUndefined();
    expect(retryAvailableAtOf(resend)).toBe(AT);
  });
});

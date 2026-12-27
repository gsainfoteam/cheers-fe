import { describe, expect, test } from "bun:test";
import { nameRequestOf, normalizeKoreanMobilePhone } from "@/lib/profile-form";

describe("normalizeKoreanMobilePhone — Chrome +82 자동 완성", () => {
  test.each([
    ["+82 10 1234 5678", "010-1234-5678"],
    ["+82-10-1234-5678", "010-1234-5678"],
    ["+821012345678", "010-1234-5678"],
    ["+82 010 1234 5678", "010-1234-5678"],
  ])("%s 를 국내 형식으로 변환", (input, expected) => {
    expect(normalizeKoreanMobilePhone(input)).toBe(expected);
  });

  test.each(["010-1234-5678", "+1 415 555 0123", "+82 2 1234 5678"])("%s 는 지원 범위 밖이라 그대로 둠", (input) => {
    expect(normalizeKoreanMobilePhone(input)).toBe(input);
  });
});

describe("nameRequestOf — 이름은 선택 입력", () => {
  test("비었거나 공백뿐이면 키를 보내지 않는다", () => {
    expect(nameRequestOf(null, "")).toEqual({});
    expect(nameRequestOf(null, "  ")).toEqual({});
  });
  test("입력했으면 앞뒤 공백을 지워 보낸다", () => {
    expect(nameRequestOf(null, " 예시 학생 ")).toEqual({ name: "예시 학생" });
  });
  test("내 정보에 이름이 있으면 보내지 않는다", () => {
    expect(nameRequestOf("예시 학생", "다른 이름")).toEqual({});
  });
});

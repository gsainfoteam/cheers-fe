/**
 * 약관 문서 주소. 약관 본문은 외부 약관 사이트(terms.gistory.me)에 있다.
 *
 * 한 문서를 **두 경로**로 연다.
 * - `pageUrl`: 일반 경로. 푸터처럼 새 탭으로 열 때 쓴다.
 * - `toEmbedUrl`: `/embedded/` 경로. 약관 사이트 자체 헤더가 빠진 판이라
 *   iframe 으로 다이얼로그 안에 넣을 때 쓴다(일반 경로를 넣으면 제목이
 *   두 번 나온다).
 *
 * 약관 동의 화면은 서버가 준 주소를 쓰므로 버전을 따로 들지 않는다.
 * 여기 `VERSION` 은 로그인 전에도 보이는 푸터용이다 — 약관을 개정하면
 * 이 값도 함께 올린다.
 */
const BASE = "https://terms.gistory.me";
const VERSION = "261101";

/** 키는 `GET /user/consent/list` 가 주는 `type` 과 같다 */
const PATHS = {
  tos: `cheers/tos/${VERSION}/`,
  privacy: `cheers/privacy/${VERSION}/`,
} as const;

export type LegalDoc = keyof typeof PATHS;

export function isLegalDoc(type: string): type is LegalDoc {
  return Object.hasOwn(PATHS, type);
}

export function pageUrl(doc: LegalDoc): string {
  return `${BASE}/${PATHS[doc]}`;
}

/**
 * 서버(`GET /user/consent/list`)가 준 약관 주소를 iframe 용 `/embedded/` 판으로
 * 바꾼다. 약관 사이트 주소일 때만 손대고, 이미 `/embedded/` 이거나 다른 곳이면
 * 그대로 둔다. 버전은 서버 주소에 들어 있으므로 여기 `VERSION` 과 무관하다.
 */
export function toEmbedUrl(url: string): string {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return url;
  }
  if (parsed.origin !== BASE || parsed.pathname.startsWith("/embedded/")) {
    return url;
  }
  parsed.pathname = `/embedded${parsed.pathname}`;
  return parsed.toString();
}

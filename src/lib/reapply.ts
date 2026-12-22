/**
 * 같은 선배에게 다시 신청할 수 있는 시각(`retry_available_at`)이 아직 안 됐는지.
 *
 * 서버는 최근 7일 안에 신청한 적이 없으면 null 을 준다. 목록을 받아 둔 사이에
 * 시각이 지났을 수 있으므로 값이 있는지만 보지 않고 지금 시각과 견준다.
 * 읽을 수 없는 값이면 막지 않는다 — 최종 판정은 서버의 409 다.
 */
export function isReapplyBlocked(
  retryAvailableAt: string | null | undefined,
  now: number = Date.now()
): retryAvailableAt is string {
  if (!retryAvailableAt) return false;
  return new Date(retryAvailableAt).getTime() > now;
}

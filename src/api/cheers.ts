import {
  keepPreviousData,
  queryOptions,
  useMutation,
  useQueryClient,
} from "@tanstack/react-query";
import { api } from "./client";
import {
  CheersListSchema,
  CheersRequestResultSchema,
  ReceivedListSchema,
  ReceivedRequestDetailSchema,
  ReportReasonListSchema,
  ReportResultSchema,
  SentListSchema,
  SentRequestDetailSchema,
  ShareContactResultSchema,
} from "./dto";
import { isApiError, unwrap } from "./errors";
import { keys, type PageParams } from "./keys";
import type { Body } from "./types";

type CheersListParams = PageParams & {
  sort?: "recent_joined" | "recent_active" | "random";
};

/**
 * 현업자 정보 카드 목록.
 *
 * `sort: "random"` 은 서버가 시간 기준으로 섞는다. 페이지를 넘길 때마다 순서가
 * 흔들릴 수 있으니, 랜덤 정렬에서는 무한스크롤보다 "새로고침" UI 가 맞다.
 */
export function cheersListQuery(params: CheersListParams = {}) {
  return queryOptions({
    queryKey: keys.cheersList(params),
    queryFn: async ({ signal }) =>
      unwrap(
        await api.GET("/api/v1/cheers", { params: { query: params }, signal }),
        CheersListSchema
      ),
    // 페이지를 넘기는 동안 목록이 빈 화면으로 깜빡이지 않게 한다
    placeholderData: keepPreviousData,
  });
}

/** 내가 보낸 커피챗 요청 목록 (재학생) */
export function sentRequestsQuery(params: PageParams = {}) {
  return queryOptions({
    queryKey: keys.sentList(params),
    queryFn: async ({ signal }) =>
      unwrap(
        await api.GET("/api/v1/cheers/sent", {
          params: { query: params },
          signal,
        }),
        SentListSchema
      ),
    placeholderData: keepPreviousData,
  });
}

/**
 * 보낸 요청 상세 (재학생).
 *
 * 부수효과가 있는 GET 이다 — 연락처가 공유된 뒤 처음 호출하면 "확인함" 으로
 * 기록된다. 다시 호출해도 결과는 같으므로 재조회 자체는 안전하다.
 */
export function sentRequestQuery(id: string) {
  return queryOptions({
    queryKey: keys.sentDetail(id),
    queryFn: async ({ signal }) =>
      unwrap(
        await api.GET("/api/v1/cheers/sent/{id}", {
          params: { path: { id } },
          signal,
        }),
        SentRequestDetailSchema
      ),
  });
}

/** 내가 받은 커피챗 요청 목록 (현업자) */
export function receivedRequestsQuery(params: PageParams = {}) {
  return queryOptions({
    queryKey: keys.receivedList(params),
    queryFn: async ({ signal }) =>
      unwrap(
        await api.GET("/api/v1/cheers/received", {
          params: { query: params },
          signal,
        }),
        ReceivedListSchema
      ),
    placeholderData: keepPreviousData,
  });
}

/**
 * 받은 요청 상세 (현업자).
 *
 * 첫 호출이 status 를 requested → viewed 로 바꾼다. 목록에 "확인 안 함" 배지를
 * 띄운다면, 이 상세를 열고 나서 `keys.received` 를 무효화해야 배지가 사라진다.
 */
export function receivedRequestQuery(id: string) {
  return queryOptions({
    queryKey: keys.receivedDetail(id),
    queryFn: async ({ signal }) =>
      unwrap(
        await api.GET("/api/v1/cheers/received/{id}", {
          params: { path: { id } },
          signal,
        }),
        ReceivedRequestDetailSchema
      ),
  });
}

/**
 * 커피챗 요청 (재학생).
 *
 * 409 는 두 가지다. 현업자가 연락 설정을 "희망하지 않음" 으로 바꿨거나, 7일
 * 안에 같은 현업자에게 이미 신청했거나(본문에 `retry_available_at`). 목록의
 * `can_request` · `retry_available_at` 으로 미리 막되, 목록을 받은 뒤 바뀔 수
 * 있으니 409 처리도 함께 둬야 한다.
 *
 * 성공하거나 409 를 받으면 카드의 그 두 값이 낡은 것이므로 목록을 다시 받는다.
 * 신청 완료 화면으로 넘어가는 걸 붙잡지 않도록 끝나기를 기다리지는 않는다.
 */
export function useRequestCheers() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (body: Body<"/api/v1/cheers/request", "post">) =>
      unwrap(
        await api.POST("/api/v1/cheers/request", { body }),
        CheersRequestResultSchema
      ),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: keys.cheersLists });
      return queryClient.invalidateQueries({ queryKey: keys.sent });
    },
    onError: (error) => {
      if (isApiError(error) && error.status === 409) {
        void queryClient.invalidateQueries({ queryKey: keys.cheersLists });
      }
    },
  });
}

/**
 * 연락처 공유 (현업자). 재학생에게 내 연락 수단이 메일 · 알림톡으로 간다.
 *
 * 수락 단계 없이 바로 부를 수 있다(이슈 #85). 409 는 내 연락 설정이
 * "희망하지 않음" 이라 공유할 연락처가 없는 경우다(`No contact to share`).
 *
 * 이미 공유한 요청에 다시 호출해도 알림을 다시 보내지 않고 처음 결과를
 * 그대로 돌려준다. 버튼 중복 클릭을 서버가 받아주므로 낙관적 업데이트까지는
 * 필요 없다.
 */
export function useShareContact() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (id: string) =>
      unwrap(
        await api.POST("/api/v1/cheers/received/{id}/share-contact", {
          params: { path: { id } },
        }),
        ShareContactResultSchema
      ),
    onSuccess: (_data, id) =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: keys.receivedDetail(id) }),
        queryClient.invalidateQueries({ queryKey: keys.received }),
      ]),
  });
}

/** 신고 사유 목록. 거의 바뀌지 않는다 */
export function reportReasonsQuery() {
  return queryOptions({
    queryKey: keys.reportReasons(),
    queryFn: async ({ signal }) =>
      unwrap(
        await api.GET("/api/v1/cheers/report-reasons", { signal }),
        ReportReasonListSchema
      ),
    staleTime: 60 * 60_000,
  });
}

/**
 * 커피챗 상대 신고. 학생은 보낸 신청(`sent`)의 선배를, 선배는 받은
 * 신청(`received`)의 학생을 신고한다.
 *
 * 같은 신청을 여러 번 신고할 수 있다. 다만 1분 안에 다시 보내면 429 이고
 * 본문에 `retry_available_at` 이 온다.
 */
export function useReportCoffeeChat(box: "sent" | "received", id: string) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (body: Body<"/api/v1/cheers/sent/{id}/report", "post">) => {
      const init = { params: { path: { id } }, body };
      return unwrap(
        box === "sent"
          ? await api.POST("/api/v1/cheers/sent/{id}/report", init)
          : await api.POST("/api/v1/cheers/received/{id}/report", init),
        ReportResultSchema
      );
    },
    // 상세의 `reported` 가 낡는다. 완료 화면을 붙잡지 않도록 기다리지 않는다
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: box === "sent" ? keys.sentDetail(id) : keys.receivedDetail(id),
      });
    },
  });
}

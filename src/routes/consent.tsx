import { Dialog } from "@base-ui/react/dialog";
import { createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import { consentListQuery } from "@/api";
import { AccountActions } from "@/components/account-actions";
import { ConsentForm } from "@/components/consent-form";
import { PageShell } from "@/components/layout/page-shell";
import { requireSession } from "@/lib/guards";
import { toInternalPath } from "@/lib/redirect";
import { cn } from "@/lib/utils";

type ConsentSearch = {
  /** 동의를 마치고 돌아갈 곳. `_app` 가드가 튕겨 보낸 원래 주소다 */
  redirect?: string;
};

/**
 * 개정 약관 재동의. 가입을 마친 사용자의 `consent_required` 가 true 일 때
 * `_app` 가드가 이리로 보낸다.
 *
 * **`/onboarding` 바깥, `_app` 바깥에 있다.**
 * - `_app` 안에 두면 `_app` 가드가 자기 자신으로 끝없이 보낸다.
 * - `/onboarding` 은 가입 단계(`next_step`)만 다룬다. 가입 중에는
 *   `consent_required` 를 보지 않는다 — 서버가 가입 중 `next_step` 이
 *   `consent` 가 아니면 동의를 403 으로 거절하므로, 그때 보내 봐야 갇힌다.
 *   가입을 마치면 `_app` 에 들어오면서 여기로 온다.
 *
 * 동의하면 원래 가려던 곳(`redirect`)으로 돌아간다. 알림톡 링크로 신청
 * 내용을 보러 온 선배가 동의 뒤 그 화면에 그대로 닿게 하려는 것이다.
 */
export const Route = createFileRoute("/consent")({
  validateSearch: (search: Record<string, unknown>): ConsentSearch => ({
    // 같은 출처 경로만 받는다 — 로그인의 `redirect` 와 같은 이유(lib/redirect.ts)
    redirect: toInternalPath(search.redirect),
  }),
  beforeLoad: async ({ context, location, search }) => {
    const me = await requireSession(context.queryClient, location);

    // 가입이 먼저다. 가입 중 약관은 `/onboarding/terms` 가 받는다
    if (me.next_step) throw redirect({ to: "/onboarding" });

    // 이미 동의했다 — 뒤로가기로 돌아왔거나 주소를 직접 연 경우
    if (!me.consent_required) {
      throw search.redirect
        ? redirect({ href: search.redirect, replace: true })
        : redirect({ to: "/mentors", replace: true });
    }

    // 모달 뒤 껍데기가 학생·선배 중 어느 헤더를 쓸지 정한다
    return { me };
  },
  // 개정된 새 버전을 받아야 하므로 캐시가 있어도 다시 부른다. 가입 때 받아 둔
  // 목록이 남아 있으면 옛 버전에 동의하게 된다
  loader: ({ context }) =>
    context.queryClient.fetchQuery({ ...consentListQuery(), staleTime: 0 }),
  component: RouteComponent,
});

/**
 * 서비스 껍데기(학생·선배 헤더와 푸터) 위에 띄운 닫을 수 없는 모달.
 *
 * 설계 5.3 의 규칙 그대로다 — **PC 는 가운데 모달, 모바일은 전체 화면.**
 * 껍데기의 본문은 비어 있다. 동의 전에는 서비스 데이터를 부르지 않으므로
 * "어디로 돌아가는지" 만 보여주고, 실제 화면은 동의 뒤에 그린다.
 *
 * `ResponsiveDialog` 를 쓰지 않은 이유: 그것은 머리에 닫기(×)가 붙어 있고
 * 본문이 고정 높이 상자다. 이 모달은 닫히면 안 되고, 높이가 내용만큼이다.
 */
function RouteComponent() {
  const { me } = Route.useRouteContext();
  const { redirect: back } = Route.useSearch();
  const router = useRouter();

  // `replace` — 뒤로가기로 이 화면에 돌아오지 않게 한다. 돌아와도 가드가
  // 다시 내보내지만, 그러면 뒤로가기가 제자리걸음이 된다
  const leave = () => {
    if (back) {
      // 타입이 붙은 `to` 로는 임의 경로를 표현할 수 없어 history 를 쓴다(로그인과 같다)
      router.history.replace(back);
      return;
    }
    void router.navigate({ to: "/mentors", replace: true });
  };

  return (
    <>
      {/* 모달 뒤로 보이는 서비스 껍데기. 메뉴는 배경에 가려 누를 수 없다 */}
      <PageShell kind={me.type === "student" ? "student" : "alumni"} />

      {/* 늘 열려 있다. Esc · 바깥 클릭이 닫으려 해도 `open` 이 고정이라 무시된다 */}
      <Dialog.Root open>
        <Dialog.Portal>
          {/*
           * 약관 본문 다이얼로그(z-40/50)가 이 모달 위에 겹쳐 뜬다. 그쪽 배경이
           * 이 모달까지 어둡게 덮도록 한 층 아래(z-30)에 둔다
           */}
          <Dialog.Backdrop className="bg-ink-fill/44 fixed inset-0 z-30" />
          <Dialog.Popup
            className={cn(
              "bg-surface fixed z-30 overflow-y-auto",
              // 모바일: 전체 화면
              "inset-0",
              // 데스크톱: 가운데 상자. 창이 낮으면 줄고 안에서 스크롤한다
              "lg:inset-auto lg:top-1/2 lg:left-1/2 lg:max-h-[calc(100svh-6rem)] lg:w-140 lg:-translate-x-1/2 lg:-translate-y-1/2 lg:rounded-xl lg:shadow-modal"
            )}
          >
            {/* 제목 → 동의 카드 → 나가는 길, 위에서 아래로 */}
            <div className="flex flex-col gap-7 px-5 py-8 lg:p-10">
              <div className="flex flex-col gap-3">
                <Dialog.Title className="text-task-title text-ink">
                  약관이 바뀌었어요
                </Dialog.Title>
                <Dialog.Description className="text-body text-ink-soft">
                  서비스를 계속 이용하려면 바뀐 약관을 확인하고 동의해 주세요.
                </Dialog.Description>
              </div>

              <ConsentForm submitLabel="동의하고 계속하기" onDone={leave} />

              {/*
               * 나가는 길. 동의하지 않으면 서비스를 쓸 수 없으므로 여기서 갇히지
               * 않게 한다 — 다른 계정으로 바꾸려면 로그아웃, 동의하지 않기로
               * 했다면 탈퇴. 마이페이지와 같은 버튼을 그대로 쓴다
               */}
              <div className="flex flex-col gap-3">
                <p className="text-body-sm text-ink-soft">
                  동의하지 않으면 서비스를 이용할 수 없어요.
                </p>
                <AccountActions />
              </div>
            </div>
          </Dialog.Popup>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
}

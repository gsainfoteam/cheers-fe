import { Outlet, createFileRoute, redirect } from "@tanstack/react-router";
import { PageShell } from "@/components/layout/page-shell";
import { requireSession } from "@/lib/guards";
import { entryPath, isAllowed } from "@/lib/onboarding-steps";

/**
 * 온보딩 전 구간의 레이아웃. 단계 가드와 진행바가 여기에만 존재한다.
 *
 * 가드를 단계별 화면이 아니라 이 레이아웃에 두는 이유: 단계가 일곱 화면인데
 * 각자 가드를 달면 같은 판단이 일곱 벌이 되고, 하나만 빠뜨려도 그 화면으로
 * 딥링크해서 단계를 건너뛸 수 있다. 여기 하나면 그 구멍이 생기지 않는다.
 *
 * `/onboarding` 자체로 들어온 경우도 여기서 처리된다 — 어느 단계 경로도
 * 아니므로 현재 단계의 진입 지점으로 보내진다.
 */
export const Route = createFileRoute("/onboarding")({
  beforeLoad: async ({ context, location }) => {
    const me = await requireSession(context.queryClient, location);

    // 가입을 마친 사람이 뒤로가기로 돌아온 경우. 다시 동의시키면 안 된다.
    // 가입 직후도 이 길로 나간다 — 시안의 흐름은 가입 완료에서 곧장
    // 선배 둘러보기로 이어진다(학생·선배 공통)
    if (!me.next_step) throw redirect({ to: "/mentors" });

    // `consent_required` 는 일부러 보지 않는다. 가입 중 약관이 개정돼도
    // 서버가 `next_step = consent` 가 아니면 동의를 403 으로 거절해서, 약관
    // 화면으로 보내면 갇힌다. 가입을 마치면 `_app` 가드가 `/consent` 로 보낸다

    // 단계를 앞서갔거나, 유형이 다른 쪽 화면을 열었을 때
    if (!isAllowed(me.type, me.next_step, location.pathname)) {
      throw redirect({ to: entryPath(me.type, me.next_step) });
    }

    return { me, step: me.next_step };
  },
  component: RouteComponent,
});

/**
 * 셸만 씌우고 비켜선다.
 *
 * 단계 인디케이터는 여기가 아니라 각 화면 안에 있다 — 시안에서 데스크톱은
 * 인디케이터가 제목과 한 묶음(`Task introduction`)이고 그 제목은 화면마다
 * 다르다. 여기로 끌어올리면 제목까지 같이 올려야 하고, 그러면 화면이 자기
 * 제목을 못 정한다. 네 화면이 다 생긴 뒤에 공통으로 묶을지 보면 된다.
 */
function RouteComponent() {
  return (
    <PageShell kind="onboarding">
      <Outlet />
    </PageShell>
  );
}

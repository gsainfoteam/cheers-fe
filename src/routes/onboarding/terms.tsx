import { createFileRoute, useRouter } from "@tanstack/react-router";
import { consentListQuery } from "@/api";
import { ConsentForm } from "@/components/consent-form";
import { PageContainer } from "@/components/layout/page-container";
import { SignupProgressSlot } from "@/components/signup-progress";

/**
 * 가입 첫 단계의 약관 동의. 가입을 마친 뒤의 재동의는 `/consent` 가 맡는다.
 */
export const Route = createFileRoute("/onboarding/terms")({
  loader: ({ context }) => context.queryClient.ensureQueryData(consentListQuery()),
  component: RouteComponent,
});

function RouteComponent() {
  // 단계 막대가 유형별로 칸 수가 다르다(선배는 본인 확인이 없다).
  // `/onboarding` 가드가 내려주는 내 정보라 따로 부르지 않는다
  const { me } = Route.useRouteContext();
  const router = useRouter();

  return (
    <PageContainer className="flex flex-col items-center pt-8 pb-12 lg:pt-16 lg:pb-18">
      {/* 피그마 `Task workspace` */}
      <div className="flex w-full flex-col gap-7 lg:w-244 lg:flex-row lg:items-start lg:gap-16">
        {/* 피그마 `Task introduction` */}
        {/* 모바일에서는 풀어서 단계 막대가 본문 전체를 기준으로 고정되게 한다 */}
        <div className="flex flex-col gap-7 max-lg:contents lg:w-88 lg:shrink-0 lg:gap-10 lg:pt-4">
          {/* 모바일은 제목 위에 고정, 데스크톱은 제목 아래 */}
          <SignupProgressSlot current={0} type={me.type} />
          <div className="flex flex-col gap-3 lg:gap-5">
            <h1 className="text-task-title text-ink">약관 동의</h1>
            <p className="text-body text-ink-soft">
              서비스 이용에 필요한 약관을 확인해 주세요.
            </p>
          </div>
        </div>

        {/* 피그마 `Content` — 카드 껍데기는 데스크톱에만 있다 */}
        <div className="lg:border-line lg:bg-surface lg:shadow-work lg:w-140 lg:shrink-0 lg:rounded-lg lg:border lg:p-10">
          <ConsentForm
            // 다음 화면은 가드가 정한다. 새 `next_step` 을 받은 뒤 라우터를
            // 다시 평가시키면 `/onboarding` 가드가 알아서 보낸다
            onDone={() => void router.invalidate()}
          />
        </div>
      </div>
    </PageContainer>
  );
}

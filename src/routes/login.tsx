import { useCallback, useEffect } from "react";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { z } from "zod";
import { AccessMessage } from "@/components/access-message";
import {
  GoogleSignIn,
  GoogleSignInButton,
} from "@/components/google-sign-in-button";
import { PageContainer } from "@/components/layout/page-container";
import { PageShell } from "@/components/layout/page-shell";
import { track } from "@/lib/analytics";
import { redirectIfSignedIn } from "@/lib/guards";
import { toInternalPath } from "@/lib/redirect";
import { lastRole, rememberRole, toApiType } from "@/lib/role";
import type { Role } from "@/lib/session";

const searchSchema = z.object({
  redirect: z.string().optional(),
  reason: z.enum(["application", "wrong-account"]).optional(),
  switchAccount: z.coerce.boolean().optional(),
  role: z.enum(["student", "mentor"]).optional(),
});

/**
 * 로그인. 피그마 `Cheers / 취얼스 시작하기`(334:5733 / 334:5643).
 *
 * 랜딩에는 `취얼스 시작하기` 버튼 하나만 있고, **유형은 여기서 고른다.**
 * 현업자(`취업했어요`)와 재학생(`취업을 준비 중이에요`) 카드가 나란히 있고
 * 카드마다 구글 버튼이 있다. 누른 카드의 유형이 `POST /user/oauth/login` 의
 * `type` 으로 간다.
 *
 * 딥링크에서 튕겨 온 경우(`reason`)는 카드 한 장짜리 다른 모양이다. 유형을
 * 고르게 하지 않으므로 `role` 파라미터 → 알림톡이면 선배 → 마지막에 고른
 * 유형 순으로 정한다 — `lib/role.ts` 주석 참고.
 */
/**
 * 네 값 모두 **선택**이다. 필수로 두면 `/login` 으로 보내는 쪽마다 쓰지도 않는
 * 키를 전부 적어야 한다 — 가드(`lib/guards.ts`)는 유형을 모르고, 랜딩은
 * 복귀 지점을 모른다.
 */
type LoginSearch = {
  redirect?: string;
  reason?: "application" | "wrong-account";
  switchAccount?: boolean;
  role?: Role;
};

export const Route = createFileRoute("/login")({
  validateSearch: (search: Record<string, unknown>): LoginSearch => {
    const parsed = searchSchema.safeParse(search);
    const value = parsed.success ? parsed.data : {};
    return {
      redirect: toInternalPath(value.redirect),
      reason: value.reason,
      switchAccount: value.switchAccount === true,
      role: value.role,
    };
  },
  beforeLoad: async ({ context, search }) => {
    // "다른 계정으로 로그인" 은 세션이 있어도 여기 머물러야 한다.
    // 아니면 계정을 바꾸려는 사람이 영영 제자리로 튕긴다
    if (search.switchAccount) return;
    await redirectIfSignedIn(context.queryClient);
  },
  component: RouteComponent,
});

/**
 * 딥링크 진입의 문구. `application` 은 시안(343:9110) 그대로다 — 제목 끝에
 * 마침표가 없다. `wrong-account` 로 온 로그인 화면은 시안이 없어 같은 모양을
 * 빌렸다(선배 가이드 §4.7b).
 */
const ACCESS_COPY = {
  application: {
    icon: "lock",
    title: (
      <>
        신청 내용을 보려면
        <br />
        로그인해 주세요
      </>
    ),
  },
  "wrong-account": {
    icon: "info",
    title: (
      <>
        다른 계정으로
        <br />
        로그인해 주세요
      </>
    ),
  },
} as const;

/**
 * 유형 카드. 시안 문구 그대로 — 임의로 바꾸지 않는다. 순서도 시안대로
 * 현업자가 먼저(데스크톱 왼쪽, 모바일 위)다.
 */
const ROLE_CARDS: {
  role: Role;
  title: string;
  description: React.ReactNode;
}[] = [
  // 피그마 334:5736 / 1509:9952
  {
    role: "mentor",
    title: "취업했어요",
    description: "후배에게 취업 경험과 정보를 나눠주세요",
  },
  // 피그마 1509:9909 / 1509:9961
  {
    role: "student",
    title: "취업을 준비 중이에요",
    // 모바일 시안만 `알아보고` 뒤에서 끊었다. 줄 첫머리의 공백은 접힌다
    description: (
      <>
        선배의 회사와 직무를 알아보고
        <br className="lg:hidden" /> 커피챗을 요청해 보세요
      </>
    ),
  },
];

function RouteComponent() {
  const { reason, redirect, switchAccount, role: picked } = Route.useSearch();
  const router = useRouter();

  /**
   * 유형이 URL 에 없으면 마지막에 고른 것을 쓴다. `POST /user/oauth/login` 이
   * `type` 을 필수로 받고, 가입 중인 유저에게는 그 값이 진짜로 작용한다.
   *
   * **알림톡으로 들어온 경우(`application`)는 선배로 고정한다.** 알림톡을 새
   * 기기에서 처음 열면 `lastRole()` 이 비어 학생 유형으로 로그인을 시도하게
   * 된다. 알림톡을 받는 사람은 이미 가입을 마친 선배라 서버가 `type` 을
   * 무시하지만(이슈 #20), 시안이 `선배 계정으로` 라고 못박은 화면에서 학생
   * 유형을 보내지 않는다. 서버 동작은 백엔드 확인 필요(선배 가이드 §7 #16).
   */
  const role: Role =
    picked ?? (reason === "application" ? "mentor" : (lastRole() ?? "student"));

  // URL 로 유형이 정해졌으면 기억해 둔다. 다음에 `/login` 으로 맨몸으로
  // 돌아와도 같은 유형으로 로그인되게 하려는 것이다
  useEffect(() => {
    if (picked) rememberRole(picked);
  }, [picked]);

  /*
   * 카드의 구글 버튼을 누른 순간 유형을 기억한다. 딥링크로 다시 들어와
   * 유형을 묻지 않는 화면(`reason`)에서 이 값을 쓴다 — `lib/role.ts` 참고
   */
  const onSelect = useCallback((selected: Role) => {
    rememberRole(selected);
    track("Role Selected", {
      user_type: toApiType(selected),
      placement: "login",
    });
  }, []);

  const afterLogin = () => {
    if (redirect) {
      // 딥링크 복귀. 타입이 붙은 `to` 로는 임의 경로를 표현할 수 없어 history 를 쓴다.
      // 값은 validateSearch 에서 같은 출처인지 이미 걸러졌다
      router.history.push(redirect);
      return;
    }
    // 복귀 지점이 없으면 가드가 next_step 을 보고 정한다
    void router.invalidate();
  };

  /*
   * 딥링크에서 튕겨 온 경우는 **같은 라우트의 다른 모양**이다 — 피그마
   * `07 · 알림톡·웹 진입` 의 로그인(343:9110 / 343:9054). 2열 대신 진입
   * 안내 카드 한 장이고, 학생·선배 전환 링크도 숨김 처리된 카카오·네이버
   * 버튼도 없다. 새 라우트를 만들지 않은 이유: 복귀(`redirect`) 처리를 두 벌
   * 갖게 된다.
   */
  if (reason) {
    const copy = ACCESS_COPY[reason];
    return (
      <PageShell kind="public">
        <PageContainer className="flex flex-col items-center pt-8 pb-12 lg:pt-16 lg:pb-18">
          <AccessMessage
            icon={copy.icon}
            title={copy.title}
            description={
              role === "mentor"
                ? "신청을 받은 선배 계정으로 로그인해 주세요."
                : "신청을 보낸 학생 계정으로 로그인해 주세요."
            }
          >
            <GoogleSignIn switchAccount={switchAccount} onSuccess={afterLogin}>
              <GoogleSignInButton role={role} text="signin_with" />
            </GoogleSignIn>
            {redirect ? (
              <p className="text-body-sm text-ink-soft">
                로그인 후 신청 내용으로 이동해요.
              </p>
            ) : null}
          </AccessMessage>
        </PageContainer>
      </PageShell>
    );
  }

  return (
    <PageShell kind="public">
      <PageContainer className="flex flex-col items-center pt-8 pb-12 lg:pt-16 lg:pb-18">
        {/* 피그마 `Task workspace` — 소개 아래 유형 카드. 데스크톱은 가운데 정렬 */}
        <div className="flex w-full flex-col gap-7 lg:w-234 lg:items-center lg:gap-16">
          {/* 피그마 `Task introduction` */}
          <div className="flex flex-col gap-3 lg:items-center lg:gap-2 lg:text-center">
            <h1 className="text-task-title text-ink">취얼스 시작하기</h1>
            <p className="text-body text-ink-soft">
              가입한 계정이 있다면 같은 계정으로
              {/* 375 이하 폭에서는 `로그인해 주세요.` 를 통째로 다음 줄로
                  넘긴다 — 두면 `주세/요.` 처럼 어절 중간에서 끊긴다.
                  Tailwind `max-*` 는 `width <` 라서 376 으로 적었다 */}
              <br className="hidden max-[376px]:inline" />{" "}
              {/* 시안의 강조 표시. 이미 로그인 화면이라 링크는 아니다 */}
              <span className="text-brand underline">로그인</span>해 주세요.
            </p>
          </div>

          <GoogleSignIn
            // GIS 에는 prompt=select_account 가 없다. 자동 선택을 꺼서 계정 선택
            // 화면이 뜨게 한다 — 없으면 구글이 기존 세션으로 즉시 돌려보내서
            // 사용자가 "다른 계정으로 로그인" 과 "확인할 수 없어요" 사이를 맴돈다
            switchAccount={switchAccount}
            onSuccess={afterLogin}
            onSelect={onSelect}
          >
            {/* 피그마 `Frame 64` — 모바일은 위아래, 데스크톱은 좌우 반반 */}
            <div className="flex w-full flex-col gap-4 lg:flex-row lg:items-start">
              {ROLE_CARDS.map((card) => (
                // 피그마 `Content`
                <section
                  key={card.role}
                  aria-labelledby={`login-${card.role}`}
                  className="border-line bg-surface shadow-work flex flex-col gap-7 rounded-lg border p-6 lg:min-w-0 lg:flex-1"
                >
                  {/* 피그마 `Page title` */}
                  <div className="flex flex-col gap-2">
                    <h2 id={`login-${card.role}`} className="text-h2 text-ink">
                      {card.title}
                    </h2>
                    <p className="text-body text-ink-soft">{card.description}</p>
                  </div>
                  <GoogleSignInButton role={card.role} />
                </section>
              ))}
            </div>
          </GoogleSignIn>
        </div>
      </PageContainer>
    </PageShell>
  );
}

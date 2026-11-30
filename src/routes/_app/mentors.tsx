import { useEffect, useRef, useState, type ReactNode } from "react";
import { Link, Outlet, createFileRoute } from "@tanstack/react-router";
import { useSuspenseQuery } from "@tanstack/react-query";
import { cheersListQuery, type CheersCard } from "@/api";
import arrowRight from "@/assets/icons/arrow-right.svg";
import { EmployeeBadge, EmployeeBadgeBack } from "@/components/employee-badge";
import { badgeDataOf } from "@/components/employee-badge-data";
import { PageContainer } from "@/components/layout/page-container";
import { track } from "@/lib/analytics";
import { MENTOR_LIST_PARAMS } from "@/lib/mentor-list";
import { toApiType } from "@/lib/role";
import { useSession } from "@/lib/session";
import { cn } from "@/lib/utils";

/**
 * 선배 둘러보기. 피그마 `Cheers / 선배 둘러보기 · 학생`(352:9466 / 352:9467),
 * `Cheers / 선배 둘러보기 · 선배`(336:7652 / 336:7423).
 *
 * **학생·선배가 같은 화면을 본다**(백엔드가 선배에게도 목록을 열었다 — 선배
 * 가이드 §3.1). 시점에 따라 달라지는 건 세 곳뿐이다: 설명 문구, 사원증 아래
 * 신청 줄, 모바일 줄 간격. 부르는 API 가 같으므로 loader 가 아니라 화면에서
 * `useSession()` 으로 가른다 — 가이드 §1.1 의 "loader 에서 가른다" 는 학생·선배가
 * **다른 API** 를 부르는 화면(`/applications`, `/me`)의 규칙이다.
 *
 * 목록을 index 가 아니라 **레이아웃**에 두는 이유: 신청 화면(`$mentorId/apply`)이
 * 이 위에 오버레이로 뜨므로 목록이 언마운트되면 안 된다. 데스크톱에서는 목록
 * 위에 모달이 뜨고, 모바일에서는 전체 화면이 목록을 덮는다 — 설계 5.3 의
 * 상세 열람 규칙이고, 단계 3이 만든 `ResponsiveDialog` 가 그걸 한다.
 *
 * 학생/선배 모두 같은 목록을 본다. 신청 가능 여부는 카드의 `can_request` 와
 * 신청 화면이 가른다.
 */
export const Route = createFileRoute("/_app/mentors")({
  loader: ({ context }) =>
    context.queryClient.ensureQueryData(cheersListQuery(MENTOR_LIST_PARAMS)),
  component: RouteComponent,
});

function RouteComponent() {
  return (
    <>
      <MentorList />
      {/* 신청 오버레이. 목록은 그대로 남아 뒤에 깔린다 */}
      <Outlet />
    </>
  );
}

function MentorList() {
  const { data } = useSuspenseQuery(cheersListQuery(MENTOR_LIST_PARAMS));
  /** 선배는 신청을 보낼 수 없다(`POST /cheers/request` 는 재학생만) */
  const { role } = useSession();
  const canApply = role === "student";

  // 건수가 바뀌어 다시 받았을 때만 다시 센다. 새로고침 없이 오가는 이동은
  // 목록이 언마운트되지 않으므로(신청 오버레이가 위에 뜬다) 중복되지 않는다
  useEffect(() => {
    track("Mentor List Viewed", {
      result_count: data.total,
      viewer_type: toApiType(role),
    });
  }, [data.total, role]);

  return (
    <>
      {/* 피그마 `Page introduction` */}
      <PageContainer className="flex flex-col gap-3 pt-8 pb-6 lg:pt-14 lg:pb-8">
        <h1 className="text-page text-ink">선배 둘러보기</h1>
        {/*
         * 선배판의 텍스트 노드 이름은 학생 문구 그대로인데 화면에 그려진
         * 글자만 바뀌어 있다. 렌더된 글자를 옮겼다(가이드 §0 경고)
         */}
        <p className="text-body text-ink-soft">
          {canApply
            ? "선배의 사원증을 골라, 궁금한 이야기를 나눠보세요."
            : "GIST 선배들의 회사와 직무를 둘러보세요."}
        </p>
      </PageContainer>

      {/* 피그마 `Employee badge shelf` */}
      <PageContainer className="flex flex-col gap-6 pt-2 pb-12 lg:pb-16">
        {/* 피그마 `Results heading` */}
        <div className="flex items-center gap-2">
          <h2 className="text-label-lg text-ink">선배 사원증</h2>
          <p className="text-label text-brand">{data.total}</p>
        </div>

        {data.items.length === 0 ? (
          // 시안에 없는 상태다. 보낸 신청의 `없음` 시안과 달리 여기는
          // 그려져 있지 않아 한 줄로만 적었다
          <p className="text-body text-ink-soft">
            아직 공개된 선배 사원증이 없어요.
          </p>
        ) : (
          /*
           * 피그마 `Employee badge gallery` — 모바일 2열(가로 12 / 세로 32),
           * 데스크톱 4열(가로 32 / 세로 40). 353 과 1248 을 그 간격으로
           * 나누면 카드가 정확히 170.5 와 288 이 된다.
           *
           * 선배 시점은 신청 줄이 빠져 카드가 짧아지면서 모바일 줄 사이가
           * 24 로 좁아진다(336:7423). 카드가 아니라 격자의 일이라 여기서
           * 가른다. 데스크톱은 시안에 한 줄뿐이라 학생과 같은 40 으로 둔다.
           */
          <ul
            className={cn(
              "grid grid-cols-2 gap-x-3 lg:grid-cols-4 lg:gap-x-8 lg:gap-y-10",
              canApply ? "gap-y-8" : "gap-y-6"
            )}
          >
            {data.items.map((card) => (
              <li key={card.graduated_id}>
                <MentorCard card={card} canApply={canApply} />
              </li>
            ))}
          </ul>
        )}
      </PageContainer>
    </>
  );
}

/**
 * 피그마 `Alumni credential and request` — 사원증 + 그 아래 신청 줄.
 *
 * 선배 시점에서는 사원증만 남는다. 묶음 `div` 는 그대로 두고 줄만 그리지
 * 않는다 — 사원증 리디자인(가이드 §3.3)으로 신청 줄이 카드 **안**으로
 * 들어가면 이 분기도 그 자리로 옮겨 가기만 하면 된다.
 */
function MentorCard({
  card,
  canApply,
}: {
  card: CheersCard;
  canApply: boolean;
}) {
  const badge = <EmployeeBadge data={badgeDataOf(card)} />;

  return (
    <div className="flex flex-col gap-3">
      {canApply ? badge : <FlippingBadge card={card}>{badge}</FlippingBadge>}

      {/*
       * 피그마 `Request action`. 카드에 인쇄되지 않는 웹 UI 라 사원증
       * **바깥**에 있다(컴포넌트 설명: "Request CTA is separate web UI").
       */}
      {!canApply ? null : card.can_request ? (
        <Link
          to="/mentors/$mentorId/apply"
          params={{ mentorId: card.graduated_id }}
          className={cn(REQUEST_ACTION, REQUEST_ACTION_INTERACTIVE, "text-ink")}
        >
          커피챗 신청
          <img src={arrowRight} alt="" className="shrink-0" />
        </Link>
      ) : (
        /*
         * 연락 설정을 "희망하지 않음" 으로 둔 선배. 시안에 이 상태가
         * 없어서 같은 줄에 글자만 바꿔 뒀다 — 누를 수 없다는 걸 색이 아니라
         * 문구로도 말한다.
         */
        <p className={cn(REQUEST_ACTION, "text-ink-faint")}>
          지금은 신청을 받지 않아요
        </p>
      )}
    </div>
  );
}

/** 뒤집히는 데 걸리는 시간(ms). 한 번 돌 때마다 이만큼 걸린다 */
const FLIP_DURATION_MS = 700;
/** 누른 뒤 뒷면을 보여 주다 앞면으로 돌아오기까지(ms). 뒤집히는 시간을 포함한다 */
const BACK_HOLD_MS = 3500;

/**
 * 선배 시점의 사원증. 누르면 카드가 **반시계 방향**(위에서 내려다볼 때)으로
 * 돌아 뒷면(피그마 `카드 뒷면` 1536:9945)의 안내를 보여 주고, 3.5초 뒤 같은
 * 방향으로 한 바퀴를 마저 돌아 앞면으로 돌아온다. 예전 `현업자 간 커피챗 안내
 * 모달`(1511:12243)을 대신한다 — 선배끼리의 커피챗은 아직 없어서 안내만 한다.
 *
 * ## 방향
 *
 * CSS `rotateY(+θ)` 는 카드 오른쪽 끝이 화면 안쪽으로, 왼쪽 끝이 앞으로 나오게
 * 돈다 — 위에서 내려다보면 반시계 방향이다. 돌아올 때 `-180` 으로 되감으면
 * 시계 방향이 되므로 각도를 **계속 더해** 간다(0 → 180 → 360 → …). 그래서
 * 상태는 앞/뒤 여부가 아니라 누적 각도이고, 앞/뒤는 각도에서 계산한다.
 *
 * ## 앞뒤 겹치기
 *
 * 두 면을 같은 격자 칸에 겹쳐 둔다. 뒷면은 미리 `rotateY(180deg)` 로 뒤집어
 * 두고, 둘 다 `backface-visibility: hidden` 이라 카드가 돈 만큼 한쪽만 보인다.
 * 높이는 두 면의 비율이 같아서(ISO ID-1) 격자가 알아서 맞춘다.
 *
 * 뒷면은 3.5초 뒤 저절로 돌아오지만, 그 전에 한 번 더 누르면 바로 앞면으로
 * 돌아온다(이때 남은 타이머는 취소한다). 동작 줄이기를 켠 사용자에게는 돌지 않고 바로 면이 바뀐다.
 */
function FlippingBadge({
  card,
  children,
}: {
  card: CheersCard;
  /** 앞면 사원증 */
  children: ReactNode;
}) {
  const [rotation, setRotation] = useState(0);
  const showingBack = rotation % 360 === 180;
  const timer = useRef<number | undefined>(undefined);

  useEffect(() => () => window.clearTimeout(timer.current), []);

  function flip() {
    // 앞면으로 돌아가는 길이 둘이다: 3.5초 타이머, 뒷면에서 한 번 더 누르기.
    // 어느 쪽이든 같은 방향으로 180 을 더하고, 남은 타이머는 치운다 — 안 치우면
    // 직접 돌려놓은 뒤에 타이머가 또 터져 앞면이 다시 뒷면으로 넘어간다
    window.clearTimeout(timer.current);
    setRotation((r) => r + 180);
    if (!showingBack) {
      timer.current = window.setTimeout(() => {
        setRotation((r) => r + 180);
      }, BACK_HOLD_MS);
    }
  }

  return (
    /*
     * 사원증 본체는 Hover 에서도 모양이 그대로다(시안). 키보드로 왔을 때만
     * 알 수 있게 focus 링을 카드 모서리에 맞춰 둘러 준다
     */
    <button
      type="button"
      onClick={flip}
      aria-label={`${card.nickname} 선배 사원증`}
      className="focus-visible:ring-focus block w-full cursor-pointer rounded-lg text-left perspective-[1200px] focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
    >
      <div
        className="grid transform-3d transition-transform ease-[cubic-bezier(0,0,.58,1)] motion-reduce:transition-none"
        style={{
          transform: `rotateY(${rotation}deg)`,
          transitionDuration: `${FLIP_DURATION_MS}ms`,
        }}
      >
        <div className="col-start-1 row-start-1 backface-hidden" aria-hidden={showingBack}>
          {children}
        </div>
        <div
          className="col-start-1 row-start-1 rotate-y-180 backface-hidden"
          aria-hidden={!showingBack}
        >
          <EmployeeBadgeBack title={MENTOR_NOTICE_TITLE} description={MENTOR_NOTICE_DESCRIPTION} />
        </div>
      </div>
      {/* 화면 읽기 프로그램에는 뒤집힌 순간 안내를 읽어 준다 */}
      <span role="status" className="sr-only">
        {showingBack
          ? `${MENTOR_NOTICE_TITLE}. ${MENTOR_NOTICE_DESCRIPTION}`.replaceAll("\n", " ")
          : ""}
      </span>
    </button>
  );
}

/** 피그마 `카드 뒷면`(1536:9945) 문구. `\n` 은 시안의 줄바꿈 자리다 */
const MENTOR_NOTICE_TITLE = "현업자는 커피챗을\n신청할 수 없어요";
const MENTOR_NOTICE_DESCRIPTION = "현업자 간 커피챗 기능은\n현재 준비 중이에요";

/** 시안 `Request action` — 높이 48, 위쪽 테두리만 있다 */
const REQUEST_ACTION =
  "bg-surface border-line text-label flex h-12 w-full items-center justify-between gap-2 rounded-md border-t px-4";

/**
 * 누를 수 있는 쪽에만 붙는 상태. 시안 State=Hover 는 캔버스색, State=Focus 는
 * 사방 2px focus 테두리다 — 자리가 밀리지 않게 안쪽 링으로 낸다.
 * 사원증 본체는 Hover · Focus 에서도 Default 와 같다. 상태는 이 줄에만 있다.
 */
const REQUEST_ACTION_INTERACTIVE =
  "hover:bg-canvas active:bg-canvas focus-visible:ring-focus focus-visible:ring-2 focus-visible:ring-inset focus-visible:outline-none";

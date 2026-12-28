import { Dialog } from "@base-ui/react/dialog";
import { Link } from "@tanstack/react-router";
import closeIcon from "@/assets/icons/close.svg";
import { BrandCat } from "@/components/brand-cat";
import { action } from "@/components/ui/action";
import { cn } from "@/lib/utils";

/**
 * 커피챗 신청 전 매너 안내(이슈 #119). 피그마 `Dialog / A2 · 신청 전 매너 안내`
 * (2119:10079 / 2119:10133).
 *
 * `ResponsiveDialog` 와 따로 둔 이유: 그쪽은 모바일에서 화면을 덮지만, 이
 * 상자는 모바일에서 **아래에 붙는 시트**다(위로 목록이 비친다). 제목 크기와
 * 여백도 한 단계 작다.
 *
 * | | 데스크톱 | 모바일 |
 * |---|---|---|
 * | 자리 | 가운데 624, `rounded-xl` | 바닥에 붙는 전체 폭, 위쪽 모서리만 20 |
 * | 제목 | H2 24 | H3 20 |
 *
 * 높이는 내용을 따르고, 창이 낮으면 본문만 스크롤된다.
 */
export function CoffeeChatEtiquetteDialog({
  mentorId,
  onClose,
}: {
  /** 신청하려는 선배. `null` 이면 닫혀 있다 */
  mentorId: string | null;
  onClose: () => void;
}) {
  return (
    <Dialog.Root
      open={mentorId !== null}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Backdrop className="bg-ink-fill/44 fixed inset-0 z-40" />

        <Dialog.Popup
          className={cn(
            "bg-surface fixed z-50 flex flex-col overflow-hidden",
            // 모바일: 바닥 시트
            "inset-x-0 bottom-0 max-h-[calc(100svh-3rem)] rounded-t-[1.25rem]",
            // 데스크톱: 가운데 624 상자
            "lg:inset-auto lg:top-1/2 lg:left-1/2 lg:max-h-[calc(100svh-6rem)] lg:w-156 lg:-translate-x-1/2 lg:-translate-y-1/2 lg:rounded-xl"
          )}
        >
          {/* 피그마 `Dialog header` */}
          <div className="flex shrink-0 items-center justify-between gap-4 px-5 py-4 lg:px-8 lg:py-4.5">
            <Dialog.Title className="text-h3 text-ink lg:text-h2">
              커피챗 신청 에티켓
            </Dialog.Title>
            <Dialog.Close
              aria-label="닫기"
              className="hover:bg-muted active:bg-muted focus-visible:ring-focus flex size-11 shrink-0 items-center justify-center rounded-md focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset"
            >
              <img src={closeIcon} alt="" />
            </Dialog.Close>
          </div>

          <div className="bg-line h-px shrink-0" />

          {/* 피그마 `본문 스크롤` — 여기만 스크롤한다 */}
          <div className="min-h-0 overflow-y-auto overscroll-contain">
            <div className="flex flex-col gap-5 p-5 lg:gap-4.5 lg:px-8 lg:py-6">
              <ol className="flex flex-col gap-5 lg:gap-4.5">
                {ETIQUETTE.map(({ title, lines }, index) => (
                  <li key={title} className="flex items-start gap-3.5">
                    <span
                      aria-hidden
                      className="bg-muted text-label text-brand flex size-7 shrink-0 items-center justify-center rounded-full"
                    >
                      {index + 1}
                    </span>
                    <div className="flex min-w-0 flex-1 flex-col gap-1.25 break-keep">
                      <h3 className="text-card-title text-ink">{title}</h3>
                      <p className="text-body-sm text-ink-soft lg:text-body">
                        <Lines lines={lines} />
                      </p>
                    </div>
                  </li>
                ))}
              </ol>

              {/* 피그마 `답장 예시` */}
              <div className="bg-canvas flex items-center gap-3.5 rounded-lg p-4">
                <BrandCat
                  sizes="(min-width: 1024px) 56px, 48px"
                  className="w-12 shrink-0 lg:w-14"
                />
                <div className="flex min-w-0 flex-1 flex-col gap-1 break-keep">
                  <p className="text-label text-brand">이렇게 전해 보세요</p>
                  <p className="text-body-sm text-ink lg:text-body">
                    <Lines
                      lines={[
                        "“경험을 나눠 주셔서 감사해요!",
                        "면접 준비에 큰 도움이 됐어요.”",
                      ]}
                    />
                  </p>
                </div>
              </div>
            </div>
          </div>

          <div className="bg-line h-px shrink-0" />

          {/* 피그마 `Dialog actions`. 393 보다 좁으면 `돌아가기` 가 줄어 주 버튼 글자를 한 줄로 지킨다 */}
          <div className="flex shrink-0 justify-end gap-3 px-5 py-4 lg:px-8">
            <Dialog.Close
              className={cn(action({ variant: "secondary" }), "w-31 whitespace-nowrap lg:w-35")}
            >
              돌아가기
            </Dialog.Close>
            {mentorId !== null ? (
              <Link
                to="/mentors/$mentorId/apply"
                params={{ mentorId }}
                onClick={onClose}
                className={cn(action(), "flex-1 whitespace-nowrap lg:w-50 lg:flex-none")}
              >
                커피챗 신청하러 가기
              </Link>
            ) : null}
          </div>
        </Dialog.Popup>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/** 모바일은 시안이 정한 자리에서 줄을 나누고, 데스크톱은 한 줄로 잇는다 */
function Lines({ lines }: { lines: readonly [string, string] }) {
  return (
    <>
      <span className="block lg:inline">{lines[0]}</span>{" "}
      <span className="block lg:inline">{lines[1]}</span>
    </>
  );
}

const ETIQUETTE: { title: string; lines: readonly [string, string] }[] = [
  {
    title: "궁금한 점을 구체적으로 적어 주세요",
    lines: ["회사와 직무를 살펴본 뒤에도 궁금한 점을", "내 상황과 함께 적어 주세요."],
  },
  {
    title: "공개하기 어려운 정보는 묻지 말아 주세요",
    lines: ["회사 기밀, 미공개 채용 계획, 개인정보는", "선배가 답하기 어려운 주제예요."],
  },
  {
    title: "도움을 받았다면 감사 인사를 전해요",
    lines: ["어떤 점이 도움이 됐는지 짧게 덧붙이면", "선배에게도 힘이 돼요."],
  },
];

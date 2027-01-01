import { useEffect, useId, useRef, useState } from "react";
import { Dialog } from "@base-ui/react/dialog";
import { useQuery } from "@tanstack/react-query";
import {
  isApiError,
  reportReasonsQuery,
  retryAvailableAtOf,
  useReportCoffeeChat,
  type ReportReason,
} from "@/api";
import checkBrandIcon from "@/assets/icons/check-brand.svg";
import checkCircleIcon from "@/assets/icons/check-circle.svg";
import chevronDownIcon from "@/assets/icons/chevron-down.svg";
import chevronUpIcon from "@/assets/icons/chevron-up.svg";
import closeIcon from "@/assets/icons/close.svg";
import { action } from "@/components/ui/action";
import { formatDate, formatDateTime } from "@/lib/date";
import { cn } from "@/lib/utils";

/** 명세 `CreateReportDto.detail.maxLength` */
const MAX_DETAIL = 150;

type Report = ReturnType<typeof useReportCoffeeChat>;

/**
 * 커피챗 상대 신고(이슈 #120). 피그마 `05·06-1 · 커피챗 상대 신고`(2120:12582).
 * 신청 상세의 밑줄 글자 버튼과, 누르면 뜨는 신고 창을 함께 그린다.
 *
 * | | 데스크톱 | 모바일 |
 * |---|---|---|
 * | 사유 · 내용 | 가운데 552×604 | 전체 화면 |
 * | 접수 완료 | 가운데 480 | 바닥 시트(위로 신청 상세가 비친다) |
 *
 * 학생의 신청 상세는 그 자체가 모달이라 신고 창이 **겹쳐** 뜬다(`nested`).
 * 데스크톱 시안은 그동안 상세를 감추고 배경막도 한 겹이다 — 상세는 부르는
 * 쪽이 `data-nested-dialog-open` 으로 감추고, 여기서는 배경막을 더 깔지 않는다.
 */
export function ReportButton({
  target,
  applicationId,
  name,
  requestedAt,
  nested = false,
  className,
}: {
  /** 신고당하는 쪽 */
  target: "mentor" | "student";
  applicationId: string;
  /** 신고 대상 이름. `반도체쿼카 선배`, `김후배 학생` */
  name: string;
  /** 커피챗을 신청한 시각 (ISO 8601) */
  requestedAt: string;
  /** 다른 모달 안에서 열리는지 */
  nested?: boolean;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const report = useReportCoffeeChat(
    target === "mentor" ? "sent" : "received",
    applicationId
  );
  const title = target === "mentor" ? "선배 신고하기" : "학생 신고하기";

  return (
    <Dialog.Root
      open={open}
      onOpenChange={(next) => {
        // 보내는 중에는 닫히지 않게 한다 — 결과를 못 본 채 떠나면 접수됐는지 모른다
        if (!next && report.isPending) return;
        if (next) report.reset();
        setOpen(next);
      }}
    >
      <Dialog.Trigger
        className={cn(
          "text-label text-ink-soft focus-visible:ring-focus flex min-h-11 shrink-0 items-center rounded-sm underline focus-visible:ring-2 focus-visible:outline-none",
          className
        )}
      >
        {title}
      </Dialog.Trigger>

      <Dialog.Portal>
        <Dialog.Backdrop
          forceRender
          className={cn("bg-ink-fill/44 fixed inset-0 z-60", nested && "lg:hidden")}
        />
        {report.isSuccess ? (
          <ReportDone />
        ) : (
          <ReportForm title={title} name={name} requestedAt={requestedAt} report={report} />
        )}
      </Dialog.Portal>
    </Dialog.Root>
  );
}

/**
 * `신고 사유 선택`(2132:12911 / 2132:13008)과 `신고 내용 작성`(2121:12380 /
 * 2121:12579). 사유 목록은 펼친 채로 열리고, 펼쳐진 동안은 작성란과 버튼 줄이
 * 없다. 사유를 바꿔도 적어 둔 내용은 남는다.
 */
function ReportForm({
  title,
  name,
  requestedAt,
  report,
}: {
  title: string;
  name: string;
  requestedAt: string;
  report: Report;
}) {
  const formId = useId();
  const detailId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [expanded, setExpanded] = useState(true);
  const [reason, setReason] = useState<ReportReason | null>(null);
  const [detail, setDetail] = useState("");

  const submit = () => {
    if (!reason || report.isPending) return;
    report.mutate({ reason: reason.code, detail: detail.trim() || undefined });
  };

  return (
    <Dialog.Popup
      initialFocus={triggerRef}
      className={cn(
        "bg-surface fixed inset-0 z-70 flex flex-col overflow-hidden",
        "lg:inset-auto lg:top-1/2 lg:left-1/2 lg:h-151 lg:max-h-[calc(100svh-6rem)] lg:w-138 lg:-translate-x-1/2 lg:-translate-y-1/2 lg:rounded-xl"
      )}
    >
      {/* 피그마 `Dialog header` */}
      <div className="flex shrink-0 items-center justify-between gap-4 px-5 py-4 lg:px-8 lg:py-4.5">
        <Dialog.Title className="text-h3 text-ink lg:text-h2">{title}</Dialog.Title>
        <Dialog.Close
          aria-label="닫기"
          className="hover:bg-muted active:bg-muted focus-visible:ring-focus flex size-11 shrink-0 items-center justify-center rounded-md focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset"
        >
          <img src={closeIcon} alt="" />
        </Dialog.Close>
      </div>

      <div className="bg-line h-px shrink-0" />

      {/* 피그마 `본문 스크롤` — 여기만 스크롤한다 */}
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <form
          id={formId}
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
          className={cn(
            "flex flex-col gap-5.5 p-5 lg:gap-4.5 lg:px-8 lg:pt-6",
            expanded ? "lg:pb-7" : "lg:pb-6"
          )}
        >
          {/* 피그마 `신고 대상 요약` */}
          <div className="bg-canvas flex min-h-13 items-center justify-between gap-3 rounded-[10px] px-4 py-1">
            <p className="text-label-lg text-ink min-w-0 break-words">{name}</p>
            <p className="text-body-sm text-ink-soft shrink-0">
              {formatDate(requestedAt)} 신청
            </p>
          </div>

          <ReasonPicker
            triggerRef={triggerRef}
            expanded={expanded}
            onExpandedChange={setExpanded}
            selected={reason}
            onSelect={(next) => {
              setReason(next);
              setExpanded(false);
              // 누른 항목이 사라지므로 포커스를 접힌 칸으로 옮긴다
              triggerRef.current?.focus();
            }}
          />

          {expanded ? null : (
            /* 피그마 `신고 내용` */
            <div className="flex flex-col gap-2.25">
              <label htmlFor={detailId} className="text-card-title text-ink">
                어떤 일이 있었나요? (선택)
              </label>
              <textarea
                id={detailId}
                data-amp-mask
                aria-describedby={`${detailId}-hint`}
                disabled={!reason || report.isPending}
                maxLength={MAX_DETAIL}
                value={detail}
                onChange={(e) => setDetail(e.target.value)}
                placeholder={
                  reason
                    ? "날짜와 상황을 간단히 적어 주세요."
                    : "먼저 신고 사유를 선택해 주세요."
                }
                className={cn(
                  "text-body text-ink placeholder:text-ink-soft h-44 resize-none rounded-md border px-4 py-3.5 lg:h-38",
                  "focus:border-focus focus:ring-focus focus:ring-1 focus:outline-none focus:ring-inset",
                  reason ? "bg-surface border-control" : "bg-canvas border-line"
                )}
              />
              <div className="text-body-sm text-ink-soft flex justify-between gap-3">
                <p id={`${detailId}-hint`}>운영 정책 위반이 확인되면 상대방의 서비스 이용이 제한될 수 있어요.</p>
                {/* 시안에는 없다. 150자에서 입력이 말없이 멈추지 않게 둔다 */}
                <p className="shrink-0">
                  {detail.length} / {MAX_DETAIL}
                </p>
              </div>
            </div>
          )}
        </form>
      </div>

      {expanded ? null : (
        <>
          <div className="bg-line h-px shrink-0" />
          {/* 본문에 두면 데스크톱에서 스크롤 밑에 숨는다 */}
          {report.error ? (
            <p role="alert" className="text-body-sm text-danger shrink-0 px-5 pt-4 lg:px-8">
              {describeReportError(report.error)}
            </p>
          ) : null}
          {/* 피그마 `Dialog actions` */}
          <div className="flex shrink-0 justify-end gap-3 px-5 py-4 lg:px-8">
            <Dialog.Close
              disabled={report.isPending}
              className={cn(action({ variant: "secondary" }), "w-31 lg:w-29")}
            >
              취소
            </Dialog.Close>
            <button
              type="submit"
              form={formId}
              disabled={!reason || report.isPending}
              aria-busy={report.isPending || undefined}
              className={cn(action(), "flex-1 lg:w-46 lg:flex-none")}
            >
              {report.isPending ? "접수하는 중…" : "신고 접수하기"}
            </button>
          </div>
        </>
      )}
    </Dialog.Popup>
  );
}

/**
 * 피그마 `신고 사유 / 단일 선택`. 떠 있는 목록이 아니라 **본문을 밀어내며
 * 펼쳐지는** 칸이라 `Select` 를 쓰지 않는다.
 */
function ReasonPicker({
  triggerRef,
  expanded,
  onExpandedChange,
  selected,
  onSelect,
}: {
  triggerRef: React.RefObject<HTMLButtonElement | null>;
  expanded: boolean;
  onExpandedChange: (expanded: boolean) => void;
  selected: ReportReason | null;
  onSelect: (reason: ReportReason) => void;
}) {
  const id = useId();
  const reasons = useQuery(reportReasonsQuery());

  return (
    <div className="flex flex-col gap-2">
      <h3 id={`${id}-label`} className="text-card-title text-ink">
        신고 사유
      </h3>
      <div
        className={cn(
          "bg-surface overflow-hidden rounded-md border",
          expanded ? "border-control" : "border-line"
        )}
      >
        <button
          ref={triggerRef}
          type="button"
          aria-expanded={expanded}
          aria-controls={expanded ? `${id}-list` : undefined}
          aria-labelledby={`${id}-label ${id}-value`}
          onClick={() => onExpandedChange(!expanded)}
          className={cn(
            // 시안 52 는 바깥 테두리를 포함한다
            "flex h-12.5 w-full items-center justify-between gap-3 px-4 text-left",
            ROW_FOCUS
          )}
        >
          <span
            id={`${id}-value`}
            className={cn(
              "min-w-0 flex-1",
              expanded || !selected ? "text-body text-ink-soft" : "text-label-lg text-ink"
            )}
          >
            {selected?.label ?? "가장 가까운 사유를 선택해 주세요"}
          </span>
          <img src={expanded ? chevronUpIcon : chevronDownIcon} alt="" />
        </button>

        {expanded ? (
          <div id={`${id}-list`} className="border-line border-t">
            {reasons.data ? (
              <ul aria-labelledby={`${id}-label`}>
                {reasons.data.reasons.map((reason) => {
                  const current = reason.code === selected?.code;
                  return (
                    <li
                      key={reason.code}
                      className="before:bg-line relative before:absolute before:inset-x-4 before:top-0 before:h-px first:before:hidden not-first:pt-px"
                    >
                      <button
                        type="button"
                        aria-pressed={current}
                        onClick={() => onSelect(reason)}
                        className={cn(
                          "text-label-lg text-ink flex min-h-14 w-full items-center justify-between gap-3 px-4 text-left lg:min-h-11",
                          current ? "bg-muted" : "hover:bg-canvas",
                          ROW_FOCUS
                        )}
                      >
                        {reason.label}
                        {current ? (
                          // 피그마 `Icon / check` — 20 칸 안에서 위로 살짝 치우쳐 있다
                          <span className="flex size-5 shrink-0 justify-center pt-1">
                            <img src={checkBrandIcon} alt="" className="self-start" />
                          </span>
                        ) : null}
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : reasons.isError ? (
              <div className="flex items-center justify-between gap-3 px-4 py-1">
                <p role="alert" className="text-body-sm text-danger">
                  신고 사유를 불러오지 못했어요.
                </p>
                <button
                  type="button"
                  onClick={() => void reasons.refetch()}
                  className="text-label text-brand min-h-11 shrink-0 underline"
                >
                  다시 시도
                </button>
              </div>
            ) : (
              <p className="text-body-sm text-ink-soft px-4 py-4">
                신고 사유를 불러오는 중이에요.
              </p>
            )}
          </div>
        ) : null}
      </div>
    </div>
  );
}

const ROW_FOCUS =
  "focus-visible:ring-focus focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset";

/** 피그마 `신고 접수 완료`(2121:12501 / 2121:12607) */
function ReportDone() {
  const confirmRef = useRef<HTMLButtonElement>(null);

  // 창이 열린 채 내용만 바뀌어 `접수하기` 에 있던 포커스가 사라진다
  useEffect(() => confirmRef.current?.focus(), []);

  return (
    <Dialog.Popup
      initialFocus={confirmRef}
      className={cn(
        "bg-surface fixed z-70 flex flex-col overflow-hidden",
        "inset-x-0 bottom-0 max-h-[calc(100svh-3rem)] rounded-t-[1.25rem]",
        "lg:inset-auto lg:top-1/2 lg:left-1/2 lg:w-120 lg:-translate-x-1/2 lg:-translate-y-1/2 lg:rounded-xl"
      )}
    >
      <div className="flex min-h-0 flex-col items-center gap-3.5 overflow-y-auto px-5 pt-9 pb-12 lg:px-8">
        <div className="bg-champagne flex size-18 shrink-0 items-center justify-center rounded-full">
          <img src={checkCircleIcon} alt="" className="-translate-y-px" />
        </div>
        <Dialog.Title className="text-h2 text-ink text-center">신고가 접수됐어요</Dialog.Title>
        <Dialog.Description className="text-body text-ink-soft text-center break-keep">
          담당자가 신고 내용을 검토한 뒤
          <br />
          운영 정책 위반이 확인되면 알려드려요.
        </Dialog.Description>
      </div>
      <div className="bg-line h-px shrink-0" />
      <div className="shrink-0 px-5 py-4 lg:px-8">
        <Dialog.Close ref={confirmRef} className={cn(action(), "w-full")}>
          확인
        </Dialog.Close>
      </div>
    </Dialog.Popup>
  );
}

function describeReportError(error: unknown): string {
  const retryAt = retryAvailableAtOf(error);
  if (retryAt) {
    return `방금 신고한 신청이에요. ${formatDateTime(retryAt)}부터 다시 신고할 수 있어요.`;
  }
  const status = isApiError(error) ? error.status : undefined;
  if (status === 404) return "신청을 찾을 수 없어요. 목록에서 다시 확인해 주세요.";
  if (status === 403) return "이 계정에서는 신고할 수 없어요.";
  if (status === 400) return "신고 사유와 내용을 다시 확인해 주세요.";
  return "신고를 접수하지 못했어요. 다시 시도해 주세요.";
}
